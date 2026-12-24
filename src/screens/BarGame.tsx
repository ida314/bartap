import { useEffect, useRef, useState } from 'react'
import { type Bar, barFor, type BarList, dateKey, type Neighborhood } from '../game/day.ts'
import { bestGuess, compareLastTwo, GUESSES_PER_ROUND, isOver } from '../game/round.ts'
import { dayScore, distanceInMeters, HINT_COST, type Spot, type Temperature, temperatureFor } from '../game/score.ts'
import { CityMap, type CityMapControls, Shade } from '../map/CityMap.tsx'
import { BarMarker, GuessMarker, Pin } from '../map/markers.tsx'
import { LOOKS, NO_GUESS_YET } from '../map/shapes.ts'
import { Loading } from './Loading.tsx'
import { useRecord } from './useRecord.ts'

export default function BarGame() {
  // Set once, so a round that is still open at midnight finishes as part of the day it started.
  const [today] = useState(() => dateKey(new Date()))
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    // The neighborhoods load now too, so the hint can answer right away.
    Promise.all([load<BarList>('bars'), load<Neighborhood[]>('neighborhoods')]).then(([list, neighborhoods]) => {
      const bar = barFor(list, today)
      setTarget({ bar, neighborhood: neighborhoods.find(({ name }) => name === bar.neighborhood)! })
    })
  }, [today])

  return target ? <Round {...target} today={today} /> : <Loading />
}

/** What the player is looking for. */
interface Target {
  bar: Bar
  neighborhood: Neighborhood
}

