import { describe, expect, it, test } from 'vitest'
import { dayScore, distanceInMeters, inMetersAndFeet, pointsFor, temperatureFor } from './score.ts'

// Expected values come from "Temperature" and "Score" in SPEC.md.

describe('distanceInMeters', () => {
  const bar = { lat: 40.7287, lon: -73.9897 }

  it('is zero for the same spot', () => {
    expect(distanceInMeters(bar, bar)).toBe(0)
  })

  it('measures north-south, east-west and diagonal distances', () => {
    expect(distanceInMeters(bar, { lat: 40.7297, lon: -73.9897 })).toBeCloseTo(111.1, 1)
    expect(distanceInMeters(bar, { lat: 40.7287, lon: -73.9887 })).toBeCloseTo(84.4, 1)
    expect(distanceInMeters(bar, { lat: 40.7297, lon: -73.9887 })).toBeCloseTo(139.5, 1)
  })
})

test.each([
  [0, '0 m (0 ft)'],
  [20, '20 m (70 ft)'],
  [860, '860 m (2,820 ft)'],
  // The feet come from the real distance, not from the rounded meters.
  [1704, '1,700 m (5,590 ft)'],
])('%i m is written as %s', (meters, text) => {
  expect(inMetersAndFeet(meters)).toBe(text)
})

test.each([
  [0, 1000],
  [40, 1000],
  [41, 921],
  [80, 852],
  [400, 449],
  [1000, 135],
])('a guess %i m away earns %i points', (meters, points) => {
  expect(pointsFor(meters)).toBe(points)
})

test.each([
  [0, 'on fire'],
  [149, 'on fire'],
  [150, 'hot'],
  [399, 'hot'],
  [400, 'warm'],
  [799, 'warm'],
  [800, 'cold'],
  [1499, 'cold'],
  [1500, 'freezing'],
])('a guess %i m away is %s', (meters, temperature) => {
  expect(temperatureFor(meters)).toBe(temperature)
})

describe('dayScore', () => {
  it('is what the guess earns when the hint was not used', () => {
    expect(dayScore(80, false)).toBe(852)
  })

  it('takes 30% off when the hint was used', () => {
    expect(dayScore(0, true)).toBe(700)
  })

  it('rounds a half up, as in 70% of 45 points', () => {
    expect(dayScore(1550, false)).toBe(45)
    expect(dayScore(1550, true)).toBe(32)
  })
})
