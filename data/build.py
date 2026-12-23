# /// script
# requires-python = ">=3.12"
# dependencies = ["pmtiles", "pyarrow"]
# ///
"""Writes everything in public/data and public/map.

    uv run data/build.py           # both
    uv run data/build.py places    # only public/data
    uv run data/build.py map       # only public/map

The places come from OpenStreetMap and Overture Maps, and each one needs an active liquor license or
food permit. "Data" in SPEC.md has the rules, and overrides.json corrects what they get wrong: "names"
gives a record its right name, and "leaveOut" lists records to ignore and why.

The map comes from the newest Protomaps build of OpenStreetMap. Only land, water, parks and
streets are kept. Everything else is dropped here, including the names of places, so the map
files can't give an answer away.
"""

import datetime
import functools
import gzip
import hashlib
import io
import json
import math
import re
import shutil
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from difflib import SequenceMatcher
from pathlib import Path

import pyarrow.dataset
import pyarrow.fs
import pyarrow.parquet
from pmtiles.reader import Reader

DATA = Path(__file__).parent
PUBLIC = DATA.parent / "public"
DOWNLOADS = DATA / "downloads"
OUT = PUBLIC / "map" / "v1"

# The play area, the same as OUTLINE in src/map/area.ts, and the box around it.
OUTLINE = [
    (40.7615, -74.015),
    (40.7412, -73.9665),
    (40.736, -73.968),
    (40.7268, -73.967),
    (40.7138, -73.9718),
    (40.7085, -73.975),
    (40.7068, -73.99),
    (40.706, -73.9945),
    (40.7219, -74.02),
    (40.754, -74.02),
]
SOUTH, NORTH = min(lat for lat, _ in OUTLINE), max(lat for lat, _ in OUTLINE)
WEST, EAST = min(lon for _, lon in OUTLINE), max(lon for _, lon in OUTLINE)

ZOOMS = range(11, 16)
LAYERS = {"earth", "water", "landuse", "roads"}

FONTS = "https://protomaps.github.io/basemaps-assets/fonts/"
FONT = "Noto Sans Medium"
FONT_RANGES = ("0-255", "256-511", "8192-8447")

# The day the first bar on the list comes up.
FIRST_DAY = "2026-12-23"

OPENSTREETMAP_SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter")
BAR_KINDS = ("bar", "pub", "nightclub", "biergarten")
FOOD_KINDS = ("restaurant", "fast_food", "cafe", "ice_cream")

# Licenses for shops, suppliers, events and boats, and for an extra bar inside a place that has its own.
NOT_A_VENUE = re.compile(
    "grocery|drug|liquor store|wine store|wholesale|import|warehouse|vendor|solicitor|"
    "brewer|distill|winery|farm|cater|temporary|vessel|additional",
    re.I,
)
# Food permits of companies, caterers, schools and staff cafeterias, including the big firms that run those.
NOT_PUBLIC = re.compile(
    r"@|\b(llc|inc|corp|emp)\b|employee|cafeteria|cater|school|theat|flik|aramark|compass group|restaurant assoc", re.I
)
# Words that don't help to tell two places apart.
GENERIC_WORDS = re.compile(r"\b(llc|inc|corp|ltd|restaurant|bar|cafe|nyc|new york|ny)\b")
# First words that too many places share to mean anything, most of them streets and neighborhoods.
COMMON_FIRST_WORDS = set(
    "alphabet american beyond bleecker bowery broadway brooklyn broome carmine chelsea chinatown christopher church coffee "
    "corner cortlandt delancey downtown eldridge famous flatiron gansevoort garden golden gramercy greenwich hudson irving "
    "kitchen little lounge ludlow macdougal madison manhattan mercer midtown mulberry nolita noodle orchard prince rooftop "
    "spring square standard stanton street sullivan tavern tompkins tribeca village washington waverly".split()
)


