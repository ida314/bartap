import { expect, test } from 'vitest'
import type { Spot } from '../game/score.ts'
import { findRoute, type Street } from './streets.ts'

// A small town with corners 0.001 degrees apart. Rows go north and columns go east.
//
//   2,0 --- 2,1 --- 2,2
//    |       |       |
//   1,0 --- 1,1 --- 1,2     Column 1 is one-way north, row 1 is one-way west.
//    |       |       |
//   0,0 --- 0,1 --- 0,2     Everything else goes both ways.
const at = (row: number, column: number): Spot => ({ lat: 40.72 + row / 1000, lon: -74 + column / 1000 })
const street = (from: Spot, to: Spot, oneWay = false): Street => ({
  oneWay,
  line: [from, to].map(({ lat, lon }) => [Number(lat.toFixed(5)), Number(lon.toFixed(5))]),
})
const town = [0, 1, 2].flatMap((i) =>
  [0, 1].flatMap((j) => [
    i === 1 ? street(at(1, j + 1), at(1, j), true) : street(at(i, j), at(i, j + 1)),
    street(at(j, i), at(j + 1, i), i === 1),
  ]),
)
const corners = (route: Spot[] | null) => route?.map(({ lat, lon }) => [(lat - 40.72) * 1000, (lon + 74) * 1000].map((value) => Number(value.toFixed(1)) + 0))

test('goes straight on if the target is ahead on the same street', () => {
  expect(corners(findRoute(town, at(0, 0.2), at(0, 0.3), at(0, 0.8)))).toEqual([[0, 0.2], [0, 0.8]])
})

test('takes the shortest way and stops on the street next to the target', () => {
  // The target is a little west of column 0, two thirds of the way up its second block.
  expect(corners(findRoute(town, at(0, 0.5), at(0, 0.4), at(1.7, -0.2)))).toEqual([[0, 0.5], [0, 0], [1, 0], [1.7, 0]])
})

test('never turns around at the start', () => {
  // The target is right behind it, so it goes around the block.
  expect(corners(findRoute(town, at(0, 0.5), at(0, 0.6), at(0, 0.2)))).toEqual([[0, 0.5], [0, 1], [1, 1], [1, 0], [0, 0], [0, 0.2]])
})

test('follows one-way streets', () => {
  // East along row 1 is the wrong way.
  expect(corners(findRoute(town, at(0.5, 0), at(0.6, 0), at(1, 0.5)))).toEqual([[0.5, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [1, 1], [1, 0.5]])
})

test('follows the bends in a street', () => {
  const bent: Street = { oneWay: true, line: [[40.72, -74], [40.721, -74], [40.721, -73.999]] }
  expect(corners(findRoute([bent], at(0.5, 0), at(0.6, 0), at(1, 0.5)))).toEqual([[0.5, 0], [1, 0], [1, 0.5]])
})

test('finds nothing if there is no way', () => {
  expect(findRoute([street(at(0, 0), at(0, 1), true)], at(0, 0.5), at(0, 0.6), at(0, 0.2))).toBeNull()
  expect(findRoute([], at(0, 0), at(0, 1), at(1, 1))).toBeNull()
})
