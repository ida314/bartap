# /// script
# requires-python = ">=3.12"
# dependencies = ["pmtiles"]
# ///
"""Writes everything in public/map and public/data.

Run it with: uv run data/build.py

The map comes from the newest Protomaps build of OpenStreetMap. Only land, water, parks and
streets are kept. Everything else is dropped here, including the names of places, so the map
files can't give an answer away.
"""

import datetime
import functools
import gzip
import json
import math
import shutil
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from pmtiles.reader import Reader

PUBLIC = Path(__file__).parent.parent / "public"
OUT = PUBLIC / "map" / "v1"

# The box around OUTLINE in src/map/area.ts.
WEST, SOUTH, EAST, NORTH = -74.0200, 40.7060, -73.9665, 40.7615
ZOOMS = range(11, 16)
LAYERS = {"earth", "water", "landuse", "roads"}

FONTS = "https://protomaps.github.io/basemaps-assets/fonts/"
FONT = "Noto Sans Medium"
FONT_RANGES = ("0-255", "256-511", "8192-8447")

# A starter list, in the order the bars come up. Feature 10 replaces it with the full list.
# Positions are from OpenStreetMap, and every bar has a city food permit or a state liquor license.
FIRST_DAY = "2026-12-23"
BARS = [
    ("Attaboy", 40.71888, -73.99137),
    ("Brandy Library", 40.71995, -74.00721),
    ("White Horse Tavern", 40.73569, -74.00618),
    ("Arlene's Grocery", 40.72133, -73.98838),
    ("Brass Monkey", 40.74068, -74.00849),
    ("Welcome to the Johnsons", 40.71967, -73.98730),
    ("Old Town Bar", 40.73754, -73.98921),
    ("Blind Tiger", 40.73186, -74.00324),
    ("Paddy Reilly's", 40.74162, -73.97842),
    ("Holiday Cocktail Lounge", 40.72792, -73.98574),
    ("McSorley's Old Ale House", 40.72876, -73.98970),
    ("Apothéke", 40.71439, -73.99816),
    ("Employees Only", 40.73343, -74.00608),
    ("Molly's", 40.73829, -73.98332),
]


def fetch(url: str, start: int | None = None, length: int = 0) -> bytes:
    headers = {"User-Agent": "map-build/1.0"}
    if start is not None:
        headers["Range"] = f"bytes={start}-{start + length - 1}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as response:
        return response.read()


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


def write_bars() -> None:
    bars = [{"name": name, "lat": lat, "lon": lon} for name, lat, lon in BARS]
    path = PUBLIC / "data" / "bars.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"firstDay": FIRST_DAY, "bars": bars}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(bars)} bars, starting {FIRST_DAY}")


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
    write_bars()
    write_map()
