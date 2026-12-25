import { expect, test } from 'vitest'
import { lengthOf, restOf, roundedPath } from './route.ts'

// 0.01 degrees of latitude are 1,111 m. A long leg north and one half as long back south.
const route = [
  { lat: 40.7, lon: -74 },
  { lat: 40.72, lon: -74 },
  { lat: 40.71, lon: -74 },
]
const LEG = 1111.32

test('a route is as long as its legs together', () => {
  expect(lengthOf(route)).toBeCloseTo(3 * LEG, 3)
})

test.each([
  [0, [40.7, 40.72, 40.71]],
  [LEG, [40.71, 40.72, 40.71]],
  [2.5 * LEG, [40.715, 40.71]],
  [9 * LEG, [40.71, 40.71]],
])('after %d m, the rest goes through %j', (meters, lats) => {
  const rest = restOf(route, meters)
  expect(rest.map(({ lat }) => Number(lat.toFixed(6)))).toEqual(lats)
})

test('turns are rounded, but never past the middle of a short step', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 4 },
  ]
  expect(roundedPath(points)).toBe('M0 0L14 0Q20 0 20 2L20 4')
})
