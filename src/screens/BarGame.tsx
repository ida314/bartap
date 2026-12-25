import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Bar, barFor, type BarList, dateKey, type Neighborhood } from '../game/day.ts'
import { dayScore, distanceInMeters, HINT_COST, inMetersAndFeet, type Spot, type Temperature, temperatureFor } from '../game/score.ts'
import { CityMap, type CityMapControls, DottedLine, Shade } from '../map/CityMap.tsx'
import { BarMarker, GuessMarker, Pin } from '../map/markers.tsx'
import { LOOKS, NO_GUESS_YET } from '../map/shapes.ts'
import { RideToBar } from '../map/traffic.tsx'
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
  const { guess, usedHint, score } = record
  const [isNew] = useState(guess === null)
  const [pin, setPin] = useState<{ spot: Spot; afterZoom: boolean } | null>(null)
  const map = useRef<CityMapControls>(null)

  const meters = guess && distanceInMeters(guess, bar)
  const temperature = meters === null ? null : temperatureFor(meters)

  function aim(spot: Spot) {
    if (!guess) setPin({ spot, afterZoom: map.current!.zoomInOn(spot) })
  }

  function lockIn(spot: Spot) {
    save({ ...record, guess: spot, score: dayScore(distanceInMeters(spot, bar), usedHint) })
    setPin(null)
    map.current!.show([spot, bar])
  }

  function takeHint() {
    save({ ...record, usedHint: true })
    map.current!.show([])
  }

  return (
    <main className="mx-auto flex h-dvh max-w-[560px] flex-col bg-white">
      <header className="py-[18px] pr-2 pl-5">
        <div className="flex items-start gap-2">
          <h1 className="flex-1 text-[34px]/[38px] font-extrabold tracking-[-0.02em] text-balance">{bar.name}</h1>
          <a href="#" aria-label="Close" className="-my-[3px] grid size-11 place-items-center">
            <svg viewBox="0 0 24 24" className="size-6" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </a>
        </div>
        {/* Its space stays when it goes away, so the map keeps its size. */}
        <p className={`text-soft mt-1 text-sm/5 ${guess ? 'invisible' : ''}`}>Place a pin on the map where you think it is.</p>
      </header>

      <div className="bg-water min-h-0 flex-1">
        <CityMap ref={map} start={guess ? [guess, bar] : []} onTap={aim} hasTraffic={!pin && !guess}>
          {usedHint && <Shade outline={neighborhood.outline} />}
          {guess && temperature && (
            <>
              <DottedLine from={guess} to={bar} isNew={isNew} />
              {isNew && <RideToBar from={guess} to={bar} />}
              <GuessMarker at={guess} temperature={temperature} isNew={isNew} />
              <BarMarker bar={bar} isNew={isNew} />
            </>
          )}
          {pin && (
            // The key makes it land again when it moves.
            <Pin key={`${pin.spot.lat},${pin.spot.lon}`} at={pin.spot} afterZoom={pin.afterZoom} onRemove={() => setPin(null)} />
          )}
        </CityMap>
      </div>

      <div className="px-5 pt-6 pb-[max(28px,env(safe-area-inset-bottom))]">
        <div className="flex h-16 items-center gap-4">
          <PanelShape temperature={temperature} />
          <div role="status">
            {pin ? <Message title="Right here?" line="Tap again to move the pin." /> : <Result meters={meters} score={score} isNew={isNew} />}
          </div>
        </div>
        <div className="mt-6 h-14">
          {pin && (
            <button type="button" onClick={() => lockIn(pin.spot)} className={ACTION}>
              Lock in guess
            </button>
          )}
          {guess && <Done />}
          {!pin && !guess && <Hint where={neighborhood.where} isUsed={usedHint} onTake={takeHint} />}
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

/** What the panel says while no pin is down. A new score waits until the taxi has reached the bar. */
function Result({ meters, score, isNew }: { meters: number | null; score: number | null; isNew: boolean }) {
  if (meters === null) return <Message title="Where is it?" line="Tap the map to zoom in and aim." />

  const line = (
    <>
      {LOOKS[temperatureFor(meters)].word}, <span className="whitespace-nowrap">{inMetersAndFeet(meters)} away.</span>
    </>
  )
  return (
    <div className={isNew ? 'animate-show animate-delay-2350' : ''}>
      <Message title={`${score} points`} line={line} />
    </div>
  )
}

function Message({ title, line }: { title: string; line: ReactNode }) {
  return (
    <>
      <p className="text-[34px]/[38px] font-extrabold tracking-[-0.025em]">{title}</p>
      <p className="text-soft mt-0.5 leading-[22px]">{line}</p>
    </>
  )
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
