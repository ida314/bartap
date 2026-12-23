import { describe, expect, it } from 'vitest'
import { newRecord, parseRecord } from './record.ts'

const today = '2026-12-23'
const guesses = [{ lat: 40.73, lon: -73.99 }]

describe('parseRecord', () => {
  it('brings back what was saved today', () => {
    const playing = { date: today, guesses, score: null }
    const finished = { date: today, guesses, score: 449 }
    expect(parseRecord(JSON.stringify(playing), today)).toEqual(playing)
    expect(parseRecord(JSON.stringify(finished), today)).toEqual(finished)
  })

  it('throws away a record from another date', () => {
    expect(parseRecord(JSON.stringify({ date: '2026-12-22', guesses, score: 449 }), today)).toEqual(newRecord(today))
  })

  it.each([
    ['nothing saved', null],
    ['not JSON', 'oops'],
    ['null', 'null'],
    ['no guesses', JSON.stringify({ date: today, score: null })],
    ['a broken guess', JSON.stringify({ date: today, guesses: [{ lat: 40.73 }], score: null })],
    ['an empty guess', JSON.stringify({ date: today, guesses: [null], score: null })],
    ['a broken score', JSON.stringify({ date: today, guesses, score: '449' })],
  ])('starts fresh with %s', (_, saved) => {
    expect(parseRecord(saved, today)).toEqual(newRecord(today))
  })
})
