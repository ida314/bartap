import { useState } from 'react'
import { type DayRecord, newRecord, parseRecord } from '../game/record.ts'

const KEY = 'bartap'

/** Today's saved record, and a function that replaces it. */
export function useRecord(today: string) {
  const [record, setRecord] = useState(() => read(today))

  function save(next: DayRecord) {
    setRecord(next)
    write(next)
  }

  return [record, save] as const
}

// A browser can block storage. The game still works then, but a refresh starts the round over.

function read(today: string): DayRecord {
  try {
    return parseRecord(localStorage.getItem(KEY), today)
  } catch {
    return newRecord(today)
  }
}

function write(record: DayRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(record))
  } catch {
    // Nothing to do. The round goes on without being saved.
  }
}
