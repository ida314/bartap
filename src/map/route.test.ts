import { expect, test } from 'vitest'
import { spotAlong } from './route.ts'

// A long leg north and one half as long back south.
const route = [
  { lat: 40.7, lon: -74 },
  { lat: 40.72, lon: -74 },
  { lat: 40.71, lon: -74 },
]

test.each([
  [0, 40.7],
  [1 / 3, 40.71],
  [2 / 3, 40.72],
  [5 / 6, 40.715],
  [1 + 1 / 3, 40.71],
])('%f of the way is at %f', (progress, lat) => {
  expect(spotAlong(route, progress).lat).toBeCloseTo(lat, 6)
  expect(spotAlong(route, progress).lon).toBe(-74)
})
