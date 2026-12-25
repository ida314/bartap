import type {
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import type { Spot } from '../game/score.ts'
import { OUTLINE } from './area.ts'

const WATER = '#d6e5f0'
const LAND = '#e9edf2'
const PARK = '#c9e3c1'
const STREET = '#ffffff'
const SHADE = '#dcd2f3'

/** Below this zoom the map only names neighborhoods. From here on it names streets. */
export const CLOSE = 13.5

/** Gramercy is a little west of its middle and the East Village a little southeast, to stay clear of the taxi on 2nd Ave. */
const NEIGHBORHOODS: Record<string, Spot> = {
  Chelsea: { lat: 40.7472, lon: -73.9992 },
  Gramercy: { lat: 40.7381, lon: -73.9877 },
  'West Village': { lat: 40.7352, lon: -74.0069 },
  'East Village': { lat: 40.7245, lon: -73.9831 },
  SoHo: { lat: 40.7233, lon: -74.0026 },
  'Lower East Side': { lat: 40.7185, lon: -73.9842 },
  Chinatown: { lat: 40.7138, lon: -73.9958 },
  Tribeca: { lat: 40.7184, lon: -74.0082 },
}

const kindIs = (...kinds: string[]): ExpressionSpecification => ['in', ['get', 'kind'], ['literal', kinds]]
const isArea: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon']

/** Leaves out tunnels, driveways and parking lots. */
const streets = (...kinds: string[]): ExpressionSpecification => [
  'all',
  kindIs(...kinds),
  ['!', ['has', 'is_tunnel']],
  ['!=', ['get', 'kind_detail'], 'service'],
]

/** A line as wide as the real street, from building to building. */
function streetWidth(meters: number): ExpressionSpecification {
  const metersPerPixel = (zoom: number) => 30_369_000 / (512 * 2 ** zoom) // at this latitude
  return ['interpolate', ['exponential', 2], ['zoom'], 11, meters / metersPerPixel(11), 18, meters / metersPerPixel(18)]
}

/** "East 7th Street" becomes "E 7th St". */
const streetName = [
  ['East ', 'E '],
  ['West ', 'W '],
  [' Street', ' St'],
  [' Avenue', ' Ave'],
].reduce<ExpressionSpecification>((name, [long, short]) => ['join', ['split', name, long], short], ['get', 'name'])

function streetNames(id: string, minzoom: number, filter: ExpressionSpecification): SymbolLayerSpecification {
  return {
    id,
    type: 'symbol',
    source: 'city',
    'source-layer': 'roads',
    minzoom,
    filter: ['all', ['has', 'name'], filter],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 220,
      'text-field': ['case', ['==', ['get', 'name'], 'West Street'], 'West St', streetName],
      'text-font': ['Noto Sans Medium'],
      'text-size': ['interpolate', ['linear'], ['zoom'], CLOSE, 10.5, 16, 13],
    },
    paint: { 'text-color': '#5f677a', 'text-halo-color': '#f4f6f9', 'text-halo-width': 1.6 },
  }
}

/**
 * The map's colors and names. It has no layer for bars and restaurants, and the map files don't
 * contain them either.
 */
export function cityStyle(folder: string): StyleSpecification {
  return {
    version: 8,
    glyphs: `${folder}fonts/{fontstack}/{range}.pbf`,
    sources: {
      city: {
        type: 'vector',
        tiles: [`${folder}{z}/{x}/{y}.pbf`],
        minzoom: 11,
        maxzoom: 15,
        bounds: [
          Math.min(...OUTLINE.map((corner) => corner.lon)),
          Math.min(...OUTLINE.map((corner) => corner.lat)),
          Math.max(...OUTLINE.map((corner) => corner.lon)),
          Math.max(...OUTLINE.map((corner) => corner.lat)),
        ],
        attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
      },
      outside: { type: 'geojson', data: everythingOutside() },
      neighborhoods: { type: 'geojson', data: neighborhoodNames() },
      // Empty until the hint is used.
      shade: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': WATER } },
      { id: 'land', type: 'fill', source: 'city', 'source-layer': 'earth', filter: isArea, paint: { 'fill-color': LAND } },
      // Below everything else on land, so only the blocks change color.
      { id: 'shade', type: 'fill', source: 'shade', paint: { 'fill-color': SHADE } },
      {
        id: 'parks',
        type: 'fill',
        source: 'city',
        'source-layer': 'landuse',
        filter: kindIs('park', 'playground', 'recreation_ground', 'cemetery'),
        paint: { 'fill-color': PARK },
      },
      {
        id: 'streets',
        type: 'line',
        source: 'city',
        'source-layer': 'roads',
        filter: streets('minor_road'),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': STREET, 'line-width': streetWidth(16) },
      },
      {
        id: 'avenues',
        type: 'line',
        source: 'city',
        'source-layer': 'roads',
        filter: streets('major_road', 'highway'),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': STREET, 'line-width': streetWidth(26) },
      },
      // On top of the streets, so bridges stop at the shore instead of in the middle of the river.
      { id: 'water', type: 'fill', source: 'city', 'source-layer': 'water', filter: isArea, paint: { 'fill-color': WATER } },
      { id: 'piers', type: 'fill', source: 'city', 'source-layer': 'landuse', filter: kindIs('pier'), paint: { 'fill-color': LAND } },
      streetNames('avenue-names', CLOSE, streets('major_road', 'highway')),
      streetNames('street-names', 15, streets('minor_road')),
      // Covers the rest of the city, so the play area looks like an island.
      { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': WATER } },
      {
        id: 'neighborhood-names',
        type: 'symbol',
        source: 'neighborhoods',
        maxzoom: CLOSE,
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-allow-overlap': true },
        paint: { 'text-color': '#5c6478', 'text-halo-color': '#eef1f5', 'text-halo-width': 1.6 },
      },
    ],
  }
}

/**
 * The color of the piers while an area is shaded. They lie on top of the water, where the shade can't reach them, so
 * the ones that touch the area change their own color.
 */
export function pierColor(area: object): ExpressionSpecification {
  return ['case', ['==', ['distance', area], 0], SHADE, LAND]
}

/** A large rectangle with the play area cut out of it. */
function everythingOutside(): GeoJSONSourceSpecification['data'] {
  const hole = OUTLINE.map(({ lat, lon }) => [lon, lat])
  const rectangle = [
    [-75, 40],
    [-73, 40],
    [-73, 41.5],
    [-75, 41.5],
    [-75, 40],
  ]
  return { type: 'Polygon', coordinates: [rectangle, [...hole, hole[0]]] }
}

function neighborhoodNames(): GeoJSONSourceSpecification['data'] {
  return {
    type: 'FeatureCollection',
    features: Object.entries(NEIGHBORHOODS).map(([name, { lat, lon }]) => ({
      type: 'Feature',
      properties: { name },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    })),
  }
}
