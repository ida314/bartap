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
  // These are easy to lose. They share a permit or license with other bars, or the city maps it over 90 m away,
  // or they brew their own beer, or somebody else has applied for a permit under the same name.
  '2A': { lat: 40.7231, lon: -73.9859 },
  'The DL': { lat: 40.7187, lon: -73.9891 },
  'Cafe Wha?': { lat: 40.73, lon: -74.0005 },
  Boxers: { lat: 40.7401, lon: -73.9928 },
  'The Tippler': { lat: 40.7422, lon: -74.0063 },
  'Torch & Crown Brewing Company': { lat: 40.7267, lon: -74.004 },
  Nowhere: { lat: 40.7317, lon: -73.9839 },
  'Le Dive': { lat: 40.7148, lon: -73.9908 },
}

test('at least 500 bars, each in the play area, on record and with a name of its own', () => {
  const { bars }: { bars: (BarList['bars'][number] & OnRecord)[] } = read('bars.json')
  expect(bars.length).toBeGreaterThanOrEqual(500)
  expect(bars.filter((bar) => !isInPlayArea(bar))).toEqual([])

  // A state liquor license looks like 0340-23-126471, with -01 at the end if it's for one more bar in the same place,
  // and a city food permit looks like 50133883.
  const isOnRecord = ({ license = '', permit = '' }: OnRecord) =>
    /^\d{4}-\d{2}-\d{5,6}(-\d{2})*$/.test(license) || /^\d{8}$/.test(permit)
  expect(bars.filter((bar) => !isOnRecord(bar))).toEqual([])

  const timesUsed = new Map<string, number>()
  for (const { name, otherNames = [] } of read('places.json') as Place[]) {
    for (const used of new Set([name, ...otherNames].map(plain))) timesUsed.set(used, (timesUsed.get(used) ?? 0) + 1)
  }
  expect(bars.filter(({ name }) => timesUsed.get(plain(name)) !== 1)).toEqual([])
})

test('famous bars are on the list, where they really are, and a hookah bar is not', () => {
  const { bars }: BarList = read('bars.json')
  const metersOff = (name: string, spot: Spot) => distanceInMeters(bars.find((bar) => bar.name === name) ?? { lat: 0, lon: 0 }, spot)
  expect(Object.entries(FAMOUS).filter(([name, spot]) => metersOff(name, spot) > 100)).toEqual([])
  expect(bars.filter(({ name }) => name === 'Kazuza')).toEqual([])
})

test('at least 4,500 real places, once each and with all their names', () => {
  const places: Place[] = read('places.json')
  expect(places.length).toBeGreaterThanOrEqual(4500)

  // The company behind a place and an office cafeteria aren't places that players know.
  expect(places.filter(({ name }) => /\b(llc|inc|corp|corporation|ltd|limited)\b/i.test(name))).toEqual([])
  expect(places.filter(({ name }) => /google|netflix|linkedin|ernst & young/i.test(name))).toEqual([])

  // Two places with the same name less than 60 m apart are one place that's listed twice.
  const names = places.map(({ name }) => plain(name))
  const isListedTwice = (place: Place, i: number) =>
    places.some((other, j) => j > i && names[i] === names[j] && distanceInMeters(place, other) < 60)
  expect(places.filter(isListedTwice)).toEqual([])

  // The city maps these over 90 m away from where they are, or spells the name another way.
  const listed = (name: string) => places.filter((place) => plain(place.name) === plain(name))
  expect(['Boxers', 'City Vineyard', "Grace's", 'The Tippler', 'FYC/NYC'].filter((name) => listed(name).length !== 1)).toEqual([])

  const otherNames = (name: string) => listed(name).flatMap((place) => place.otherNames ?? [])
  expect(otherNames("Dunkin'")).toContain("Dunkin' Donuts")
  expect(otherNames('Pret A Manger')).toContain('Pret')
  // "Bluestockings" has "kings" in it, but it's a bookstore and not King's Cafe.
  expect(places.filter((place) => place.otherNames?.some((name) => plain(name) === 'bluestockings'))).toEqual([])
})

/** "The Bitter End" and "BITTER END" are the same name, and so are "FYC/NYC" and "F.Y.C / N.Y.C." */
const plain = (name: string) =>
  name
    .normalize('NFD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the /, '')
    .replace(/[^\p{Letter}\p{Number}]/gu, '')