def fetch(url: str, start: int | None = None, length: int = 0, timeout: int = 30) -> bytes:
    headers = {"User-Agent": "map-build/1.0"}
    if start is not None:
        headers["Range"] = f"bytes={start}-{start + length - 1}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as response:
        return response.read()


@dataclass
class Place:
    """A place to eat or drink, or somebody's record of one."""

    # Every name on record, by its cleaned form. The first one is shown.
    names: dict[str, str]
    lat: float
    lon: float
    is_bar: bool = False
    is_closed: bool = False
    license: str | None = None
    permit: str | None = None

    @property
    def name(self) -> str:
        return next(iter(self.names.values()))

    def absorb(self, other: "Place") -> None:
        for form, name in other.names.items():
            self.names.setdefault(form, name)
        self.is_bar |= other.is_bar
        self.license = self.license or other.license
        self.permit = self.permit or other.permit


def clean(name: str) -> str:
    """Leaves only the words that matter, so that "The Penny Farthing" equals "PENNY FARTHING BAR INC"."""
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"[&+]", " and ", re.sub(r"#\s*\d+", "", text))
    text = " ".join(re.sub(r"[^a-z0-9 ]", "", text).split()).removeprefix("the ")
    return " ".join(GENERIC_WORDS.sub(" ", text).split()) or text


def by_form(*names: str | None) -> dict[str, str]:
    """Names by their cleaned form. If two have the same form, the first one stays."""
    forms: dict[str, str] = {}
    for name in names:
        if name and clean(name):
            forms.setdefault(clean(name), " ".join(name.split()))
    return forms


def same_name(a: str, b: str, meters: float) -> bool:
    """Whether two cleaned names, this far apart, belong to the same place."""
    if a == b or (min(len(a), len(b)) >= 4 and (a in b or b in a)):
        return True
    first = a.split()[0]
    if meters <= 45 and len(first) >= 6 and first == b.split()[0] and first not in COMMON_FIRST_WORDS:
        return True
    letters = SequenceMatcher(None, a, b)
    # The first two are quick upper limits for the third.
    return all(ratio() >= 0.78 for ratio in (letters.real_quick_ratio, letters.quick_ratio, letters.ratio))


def meters_between(a: Place, b: Place) -> float:
    return math.hypot((a.lon - b.lon) * 84357, (a.lat - b.lat) * 111132)


def in_play_area(place: Place) -> bool:
    """Counts how many edges lie west of the place, like isInPlayArea in src/map/area.ts."""
    west = 0
    for (lat, lon), (last_lat, last_lon) in zip(OUTLINE, OUTLINE[-1:] + OUTLINE):
        if (lat > place.lat) != (last_lat > place.lat):
            west += place.lon > lon + (place.lat - lat) / (last_lat - lat) * (last_lon - lon)
    return west % 2 == 1


