import { describe, expect, it } from 'vitest'
import { bestGuess, compareLastTwo, isOver } from './round.ts'

describe('isOver', () => {
  it.each([
    [[], false],
    [[900], false],
    [[900, 300], false],
    [[900, 300, 500], true],
    [[40], true],
    [[41], false],
    [[900, 12], true],
  ])('%j -> %s', (distances, over) => {
    expect(isOver(distances)).toBe(over)
  })
})

describe('bestGuess', () => {
  it('picks the closest guess, whenever it was made', () => {
    expect(bestGuess([900, 300, 500])).toBe(1)
    expect(bestGuess([200, 300, 500])).toBe(0)
  })

  it('picks the first of two equal guesses', () => {
    expect(bestGuess([500, 300, 300])).toBe(1)
  })
})

describe('compareLastTwo', () => {
  it.each([
    [[900], null],
    [[900, 300], 'hotter'],
    [[300, 900], 'colder'],
    [[300, 310], 'same'],
    [[300, 290], 'same'],
    [[300, 311], 'colder'],
    // Only the guess right before counts, not the best one.
    [[300, 900, 500], 'hotter'],
  ])('%j -> %s', (distances, answer) => {
    expect(compareLastTwo(distances)).toBe(answer)
  })
})
