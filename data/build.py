# /// script
# requires-python = ">=3.12"
# dependencies = ["pmtiles", "pyarrow"]
# ///
"""Writes everything in public/data and public/map.

    uv run data/build.py           # everything
    uv run data/build.py places    # only the places, bars and neighborhoods in public/data
    uv run data/build.py streets   # only the taxi's streets in public/data
    uv run data/build.py map       # only public/map

The places come from OpenStreetMap and Overture Maps, and each one needs an active liquor license or
food permit. "Data" in SPEC.md has the rules, and overrides.json corrects what they get wrong: "names"
gives a record its right name, and "leaveOut" says which names to keep off the list and why. The
neighborhoods for the hint are the city's own areas.

The streets come from OpenStreetMap too. The taxi finds its way to the bar with them.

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

# Streets a taxi would take. The highways along the river and the tunnels are left out.
STREET_KINDS = ("trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street")

# Where OpenStreetMap keeps more names. Its old_name is left out, because that's usually the place that was there
# before.
OTHER_NAMES = ("alt_name", "official_name", "short_name", "loc_name", "name:en")

# Licenses for shops, suppliers, events and boats.
NOT_A_VENUE = re.compile(
    "grocery|drug|liquor store|wine store|wholesale|import|warehouse|vendor|solicitor|cater|temporary|vessel", re.I
)
# Food permits of caterers, schools and staff cafeterias, including the big firms that run those.
NOT_PUBLIC = re.compile(
    r"@|\bemp\b|employee|cafeteria|executive dining|cater|school|theat|flik|aramark|compass group|restaurant assoc|"
    "google|wells fargo",
    re.I,
)
# Madison Square Garden and the Javits Center, where the food stands are only for people with a ticket.
EVENT_HALLS = {"4 p p", "655 w 34 s"}
# The company behind a place, which players wouldn't know.
COMPANY = re.compile(r"\b(llc|inc|corp|corporation|ltd|limited)\b", re.I)
# Words that don't help to tell two places apart, also at the end of a longer word like "PitaBar".
GENERIC_WORDS = re.compile(
    r"\b(and|llc|inc|corp|ltd|restaurant|bar|caffe|cafe|nyc|new york|ny)\b|(?<=[a-z0-9]{4})(bar|cafe|nyc)\b"
)
SHORT_FORMS = {"street": "st", "saint": "st", "avenue": "ave", "company": "co"}
# Streets, neighborhoods and kinds of food, which too many places share to tell them apart.
COMMON_WORDS = set(
    "alphabet american bakery bbq beyond bleecker bowery broadway brooklyn broome burger carmine chelsea chicken "
    "chinatown chinese christopher church coffee corner cortlandt cuisine delancey deli diner downtown dumpling "
    "east eldridge famous flatiron food gansevoort garden golden gramercy greenwich grill grocery hospitality house "
    "hudson indian irving italian japanese karaoke kitchen korean little lounge ludlow macdougal madison manhattan "
    "market mercer mexican midtown mulberry noho nolita nomad noodle noodles omakase orchard park penn pizza "
    "pizzeria plaza prince ramen ristorante rooftop shop soho spring square standard stanton sullivan sushi tacos "
    "taqueria tavern tea thai tompkins tribeca union village washington waverly west wine".split()
)

# How the hint says where a bar is, for each of the city's neighborhood areas with bars in it. Some areas combine
# neighborhoods.
NEIGHBORHOODS = {
    "Chelsea-Hudson Yards": "in Chelsea or Hudson Yards",
    "Chinatown-Two Bridges": "in Chinatown or Two Bridges",
    "East Village": "in the East Village",
    "Gramercy": "in Gramercy",
    "Greenwich Village": "in Greenwich Village",
    "Lower East Side": "on the Lower East Side",
    "Midtown South-Flatiron-Union Square": "in Midtown South, Flatiron or Union Square",
    "Murray Hill-Kips Bay": "in Murray Hill or Kips Bay",
    "SoHo-Little Italy-Hudson Square": "in SoHo, Little Italy or Hudson Square",
    "Tribeca-Civic Center": "in Tribeca or the Civic Center",
    "West Village": "in the West Village",
}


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
    address: str = ""
    # The same address the way the city or the state writes it.
    full_address: str = ""
    license: str | None = None
    permit: str | None = None
    # Who calls it a bar.
    osm_bar: bool = False
    overture_bar: bool = False
    is_hookah_bar: bool = False
    is_closed: bool = False

    @property
    def name(self) -> str:
        return next(iter(self.names.values()))

    @property
    def is_bar(self) -> bool:
        """OpenStreetMap's word is enough, but Overture's needs a liquor license to back it."""
        return (self.osm_bar or (self.overture_bar and self.license is not None)) and not self.is_hookah_bar

    def absorb(self, other: "Place") -> None:
        for form, name in other.names.items():
            self.names.setdefault(form, name)
        self.license = self.license or other.license
        self.permit = self.permit or other.permit
        self.osm_bar |= other.osm_bar
        self.overture_bar |= other.overture_bar
        self.is_hookah_bar |= other.is_hookah_bar


def clean(name: str) -> str:
    """Leaves only the words that matter, so that "The Penny Farthing" equals "PENNY FARTHING BAR INC"."""
    text = "".join(c for c in unicodedata.normalize("NFKD", name.lower()) if not unicodedata.combining(c))
    text = re.sub(r"[&+]", " and ", re.sub(r"#\s*\d+|['’‘`.]", "", text))
    text = re.sub(r"[\W_]+", " ", text).encode("ascii", "ignore").decode()
    text = " ".join(SHORT_FORMS.get(word, word) for word in text.split()).removeprefix("the ")
    return " ".join(GENERIC_WORDS.sub(" ", text).split()) or text


def clean_address(address: str) -> str:
    """Leaves the numbers and first letters, so that "75 9TH AVE" equals "75 9 AVENUE"."""
    return " ".join(re.findall(r"\d+|\b[a-z]", re.sub("['’]", "", address.lower())))


def split_names(names: str) -> list[str]:
    """One permit or license can name several bars, like "2A / BERLIN / OLD FLINGS"."""
    return [name.strip() for name in re.split("[/;|]", names)]


def together(*parts: dict[str, str]) -> dict[str, str]:
    """All the names of a permit or license that has several."""
    return {form: name for part in parts for form, name in part.items()}


def by_form(*names: str | None) -> dict[str, str]:
    """Names by their cleaned form. If two have the same form, the first one stays."""
    forms: dict[str, str] = {}
    for name in names:
        if name and clean(name):
            forms.setdefault(clean(name), " ".join(name.split()))
    return forms


def same_name(a: str, b: str, meters: float) -> bool:
    """Whether two cleaned names, this far apart, belong to the same place."""
    if a == b:
        return True
    # A common word that both end in says nothing, or "Almond Tribeca" would be like "Tamarind Tribeca".
    words, others = a.split(), b.split()
    while words and others and words[-1] == others[-1] and words[-1] in COMMON_WORDS:
        words.pop()
        others.pop()
    # Neither does a name that is just one common word, like "Pizza Cafe".
    if any(len(name) < 2 and COMMON_WORDS.issuperset(name) for name in (words, others)):
        return False
    a, b = " ".join(words), " ".join(others)
    short, long = sorted((a, b), key=len)
    letters = short.replace(" ", "")
    # Spaces don't matter, so "Ding-a-ling" is in "DINGALING LOUNGE". Only whole words count, so "King's" isn't in
    # "Bluestockings".
    if len(letters) >= 4 and letters in long.replace(" ", "") and re.search(rf"\b{' ?'.join(letters)}\b", long):
        return True
    first = words[0]
    if meters <= 45 and len(first) >= 6 and first == others[0] and first not in COMMON_WORDS:
        return True
    # The first two checks are quick upper limits for the third.
    if 2 * len(short) < 0.78 * (len(short) + len(long)):
        return False
    matcher = SequenceMatcher(None, a, b)
    return matcher.quick_ratio() >= 0.78 and matcher.ratio() >= 0.78


def on_own_record(a: Place, b: Place) -> bool:
    """Whether each has a permit or license of its own, like Big Wong and Ming Wong, two doors apart."""
    pairs = [(x, y) for x, y in ((a.permit, b.permit), (a.license, b.license)) if x and y]
    return bool(pairs) and all(x != y for x, y in pairs)


def meters_between(a: Place, b: Place) -> float:
    return math.hypot((a.lon - b.lon) * 84357, (a.lat - b.lat) * 111132)


def is_inside(place: Place, *rings: list[tuple[float, float]]) -> bool:
    """Counts how many edges lie west of the place, like isInPlayArea in src/map/area.ts. An area with islands or holes
    has a ring for each."""
    west = 0
    for ring in rings:
        for (lat, lon), (last_lat, last_lon) in zip(ring, ring[-1:] + ring):
            if (lat > place.lat) != (last_lat > place.lat):
                west += place.lon > lon + (place.lat - lat) / (last_lat - lat) * (last_lon - lon)
    return west % 2 == 1


def in_play_area(place: Place) -> bool:
    return is_inside(place, OUTLINE)


class Nearby:
    """Places sorted into squares of 90 m, so that finding the ones around a spot doesn't mean checking them all."""

    def __init__(self, places: Iterable[Place] = ()):
        self.squares: dict[tuple[int, int], list[Place]] = defaultdict(list)
        self.addresses: dict[str, list[Place]] = defaultdict(list)
        for place in places:
            self.add(place)

    def square(self, place: Place) -> tuple[int, int]:
        return int(place.lon * 84357 // 90), int(place.lat * 111132 // 90)

    def add(self, place: Place) -> None:
        self.squares[self.square(place)].append(place)
        if place.address:
            self.addresses[place.address].append(place)

    def same_as(self, place: Place, within: int = 90) -> Place | None:
        """Finds this same place, if it's here. An equal name beats a similar one, and then the nearest wins."""
        x, y = self.square(place)
        around = [other for i in (-1, 0, 1) for j in (-1, 0, 1) for other in self.squares.get((x + i, y + j), ())]
        # The city and the state sometimes put one address over 90 m apart.
        at_address = self.addresses.get(place.address, ())
        matches = []
        for limit, others in ((within, around), (200, at_address)):
            for other in others:
                meters = meters_between(place, other)
                if meters <= limit and any(same_name(a, b, meters) for a in place.names for b in other.names):
                    has_other_name = place.names.keys().isdisjoint(other.names)
                    if not (has_other_name and on_own_record(place, other)):
                        matches.append((has_other_name, meters, other))
        return min(matches, key=lambda match: match[:2])[2] if matches else None


def openstreetmap() -> list[dict]:
    kinds = "|".join(BAR_KINDS + FOOD_KINDS)
    return overpass(f'nwr[amenity~"^({kinds})$"][name]({SOUTH},{WEST},{NORTH},{EAST});out center tags;')


def streets() -> list[dict]:
    kinds = "|".join(STREET_KINDS)
    return overpass(f'way[highway~"^({kinds})(_link)?$"]({SOUTH},{WEST},{NORTH},{EAST});out geom;')


def overpass(question: str) -> list[dict]:
    query = f"[out:json][timeout:50];{question}"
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
    # The city lists every violation it finds. Grouping leaves one row per place. A place that has only applied
    # for a permit counts as inspected in 1900.
    columns = "camis, dba, building, street, latitude, longitude"
    where = (
        f"latitude between {SOUTH} and {NORTH} and longitude between {WEST} and {EAST} "
        "and dba is not null and inspection_date > '1900-01-01'"
    )
    return open_data("data.cityofnewyork.us/resource/43nn-pn8j", columns, where, group=columns, order="camis")


def licenses() -> list[dict]:
    columns = "licensepermitid, dba, legalname, description, actualaddressofpremises, georeference"
    where = f"within_box(georeference, {NORTH}, {WEST}, {SOUTH}, {EAST})"
    return open_data("data.ny.gov/resource/9s3h-dpkz", columns, where, order="licensepermitid")


def neighborhoods() -> list[dict]:
    names = ", ".join(f"'{name}'" for name in NEIGHBORHOODS)
    where = f"ntaname in ({names})"
    return open_data("data.cityofnewyork.us/resource/9nt8-h7nd", "ntaname, the_geom", where, order="ntaname")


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
        sources = openstreetmap, overture, permits, licenses
        osm_rows, overture_rows, permit_rows, license_rows = pool.map(saved, sources)
    path = DATA / "overrides.json"
    overrides = {"names": {}, "leaveOut": {}} | (json.loads(path.read_text()) if path.exists() else {})
    unused = {*overrides["names"], *overrides["leaveOut"]}

    def names(name: str, *others: str) -> dict[str, str]:
        unused.discard(name)
        return by_form(overrides["names"].get(name), name, *others)

    def is_wanted(name: str) -> bool:
        unused.discard(name)
        return name not in overrides["leaveOut"]

    on_osm = []
    for row in osm_rows:
        spot, tags = row.get("center", row), row["tags"]
        if not is_wanted(tags["name"]):
            continue
        others = [name for tag in OTHER_NAMES for name in tags.get(tag, "").split(";")]
        is_bar = tags["amenity"] in BAR_KINDS
        on_osm.append(Place(names(tags["name"], *others), spot["lat"], spot["lon"], osm_bar=is_bar))
    on_overture, trusted = [], []
    for row in overture_rows:
        name, kinds, confidence = row["name"] or "", row["kinds"], row["confidence"] or 0
        if not is_wanted(name):
            continue
        place = Place(
            names(name),
            row["lat"],
            row["lon"],
            overture_bar=confidence >= 0.9 and "alcoholic_beverage_venue" in kinds,
            is_hookah_bar="hookah_bar" in kinds or "smoothie_juice_bar" in kinds,
            is_closed=row["status"] == "permanently_closed",
        )
        on_overture.append(place)
        if confidence >= 0.5:
            trusted.append(place)
    permitted, public_permits = [], []
    for row in permit_rows:
        parts = split_names(row["dba"])
        full_address = f"{row.get('building', '')} {row.get('street', '')}"
        address = clean_address(full_address)
        lat, lon = float(row["latitude"]), float(row["longitude"])
        place = Place(together(*map(names, parts)), lat, lon, address, full_address, permit=row["camis"])
        permitted.append(place)
        if not NOT_PUBLIC.search(row["dba"]) and address not in EVENT_HALLS:
            # A name that's left out isn't a place, but its permit can still back another one.
            public_permits += [replace(place, names=names(part)) for part in parts if is_wanted(part)]
    licensed = []
    for row in license_rows:
        if not NOT_A_VENUE.search(row["description"]):
            lon, lat = row["georeference"]["coordinates"]
            all_names = together(*map(names, split_names(row.get("dba", ""))), names(row["legalname"]))
            full_address = row["actualaddressofpremises"]
            address = clean_address(full_address)
            licensed.append(Place(all_names, lat, lon, address, full_address, license=row["licensepermitid"]))
    all_overture, all_permits, all_licenses = map(Nearby, (on_overture, permitted, licensed))

    def with_proof(record: Place) -> Place | None:
        """Adds the license and permit that back a record. Without either, or if it's closed, there's no place."""
        if not record.names or COMPANY.search(record.name) or not in_play_area(record):
            return None
        license, permit = all_licenses.same_as(record), all_permits.same_as(record)
        official = license or permit
        if not official or ((mark := all_overture.same_as(record)) and mark.is_closed):
            return None
        # A copy, because the place collects more names below. Its address can lead to the record that's missing.
        place = replace(record, names={**record.names}, address=official.address, full_address=official.full_address)
        license, permit = license or all_licenses.same_as(place), permit or all_permits.same_as(place)
        place.license, place.permit = license and license.license, permit and permit.permit
        return place

    found = Nearby()
    # A permit up to 90 m away already backs the place it matches, so it isn't one more place.
    for within, records in ((60, on_osm + trusted), (90, public_permits)):
        places = filter(None, map(with_proof, records))
        # The first record of a place gives it its name and position. OpenStreetMap has the best positions, but
        # bars go before everything else, so that a bar inside a restaurant is shown under its own name.
        for place in sorted(places, key=lambda place: not place.is_bar):
            twin = found.same_as(place, within)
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
    bars = in_order([place for place in places if place.is_bar and uses[next(iter(place.names))] == 1])

    outlines, rings = {}, {}
    for area in saved(neighborhoods):
        name, parts = area["ntaname"], area["the_geom"]["coordinates"]
        # Five decimals are about a meter.
        outlines[name] = [[[[round(lon, 5), round(lat, 5)] for lon, lat in ring] for ring in part] for part in parts]
        rings[name] = [[(lat, lon) for lon, lat in ring] for part in outlines[name] for ring in part]
    around = {bar.name: [name for name in rings if is_inside(bar, *rings[name])] for bar in bars}
    lost = [name for name, areas in around.items() if len(areas) != 1]

    problems = {
        f"only {len(places)} places": len(places) < 4500,
        f"only {len(bars)} bars": len(bars) < 500,
        "a place outside the play area": not all(map(in_play_area, places)),
        "a bar without an address": not all(bar.full_address.strip() for bar in bars),
        "a place without a license or permit": not all(place.license or place.permit for place in places),
        f"bars that aren't in exactly one neighborhood ({', '.join(lost)})": len(lost) > 0,
    }
    if any(problems.values()):
        found = ", ".join(problem for problem, is_true in problems.items() if is_true)
        raise SystemExit(f"Kept the old files. Problems: {found}. Delete data/downloads to download everything again.")

    def row(place: Place, **more: object) -> dict:
        return {"name": place.name, "lat": round(place.lat, 5), "lon": round(place.lon, 5), **more}

    place_rows = []
    for place in places:
        _, *others = place.names.values()
        place_rows.append(row(place, otherNames=others) if others else row(place))
    bar_rows = []
    for bar in bars:
        proof = {"license": bar.license} if bar.license else {"permit": bar.permit}
        # Some records add a second address, like "81 LUDLOW ST AKA 246 BROOME ST". The first is enough to find it.
        address = " ".join(re.split(r"\bAKA(?=\W|\d)|/(?!\d\b)", bar.full_address, flags=re.IGNORECASE)[0].split())
        bar_rows.append(row(bar, address=address, neighborhood=around[bar.name][0], **proof))
    area_rows = [{"name": name, "where": NEIGHBORHOODS[name], "outline": outline} for name, outline in outlines.items()]
    folder = PUBLIC / "data"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "places.json").write_text(f"{one_per_line(place_rows)}\n")
    (folder / "bars.json").write_text(f'{{"firstDay": "{FIRST_DAY}", "bars": {one_per_line(bar_rows)}}}\n')
    (folder / "neighborhoods.json").write_text(f"{one_per_line(area_rows)}\n")
    print(f"{len(places)} places and {len(bars)} bars, starting {FIRST_DAY}")


