import { describe, expect, it } from 'vitest'
import { isInPlayArea, OUTLINE } from './area.ts'

describe('the play area', () => {
  it.each([
    ['Washington Square Park', 40.7308, -73.9973],
    ['Tompkins Square Park', 40.7265, -73.9817],
    ['Madison Square Park', 40.7421, -73.988],
    ['Canal St and Broadway', 40.7191, -74.0018],
    ['Pier 40', 40.7292, -74.0145],
    ['10th Ave and 33rd St', 40.7535, -74.0008],
    ['East Broadway', 40.7137, -73.9903],
  ])('includes %s', (_, lat, lon) => {
    expect(isInPlayArea({ lat, lon })).toBe(true)
  })

  it.each([
    ['Times Square', 40.758, -73.9855],
    ['Wall St', 40.706, -74.0088],
    ['Battery Park', 40.7033, -74.017],
    ['Williamsburg', 40.7143, -73.9614],
    ['Long Island City', 40.7447, -73.9485],
    ['Hoboken', 40.744, -74.0324],
  ])('leaves out %s', (_, lat, lon) => {
    expect(isInPlayArea({ lat, lon })).toBe(false)
  })

  it('has north and south edges on the lines in the spec', () => {
    const latOnLine = (a: number[], b: number[], lon: number) => a[0] + ((lon - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    const north = (lon: number) => latOnLine([40.7586, -74.008], [40.7431, -73.971], lon)
    const south = (lon: number) => latOnLine([40.7176, -74.0131], [40.7085, -73.9985], lon)
    for (const corner of OUTLINE.slice(0, 2)) expect(corner.lat).toBeCloseTo(north(corner.lon), 4)
    for (const corner of OUTLINE.slice(7, 9)) expect(corner.lat).toBeCloseTo(south(corner.lon), 4)
  })
})
