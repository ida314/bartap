import { describe, expect, it } from 'vitest'
import { newRecord, parseRecord } from './record.ts'

const today = '2026-12-23'
const playing = { date: today, guesses: [{ lat: 40.73, lon: -73.99 }], usedHint: false, score: null }

describe('parseRecord', () => {
  it('brings back what was saved today', () => {
    const finished = { ...playing, usedHint: true, score: 314 }
    expect(parseRecord(JSON.stringify(playing), today)).toEqual(playing)
    expect(parseRecord(JSON.stringify(finished), today)).toEqual(finished)
  })

  it('throws away a record from another date', () => {
    expect(parseRecord(JSON.stringify({ ...playing, date: '2026-12-22' }), today)).toEqual(newRecord(today))
  })

  it.each([
    ['nothing saved', null],
    ['not JSON', 'oops'],
    ['null', 'null'],
    ['no guesses', JSON.stringify({ ...playing, guesses: undefined })],
    ['a broken guess', JSON.stringify({ ...playing, guesses: [{ lat: 40.73 }] })],
    ['an empty guess', JSON.stringify({ ...playing, guesses: [null] })],
    ['nothing about the hint', JSON.stringify({ ...playing, usedHint: undefined })],
    ['a broken score', JSON.stringify({ ...playing, score: '449' })],
  ])('starts fresh with %s', (_, saved) => {
    expect(parseRecord(saved, today)).toEqual(newRecord(today))
  })
})