def in_order(bars: list[Place]) -> list[Place]:
    """Puts the bars in the order they come up. A bar on the old list keeps its day, even if it has a new name now."""
    path = PUBLIC / "data" / "bars.json"
    old = json.loads(path.read_text())["bars"] if path.exists() else []
    left = {bar.name: bar for bar in bars}
    days = [left.pop(row["name"], None) for row in old]
    spots = {(round(bar.lat, 5), round(bar.lon, 5)): bar.name for bar in left.values()}
    for day, row in enumerate(old):
        if days[day] is None:
            days[day] = left.pop(spots.get((row["lat"], row["lon"]), ""), None)
    # New bars go to the end, in a random order that is the same on every run.
    days += sorted(left.values(), key=lambda bar: hashlib.sha256(bar.name.encode()).digest())
    # The last ones on the list take the days of bars that are gone.
    while None in days:
        bar = days.pop()
        if bar:
            days[days.index(None)] = bar
    return days


def one_per_line(rows: list[dict]) -> str:
    """A JSON list with one row on each line, so that git shows what changed."""
    return "[\n" + ",\n".join(json.dumps(row, ensure_ascii=False) for row in rows) + "\n]"


def write_streets() -> None:
    """Writes the streets between two corners as lines. Every corner can be reached from every other one."""
    spots: dict[int, tuple[float, float]] = {}
    ahead: dict[int, set[int]] = defaultdict(set)
    for way in saved(streets):
        tags = way["tags"]
        if tags.get("tunnel", "no") != "no" or tags.get("access") in ("no", "private"):
            continue
        spots |= {node: (spot["lat"], spot["lon"]) for node, spot in zip(way["nodes"], way["geometry"])}
        for a, b in zip(way["nodes"], way["nodes"][1:]):
            if not all(is_inside(Place({}, *spots[node]), OUTLINE) for node in (a, b)):
                continue
            if tags.get("oneway") != "-1":
                ahead[a].add(b)
            if tags.get("oneway", "no") in ("no", "-1") and tags.get("junction") != "roundabout":
                ahead[b].add(a)
    behind: dict[int, set[int]] = defaultdict(set)
    for a, others in ahead.items():
        for b in others:
            behind[b].add(a)

    def reached(start: int, ways: dict[int, set[int]]) -> set[int]:
        found, left = {start}, [start]
        while left:
            new = ways.get(left.pop(), set()) - found
            found |= new
            left += new
        return found

    # The corner of 2nd Ave and 14th St, or a spot next to it.
    middle = min(ahead, key=lambda node: math.dist(spots[node], (40.732, -73.9851)))
    connected = reached(middle, ahead) & reached(middle, behind)
    ahead = {a: ahead[a] & connected for a in connected}
    behind = {a: behind[a] & connected for a in connected}

    def is_corner(node: int) -> bool:
        """Anything but a bend in one street, where the way on is the same in both directions or only one."""
        around = ahead[node] | behind[node]
        return len(around) != 2 or len(ahead[node]) != len(behind[node])

    rows, done = [], set()
    for start in sorted(filter(is_corner, connected)):
        for step in sorted(ahead[start]):
            line = [start, step]
            while not is_corner(line[-1]):
                line.append(next(node for node in ahead[line[-1]] if node != line[-2]))
            one_way = line[-2] not in ahead[line[-1]]
            if not one_way and tuple(reversed(line)) in done:
                continue
            done.add(tuple(line))
            points = [[round(value, 5) for value in spots[node]] for node in simplify(line, spots)]
            rows.append({"oneWay": one_way, "line": points})
    if len(rows) < 1500:
        raise SystemExit(f"Kept the old streets, because only {len(rows)} were found.")
    text = f"{one_per_line(rows)}\n"
    (PUBLIC / "data" / "streets.json").write_text(text)
    print(f"{len(rows)} streets, {len(gzip.compress(text.encode())) // 1000} KB compressed")


def simplify(line: list[int], spots: dict[int, tuple[float, float]]) -> list[int]:
    """Leaves out points less than 1.5 m from the line without them."""
    (x1, y1), *between, (x2, y2) = [(spots[node][1] * 84357, spots[node][0] * 111132) for node in line]
    length = math.hypot(x2 - x1, y2 - y1)

    def away(x: float, y: float) -> float:
        if length == 0:
            return math.hypot(x - x1, y - y1)
        return abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length

    furthest = max(range(len(between)), key=lambda i: away(*between[i]), default=None)
    if furthest is None or away(*between[furthest]) < 1.5:
        return [line[0], line[-1]]
    return simplify(line[: furthest + 2], spots)[:-1] + simplify(line[furthest + 1 :], spots)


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
    parts = {"places": write_places, "streets": write_streets, "map": write_map}
    for part in sys.argv[1:] or parts:
        parts[part]()
