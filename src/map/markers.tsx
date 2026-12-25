import type { Bar } from '../game/day.ts'
import type { Spot, Temperature } from '../game/score.ts'
import { useReducedMotion } from '../reducedMotion.ts'
import { Marker } from './CityMap.tsx'
import { LOOKS } from './shapes.ts'

interface GuessMarkerProps {
  at: Spot
  temperature: Temperature
  /** A new one pops onto the map. One from before a refresh is simply there. */
  isNew: boolean
}

/** The locked guess, in the shape and color of its temperature. */
export function GuessMarker({ at, temperature, isNew }: GuessMarkerProps) {
  const { word, color, outline } = LOOKS[temperature]
  const isStill = useReducedMotion()
  return (
    <Marker at={at}>
      {isNew && !isStill && <Ring color={color} />}
      <div role="img" aria-label={`Your guess: ${word}`} className={`relative size-9 ${isNew ? 'animate-pop animate-delay-780' : ''}`}>
        <div className="absolute inset-0 bg-white" style={{ clipPath: outline }} />
        <div data-testid="fill" className="absolute inset-[3.5px]" style={{ backgroundColor: color, clipPath: outline }} />
      </div>
    </Marker>
  )
}

/** Spreads out from the guess once, as it lands. */
function Ring({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      data-testid="ring"
      className="animate-ring animate-delay-780 absolute inset-0 rounded-full border-3 opacity-0"
      style={{ borderColor: color }}
    />
  )
}

/** Where the bar really is. Tapping it searches for the bar in Google Maps. */
export function BarMarker({ bar, isNew }: { bar: Bar; isNew: boolean }) {
  return (
    <Marker at={bar}>
      {/* Larger than the dot, so it's easy to tap. */}
      <a
        href={googleMapsSearch(bar)}
        target="_blank"
        rel="noreferrer"
        draggable={false}
        aria-label={`${bar.name} is here. Open in Google Maps`}
        title="Open in Google Maps"
        className={`pointer-events-auto grid size-11 place-items-center ${isNew ? 'animate-pop animate-delay-1100' : ''}`}
      >
        <span className="bg-ink size-[22px] rounded-full border-3 border-white" />
      </a>
    </Marker>
  )
}

/** Google's public link format, which needs no key. It holds only our own data. */
function googleMapsSearch({ name, address }: Bar): string {
  const query = new URLSearchParams({ api: '1', query: `${name}, ${address}, New York, NY` })
  return `https://www.google.com/maps/search/?${query}`
}

/** The guess that isn't locked in yet. Tapping it removes it. */
export function Pin({ at, afterZoom, onRemove }: { at: Spot; afterZoom: boolean; onRemove: () => void }) {
  return (
    <Marker at={at} tip>
      <button
        type="button"
        aria-label="Remove the pin"
        onClick={onRemove}
        className={`animate-land pointer-events-auto block origin-bottom cursor-pointer ${afterZoom ? 'animate-delay-480' : ''}`}
      >
        <svg viewBox="0 0 26 32" width="30" height="37" className="block">
          <path
            d="M13 32C6 23 1 18.5 1 12.5a12 12 0 0 1 24 0C25 18.5 20 23 13 32Z"
            fill="#15171e"
            stroke="white"
            strokeWidth="2"
          />
        </svg>
      </button>
    </Marker>
  )
}
