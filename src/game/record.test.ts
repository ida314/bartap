import { describe, expect, it } from 'vitest'
import { newRecord, parseRecord } from './record.ts'

const today = '2026-12-23'
const playing = { date: today, guess: null, usedHint: true, score: null }
const finished = { date: today, guess: { lat: 40.73, lon: -73.99 }, usedHint: true, score: 314 }

describe('parseRecord', () => {
  it('brings back what was saved today', () => {
    expect(parseRecord(JSON.stringify(playing), today)).toEqual(playing)
    expect(parseRecord(JSON.stringify(finished), today)).toEqual(finished)
  })

  it('throws away a record from another date', () => {
    expect(parseRecord(JSON.stringify({ ...finished, date: '2026-12-22' }), today)).toEqual(newRecord(today))
  })

  it.each([
    ['nothing saved', null],
    ['not JSON', 'oops'],
    ['null', 'null'],
    ['a score without a guess', JSON.stringify({ ...finished, guess: null })],
    ['a guess without a score', JSON.stringify({ ...finished, score: null })],
    ['a broken guess', JSON.stringify({ ...finished, guess: { lat: 40.73 } })],
    ['nothing about the hint', JSON.stringify({ ...finished, usedHint: undefined })],
    ['a broken score', JSON.stringify({ ...finished, score: '449' })],
    ['a round from when there were three guesses', JSON.stringify({ date: today, guesses: [finished.guess], usedHint: false, score: 314 })],
  ])('starts fresh with %s', (_, saved) => {
    expect(parseRecord(saved, today)).toEqual(newRecord(today))
  })
})