class Nearby:
    """Places sorted into squares of 90 m, so that finding the ones around a spot doesn't mean checking them all."""

    def __init__(self, places: Iterable[Place] = ()):
        self.squares: dict[tuple[int, int], list[Place]] = defaultdict(list)
        for place in places:
            self.add(place)

    def square(self, place: Place) -> tuple[int, int]:
        return int(place.lon * 84357 // 90), int(place.lat * 111132 // 90)

    def add(self, place: Place) -> None:
        self.squares[self.square(place)].append(place)

    def same_as(self, place: Place, within: int = 90) -> Place | None:
        """Finds this same place, if it's here. An equal name beats a similar one, and then the nearest wins."""
        x, y = self.square(place)
        matches = []
        for square in ((x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
            for other in self.squares.get(square, ()):
                meters = meters_between(place, other)
                if meters <= within and any(same_name(a, b, meters) for a in place.names for b in other.names):
                    matches.append((place.names.keys().isdisjoint(other.names), meters, other))
        return min(matches, key=lambda match: match[:2])[2] if matches else None


def openstreetmap() -> list[dict]:
    kinds = "|".join(BAR_KINDS + FOOD_KINDS)
    query = f'[out:json][timeout:50];nwr[amenity~"^({kinds})$"][name]({SOUTH},{WEST},{NORTH},{EAST});out center tags;'
    # These servers are often too busy at first.
    for server in OPENSTREETMAP_SERVERS * 4:
        try:
            answer = json.loads(fetch(f"{server}?{urllib.parse.urlencode({'data': query})}", timeout=60))
            # A remark means that the server gave up halfway.
            if "remark" not in answer:
                return answer["elements"]
        except (OSError, ValueError):
            pass
        time.sleep(5)
    raise SystemExit("OpenStreetMap's servers are too busy. Try again in a few minutes.")


def overture() -> list[dict]:
    column = pyarrow.dataset.field
    in_box = (
        (column("bbox", "xmin") < EAST)
        & (column("bbox", "xmax") > WEST)
        & (column("bbox", "ymin") < NORTH)
        & (column("bbox", "ymax") > SOUTH)
    )
    # The places of the whole world are split into files, and an index says which ones overlap the box.
    index = "https://stac.overturemaps.org"
    release = json.loads(fetch(f"{index}/catalog.json"))["latest"]
    files = pyarrow.parquet.read_table(io.BytesIO(fetch(f"{index}/{release}/collections.parquet")))
    files = files.filter((column("collection") == "place") & (column("type") == "Feature") & in_box)
    paths = [assets["aws"]["alternate"]["s3"]["href"].removeprefix("s3://") for assets in files["assets"].to_pylist()]
    storage = pyarrow.fs.S3FileSystem(anonymous=True, region="us-west-2")
    columns = {
        "name": column("names", "primary"),
        "lat": column("bbox", "ymin"),
        "lon": column("bbox", "xmin"),
        "kinds": column("taxonomy", "hierarchy"),
        "confidence": column("confidence"),
        "status": column("operating_status"),
    }
    batches = pyarrow.dataset.dataset(paths, filesystem=storage).to_batches(columns=columns, filter=in_box)
    return [row for batch in batches for row in batch.to_pylist() if "food_and_drink" in (row["kinds"] or ())]


def permits() -> list[dict]:
    # The city lists every violation it finds. Grouping leaves one row per place.
    columns = "camis, dba, latitude, longitude"
    where = f"latitude between {SOUTH} and {NORTH} and longitude between {WEST} and {EAST} and dba is not null"
    return open_data("data.cityofnewyork.us/resource/43nn-pn8j", columns, where, group=columns, order="camis")


def licenses() -> list[dict]:
    columns = "licensepermitid, dba, legalname, description, georeference"
    where = f"within_box(georeference, {NORTH}, {WEST}, {SOUTH}, {EAST})"
    return open_data("data.ny.gov/resource/9s3h-dpkz", columns, where, order="licensepermitid")


def open_data(table: str, select: str, where: str, **more: str) -> list[dict]:
    query = {"select": select, "where": where, "limit": "50000", **more}
    query_text = urllib.parse.urlencode({f"${name}": value for name, value in query.items()})
    return json.loads(fetch(f"https://{table}.json?{query_text}", timeout=60))


def saved(source: Callable[[], list[dict]]) -> list[dict]:
    """Downloads a source, or uses the copy from the last 24 hours, so that trying out a correction takes seconds."""
    path = DOWNLOADS / f"{source.__name__}.json"
    if not path.exists() or time.time() - path.stat().st_mtime > 24 * 60 * 60:
        rows = source()
        DOWNLOADS.mkdir(exist_ok=True)
        path.write_text(json.dumps(rows))
    return json.loads(path.read_text())


def list_places() -> list[Place]:
    """Follows the steps under "How a place gets on the list" in SPEC.md."""
    with ThreadPoolExecutor() as pool:
        osm_rows, overture_rows, permit_rows, license_rows = pool.map(saved, (openstreetmap, overture, permits, licenses))
    overrides = json.loads((DATA / "overrides.json").read_text())
    unused = {*overrides["names"], *overrides["leaveOut"]}

    def names(name: str) -> dict[str, str]:
        unused.discard(name)
        return {} if name in overrides["leaveOut"] else by_form(overrides["names"].get(name), name)

    on_osm = []
    for row in osm_rows:
        spot, tags = row.get("center", row), row["tags"]
        on_osm.append(Place(names(tags["name"]), spot["lat"], spot["lon"], is_bar=tags["amenity"] in BAR_KINDS))
    permitted = [
        Place(names(row["dba"]), float(row["latitude"]), float(row["longitude"]), permit=row["camis"]) for row in permit_rows
    ]
    licensed = []
    for row in license_rows:
        if not NOT_A_VENUE.search(row["description"]):
            lon, lat = row["georeference"]["coordinates"]
            licensed.append(Place(by_form(row.get("dba"), row["legalname"]), lat, lon, license=row["licensepermitid"]))
    all_permits, all_licenses = Nearby(permitted), Nearby(licensed)

    on_overture, trusted = [], []
    for row in overture_rows:
        confidence = row["confidence"] or 0
        place = Place(names(row["name"] or ""), row["lat"], row["lon"], is_closed=row["status"] == "permanently_closed")
        if confidence >= 0.9 and "alcoholic_beverage_venue" in row["kinds"] and "hookah_bar" not in row["kinds"]:
            place.is_bar = all_licenses.same_as(place) is not None
        on_overture.append(place)
        if confidence >= 0.5:
            trusted.append(place)
    all_overture = Nearby(on_overture)

    found = Nearby()
    # The first record of a place gives it its name and position. OpenStreetMap has the best positions, but
    # bars go before everything else, so that a bar inside a restaurant is shown under its own name.
    known = sorted(on_osm + trusted, key=lambda place: not place.is_bar)
    public_permits = [place for place in permitted if place.names and not NOT_PUBLIC.search(place.name)]
    for record in known + public_permits:
        license, permit, mark = (index.same_as(record) for index in (all_licenses, all_permits, all_overture))
        if not in_play_area(record) or not (license or permit) or (mark and mark.is_closed):
            continue
        place = replace(
            record,
            # A copy, because the place collects more names below.
            names={**record.names},
            license=license and license.license,
            permit=permit and permit.permit,
        )
        # A permit up to 90 m away already backs the place it matches, so it isn't one more place.
        twin = found.same_as(place, within=90 if record.permit else 60)
        if twin:
            twin.absorb(place)
        else:
            found.add(place)

    for name in sorted(unused):
        print(f"overrides.json corrects {name!r}, but no source has that name.")
    return [place for square in found.squares.values() for place in square]


def write_places() -> None:
    places = sorted(list_places(), key=lambda place: (place.name.lower(), place.lat))
    uses = Counter(form for place in places for form in place.names)
    bars = [place for place in places if place.is_bar and uses[next(iter(place.names))] == 1]
    # A random order, but the same one every time, so that a correction doesn't shuffle all the days.
    bars.sort(key=lambda bar: hashlib.sha256(bar.name.encode()).digest())

    problems = {
        f"only {len(places)} places": len(places) < 5000,
        f"only {len(bars)} bars": len(bars) < 500,
        "a place outside the play area": not all(map(in_play_area, places)),
        "a place without a license or permit": not all(place.license or place.permit for place in places),
    }
    if any(problems.values()):
        found = ", ".join(problem for problem, is_true in problems.items() if is_true)
        raise SystemExit(f"Kept the old files. Problems: {found}. Delete data/downloads to download everything again.")

    def row(place: Place, **more: object) -> dict:
        return {"name": place.name, "lat": round(place.lat, 5), "lon": round(place.lon, 5), **more}

    place_rows = [
        row(place, otherNames=list(place.names.values())[1:]) if len(place.names) > 1 else row(place) for place in places
    ]
    bar_rows = [row(bar, license=bar.license) if bar.license else row(bar, permit=bar.permit) for bar in bars]
    folder = PUBLIC / "data"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "places.json").write_text(f"{one_per_line(place_rows)}\n")
    (folder / "bars.json").write_text(f'{{"firstDay": "{FIRST_DAY}", "bars": {one_per_line(bar_rows)}}}\n')
    print(f"{len(places)} places and {len(bars)} bars, starting {FIRST_DAY}")


def one_per_line(rows: list[dict]) -> str:
    """A JSON list with one row on each line, so that git shows what changed."""
    return "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False) for row in rows) + "\n]"


def newest_build() -> str:
    today = datetime.datetime.now(datetime.UTC).date()
    for days_ago in range(7):
        url = f"https://build.protomaps.com/{today - datetime.timedelta(days=days_ago):%Y%m%d}.pmtiles"
        try:
            fetch(url, 0, 16)
            return url
        except urllib.error.HTTPError:
            continue
    raise SystemExit("No Protomaps build found for the last 7 days.")


def tile_at(lon: float, lat: float, zoom: int) -> tuple[int, int]:
    n = 2**zoom
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return int((lon + 180) / 360 * n), int(y * n)


def varint(data: bytes, at: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, at


def layer_name(layer: bytes) -> str:
    at = 0
    while at < len(layer):
        tag, at = varint(layer, at)
        if tag & 7 == 2:
            size, at = varint(layer, at)
            if tag >> 3 == 1:
                return layer[at : at + size].decode()
            at += size
        else:
            _, at = varint(layer, at)
    raise ValueError("layer without a name")


def keep_layers(tile: bytes) -> bytes:
    """A vector tile is a list of layers, so unwanted ones can be cut out without decoding the rest."""
    kept, at = b"", 0
    while at < len(tile):
        start = at
        _, at = varint(tile, at)
        size, at = varint(tile, at)
        if layer_name(tile[at : at + size]) in LAYERS:
            kept += tile[start : at + size]
        at += size
    return kept


def write_map() -> None:
    source = newest_build()
    print("source:", source)
    reader = Reader(functools.lru_cache(maxsize=None)(functools.partial(fetch, source)))

    jobs = []
    for zoom in ZOOMS:
        left, top = tile_at(WEST, NORTH, zoom)
        right, bottom = tile_at(EAST, SOUTH, zoom)
        jobs += [(zoom, x, y) for x in range(left, right + 1) for y in range(top, bottom + 1)]

    def load(job: tuple[int, int, int]) -> bytes:
        tile = reader.get(*job)
        if tile is None:
            raise SystemExit(f"The map has no tile {job}.")
        return keep_layers(gzip.decompress(tile))

    with ThreadPoolExecutor(8) as pool:
        tiles = list(pool.map(load, jobs))
        fonts = list(pool.map(lambda r: fetch(f"{FONTS}{urllib.parse.quote(FONT)}/{r}.pbf"), FONT_RANGES))
    font_license = fetch(FONTS + "OFL.txt")

    # Everything has downloaded, so it's safe to replace the old files.
    shutil.rmtree(OUT, ignore_errors=True)
    for (zoom, x, y), tile in zip(jobs, tiles):
        path = OUT / str(zoom) / str(x) / f"{y}.pbf"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(tile)
    font_folder = OUT / "fonts" / FONT
    font_folder.mkdir(parents=True)
    for name, data in zip(FONT_RANGES, fonts):
        (font_folder / f"{name}.pbf").write_bytes(data)
    (OUT / "fonts" / "OFL.txt").write_bytes(font_license)

    total = sum(len(t) for t in tiles)
    packed = [len(gzip.compress(t)) for t in tiles]
    print(f"{len(tiles)} tiles, {total / 1e6:.1f} MB, {sum(packed) / 1e6:.1f} MB compressed, largest {max(packed) // 1000} KB")


if __name__ == "__main__":
    parts = {"places": write_places, "map": write_map}
    for part in sys.argv[1:] or parts:
        parts[part]()
