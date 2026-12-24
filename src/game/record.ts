import type { Spot } from './score.ts'

/** What the browser remembers about one day. */
export interface DayRecord {
  date: string
  guesses: Spot[]
  usedHint: boolean
  /** The final score, or null until the round is over. */
  score: number | null
}

export function newRecord(date: string): DayRecord {
  return { date, guesses: [], usedHint: false, score: null }
}

/** Reads a saved record. One from another date, or one that makes no sense, counts as nothing saved. */
export function parseRecord(saved: string | null, today: string): DayRecord {
  try {
    const { date, guesses, usedHint, score } = JSON.parse(saved ?? '')
    if (
      date === today &&
      Array.isArray(guesses) &&
      guesses.every(isSpot) &&
      typeof usedHint === 'boolean' &&
      (score === null || Number.isFinite(score))
    ) {
      return { date, guesses, usedHint, score }
    }
  } catch {
    // Not JSON, so treat it like an empty record.
  }
  return newRecord(today)
}

function isSpot(value: unknown): value is Spot {
  const { lat, lon } = Object(value)
  return Number.isFinite(lat) && Number.isFinite(lon)
}
