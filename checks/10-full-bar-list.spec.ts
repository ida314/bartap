import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { BarList } from '../src/game/day.ts'
import { distanceInMeters, type Spot } from '../src/game/score.ts'
import { isInPlayArea } from '../src/map/area.ts'

interface OnRecord {
  license?: string
  permit?: string
}
interface Place extends Spot {
  name: string
  otherNames?: string[]
}

const read = (file: string) => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), 'utf8'))

// Positions from memory of the city, not from the data.
const FAMOUS = {
  "McSorley's Old Ale House": { lat: 40.7287, lon: -73.9897 },
  'White Horse Tavern': { lat: 40.7357, lon: -74.0061 },
  'Old Town Bar': { lat: 40.7376, lon: -73.9892 },
  'Stonewall Inn': { lat: 40.7338, lon: -74.0021 },
  'Ear Inn': { lat: 40.726, lon: -74.0095 },
  'Peter McManus Cafe': { lat: 40.7414, lon: -73.9978 },
  'KGB Bar': { lat: 40.7265, lon: -73.99 },
  'Mercury Lounge': { lat: 40.7222, lon: -73.9867 },
  'The Bitter End': { lat: 40.7283, lon: -73.9992 },
  "Marie's Crisis Café": { lat: 40.7335, lon: -74.0033 },
  Pianos: { lat: 40.7211, lon: -73.9882 },
}

test('at least 500 bars, each in the play area, on record and with a name of its own', () => {
  const { bars }: { bars: (BarList['bars'][number] & OnRecord)[] } = read('bars.json')
  expect(bars.length).toBeGreaterThanOrEqual(500)
  expect(bars.filter((bar) => !isInPlayArea(bar))).toEqual([])

  // A state liquor license looks like 0340-23-126471 and a city food permit like 50133883.
  const isOnRecord = ({ license = '', permit = '' }: OnRecord) => /^\d{4}-\d{2}-\d{6}$/.test(license) || /^\d{8}$/.test(permit)
  expect(bars.filter((bar) => !isOnRecord(bar))).toEqual([])

  const timesUsed = new Map<string, number>()
  for (const { name, otherNames = [] } of read('places.json') as Place[]) {
    for (const used of new Set([name, ...otherNames].map(plain))) timesUsed.set(used, (timesUsed.get(used) ?? 0) + 1)
  }
  expect(bars.filter(({ name }) => timesUsed.get(plain(name)) !== 1)).toEqual([])
})

test('famous bars are on the list, where they really are', () => {
  const { bars }: BarList = read('bars.json')
  const metersOff = (name: string, spot: Spot) => distanceInMeters(bars.find((bar) => bar.name === name) ?? { lat: 0, lon: 0 }, spot)
  expect(Object.entries(FAMOUS).filter(([name, spot]) => metersOff(name, spot) > 100)).toEqual([])
})

/** "The Bitter End" and "BITTER END" are the same name. */
const plain = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{Letter}\p{Number} ]/gu, '')
    .trim()
    .replace(/^the /, '')
    .replace(/ +/g, ' ')
