import type { Spot } from './score.ts'

export interface Bar extends Spot {
  name: string
  /** The building and street, as on its license or permit. */
  address: string
  /** The name of the area it's in. */
  neighborhood: string
}

/** One of the city's neighborhood areas. */
export interface Neighborhood {
  name: string
  /** Completes "It's …", like "in the East Village". */
  where: string
  /** Its borders, as the coordinates of a GeoJSON MultiPolygon. */
  outline: number[][][][]
}

export interface BarList {
  firstDay: string
  /** In the order they come up. */
  bars: Bar[]
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** The date on the player's own clock, like "2026-12-23". */
export function dateKey(now: Date): string {
  const twoDigits = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`
}

/** 0 on the first day, 1 on the next. Reading both dates as UTC keeps daylight saving out of it. */
export function dayNumber(firstDay: string, today: string): number {
  return (Date.parse(today) - Date.parse(firstDay)) / MS_PER_DAY
}

/** When the list runs out, it starts again. */
export function barFor({ firstDay, bars }: BarList, today: string): Bar {
  const day = dayNumber(firstDay, today) % bars.length
  return bars[day < 0 ? day + bars.length : day]
}