async function load<List>(name: string): Promise<List> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`)
  return response.json()
}

function Round({ bar, neighborhood, today }: Target & { today: string }) {
  const [record, save] = useRecord(today)
  const { guesses, usedHint, score } = record
  const [restored] = useState(guesses.length)
  const [pin, setPin] = useState<{ spot: Spot; afterZoom: boolean } | null>(null)
  const map = useRef<CityMapControls>(null)

  const distances = guesses.map((guess) => distanceInMeters(guess, bar))
  const over = isOver(distances)

  /** The whole play area during the round, and the best guess with the bar at the end. */
  function spotsToShow(guesses: Spot[], distances: number[]) {
    return isOver(distances) ? [guesses[bestGuess(distances)], bar] : []
  }

  function aim(spot: Spot) {
    if (!over) setPin({ spot, afterZoom: map.current!.zoomInOn(spot) })
  }

  function lockIn(spot: Spot) {
    const nextGuesses = [...guesses, spot]
    const nextDistances = [...distances, distanceInMeters(spot, bar)]
    save({ ...record, guesses: nextGuesses, score: isOver(nextDistances) ? dayScore(nextDistances, usedHint) : null })
    setPin(null)
    map.current!.show(spotsToShow(nextGuesses, nextDistances))
  }

  function takeHint() {
    save({ ...record, usedHint: true })
    map.current!.show([])
  }

  return (
    <main className="mx-auto flex h-dvh max-w-[560px] flex-col bg-white">
      <header className="flex items-start gap-2 py-[18px] pr-2 pl-5">
        <h1 className="flex-1 text-[34px]/[38px] font-extrabold tracking-[-0.02em] text-balance">{bar.name}</h1>
        <a href="#" aria-label="Close" className="-mt-[3px] grid size-11 place-items-center">
          <svg viewBox="0 0 24 24" className="size-6" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </a>
      </header>

      <div className="bg-water min-h-0 flex-1">
        <CityMap ref={map} start={spotsToShow(guesses, distances)} onTap={aim}>
          {usedHint && <Shade outline={neighborhood.outline} />}
          {guesses.map((guess, i) => (
            <GuessMarker key={i} at={guess} number={i + 1} temperature={temperatureFor(distances[i])} isNew={i >= restored} />
          ))}
          {over && <BarMarker at={bar} name={bar.name} isNew={guesses.length > restored} />}
          {pin && (
            // The key makes it land again when it moves.
            <Pin key={`${pin.spot.lat},${pin.spot.lon}`} at={pin.spot} afterZoom={pin.afterZoom} onRemove={() => setPin(null)} />
          )}
        </CityMap>
      </div>

      <div className="px-5 pt-6 pb-[max(28px,env(safe-area-inset-bottom))]">
        <div className="flex h-16 items-center gap-4">
          <PanelShape temperature={shownTemperature(distances)} />
          <div role="status">
            {pin ? <Message title="Right here?" line="Tap again to move the pin." /> : <Result distances={distances} score={score} />}
          </div>
        </div>
        <div className="mt-6 h-14">
          {pin && (
            <button type="button" onClick={() => lockIn(pin.spot)} className={ACTION}>
              Lock in guess {guesses.length + 1} of {GUESSES_PER_ROUND}
            </button>
          )}
          {over && <Done />}
          {!pin && !over && <Hint where={neighborhood.where} isUsed={usedHint} onTake={takeHint} />}
        </div>
      </div>
    </main>
  )
}

const ACTION = 'bg-action grid h-14 w-full cursor-pointer place-items-center rounded-full text-lg font-extrabold'

/**
 * False for the first half second. What appears where a button just was waits for it, so the second tap of a double
 * tap does nothing.
 */
function useReady(): boolean {
  const [isReady, setIsReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 500)
    return () => clearTimeout(timer)
  }, [])
  return isReady
}

function Done() {
  const isReady = useReady()
  return (
    <a href={isReady ? '#' : undefined} className={ACTION}>
      Done
    </a>
  )
}

/** The link to the neighborhood hint, or what it says once it's used. */
function Hint({ where, isUsed, onTake }: { where: string; isUsed: boolean; onTake: () => void }) {
  const isReady = useReady()
  return (
    // Screen readers read the hint aloud when it replaces the link.
    <div aria-live="polite" className="grid h-full place-items-center text-center">
      {isUsed ? (
        <p className="text-soft leading-[22px]">
          It's {where}. <span className="whitespace-nowrap">Score cut by {HINT_COST}%.</span>
        </p>
      ) : (
        <button type="button" disabled={!isReady} onClick={onTake} className="text-link h-12 cursor-pointer px-4">
          Show the neighborhood for {HINT_COST}% less
        </button>
      )}
    </div>
  )
}

const CHANGES = {
  hotter: 'Hotter than last time. ',
  colder: 'Colder than last time. ',
  same: 'About the same as last time. ',
}

/** What the panel says while no pin is down. */
function Result({ distances, score }: { distances: number[]; score: number | null }) {
  if (score !== null) {
    const meters = Math.round(Math.min(...distances) / 10) * 10
    return <Message title={`${score} points`} line={`Your best guess was ${meters.toLocaleString('en-US')} m away.`} />
  }
  if (distances.length === 0) return <Message title="Where is it?" line="Tap the map to zoom in and aim." />

  const { word } = LOOKS[temperatureFor(distances.at(-1)!)]
  const change = compareLastTwo(distances)
  const left = GUESSES_PER_ROUND - distances.length
  return <Message title={word} line={`${change ? CHANGES[change] : ''}${left} ${left === 1 ? 'guess' : 'guesses'} left.`} />
}

function Message({ title, line }: { title: string; line: string }) {
  return (
    <>
      <p className="text-[34px]/[38px] font-extrabold tracking-[-0.025em]">{title}</p>
      <p className="text-soft mt-0.5 leading-[22px]">{line}</p>
    </>
  )
}

/** The latest guess during the round, and the best one at the end. */
function shownTemperature(distances: number[]): Temperature | null {
  if (distances.length === 0) return null
  return temperatureFor(isOver(distances) ? Math.min(...distances) : distances.at(-1)!)
}

function PanelShape({ temperature }: { temperature: Temperature | null }) {
  const { color, outline } = temperature ? LOOKS[temperature] : NO_GUESS_YET
  return (
    <div
      data-testid="temperature"
      aria-hidden
      // Changes just after the marker lands on the map.
      className="ease-settle size-16 flex-none transition-[clip-path,background-color] delay-850 duration-600"
      style={{ backgroundColor: color, clipPath: outline }}
    />
  )
}
