import { useEffect, useState } from 'react'
import { dateKey } from '../game/day.ts'
import { GUESSES_PER_ROUND } from '../game/round.ts'
import { LOOKS } from '../map/shapes.ts'
import { useRecord } from './useRecord.ts'

export function Start() {
  const today = useToday()
  const { color, outline } = LOOKS.hot
  return (
    <main className="mx-auto flex h-dvh max-w-[560px] flex-col bg-white">
      <header className="px-5 py-[18px]">
        <h1 className="text-[34px]/[38px] font-extrabold tracking-[-0.02em]">BarTap</h1>
        <p className="text-soft">{longDate(today)}</p>
      </header>
      <div className="bg-water grid min-h-0 flex-1 place-items-center">
        <div aria-hidden className="size-48" style={{ background: color, clipPath: outline }} />
      </div>
      <BarCard key={today} today={today} />
    </main>
  )
}

function BarCard({ today }: { today: string }) {
  const [{ guesses, score }] = useRecord(today)
  const left = GUESSES_PER_ROUND - guesses.length
  const [title, line, action] =
    score !== null
      ? [`${score} points`, 'A new bar comes at midnight.', 'See the map']
      : guesses.length > 0
        ? ["Today's bar", `${left} ${left === 1 ? 'guess' : 'guesses'} left.`, 'Keep going']
        : ["Today's bar", `Find it on the map in ${GUESSES_PER_ROUND} guesses.`, 'Play']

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
