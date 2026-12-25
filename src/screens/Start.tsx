import { useEffect, useRef, useState } from 'react'
import { dateKey } from '../game/day.ts'
import { LOOKS } from '../map/shapes.ts'
import { useReducedMotion } from '../reducedMotion.ts'
import { useRecord } from './useRecord.ts'

export function Start() {
  const today = useToday()
  return (
    <main className="mx-auto flex h-dvh max-w-[560px] flex-col bg-white">
      <header className="px-5 py-[18px]">
        <h1 className="text-[34px]/[38px] font-extrabold tracking-[-0.02em]">BarTap</h1>
        <p className="text-soft">{longDate(today)}</p>
      </header>
      <div className="bg-water grid min-h-0 flex-1 place-items-center">
        <ChangingShape />
      </div>
      <BarCard key={today} today={today} />
    </main>
  )
}

/** From hot up to on fire, down to freezing and back. */
const TOUR = (['hot', 'on fire', 'hot', 'warm', 'cold', 'freezing', 'cold', 'warm', 'hot'] as const).map((temperature) => LOOKS[temperature])
const MS_PER_CHANGE = 5000

/** Slowly turns into each of the five temperature shapes. It never rests on one, so they blend into each other. */
function ChangingShape() {
  const shape = useRef<HTMLDivElement>(null)
  const isStill = useReducedMotion()

  useEffect(() => {
    if (isStill) return
    const looks = TOUR.map(({ color, outline }) => ({ backgroundColor: color, clipPath: outline }))
    const animation = shape.current!.animate(looks, { duration: (TOUR.length - 1) * MS_PER_CHANGE, iterations: Infinity })
    return () => animation.cancel()
  }, [isStill])

  const { color, outline } = LOOKS.hot
  return <div ref={shape} aria-hidden data-testid="start-shape" className="size-48" style={{ backgroundColor: color, clipPath: outline }} />
}

function BarCard({ today }: { today: string }) {
  const [{ score }] = useRecord(today)
  const [title, line, action] =
    score === null
      ? ["Today's bar", 'Find it on the map in one guess.', 'Play']
      : [`${score} points`, 'A new bar comes at midnight.', 'See the map']

  return (
    <a href="#bar" aria-label={`Today's bar: ${title}. ${line}`} className="group block px-5 pt-6 pb-[max(28px,env(safe-area-inset-bottom))]">
      <h2 className="text-[34px]/[38px] font-extrabold tracking-[-0.025em]">{title}</h2>
      <p className="text-soft mt-0.5">{line}</p>
      <span className="bg-action mt-6 grid h-14 place-items-center rounded-full text-lg font-extrabold">{action}</span>
    </a>
  )
}

/** The date on the player's clock. It catches up when someone comes back to a page left open overnight. */
function useToday() {
  const [today, setToday] = useState(() => dateKey(new Date()))
  useEffect(() => {
    const update = () => setToday(dateKey(new Date()))
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return today
}

const longDate = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
