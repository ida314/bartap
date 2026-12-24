import { describe, expect, it } from 'vitest'
import { barFor, dateKey, dayNumber } from './day.ts'

describe('dateKey', () => {
  it('uses the date on the player’s own clock', () => {
    expect(dateKey(new Date(2026, 11, 23, 0, 0))).toBe('2026-12-23')
    expect(dateKey(new Date(2026, 11, 23, 23, 59))).toBe('2026-12-23')
    expect(dateKey(new Date(2027, 0, 4, 12, 0))).toBe('2027-01-04')
  })
})

describe('dayNumber', () => {
  it.each([
    ['2026-12-23', 0],
    ['2026-12-24', 1],
    ['2027-01-01', 9],
    // Across both clock changes in 2027.
    ['2027-12-23', 365],
    ['2026-12-22', -1],
  ])('counts whole days up to %s', (today, days) => {
    expect(dayNumber('2026-12-23', today)).toBe(days)
  })
})

describe('barFor', () => {
  const bars = ['A', 'B', 'C'].map((name) => ({ name, lat: 40.73, lon: -73.99, address: '1 Main St', neighborhood: 'SoHo' }))
  const nameOn = (today: string) => barFor({ firstDay: '2026-12-23', bars }, today).name

  it('goes through the list in order, then starts again', () => {
    expect(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map(nameOn)).toEqual(['A', 'B', 'C', 'A'])
  })

  it('still finds a bar if a phone’s date is before the first day', () => {
    expect(['2026-12-22', '2026-12-20', '2026-12-19'].map(nameOn)).toEqual(['C', 'A', 'C'])
  })
})
