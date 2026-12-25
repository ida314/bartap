import { readFileSync } from 'node:fs'
import { test as base, expect, type Locator, type Page } from '@playwright/test'
import type { Bar, BarList } from '../src/game/day.ts'
import type { Spot } from '../src/game/score.ts'
import { isInPlayArea } from '../src/map/area.ts'
import { type Camera, cameraFor } from '../src/map/camera.ts'

export { expect }

export const TODAY = '2026-12-24'
const DAY = 24 * 60 * 60 * 1000

export const noonInNewYork = (date: string) => new Date(`${date}T12:00:00-05:00`)
export const daysLater = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)

/** Every check starts at noon on TODAY, and fails if the page throws an error. */
export const test = base.extend({
  page: async ({ page }, runCheck) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.clock.setFixedTime(noonInNewYork(TODAY))
    await runCheck(page)
    expect(errors).toEqual([])
  },
})

const { firstDay, bars }: BarList = JSON.parse(readFileSync(new URL('../public/data/bars.json', import.meta.url), 'utf8'))
export const barNames = bars.map((bar) => bar.name)
export const barOn = (date: string): Bar => bars[((Date.parse(date) - Date.parse(firstDay)) / DAY) % bars.length]
/** The first day a bar comes up. */
export const dateOf = (name: string) => daysLater(firstDay, barNames.indexOf(name))

export const barCard = (page: Page) => page.getByRole('link', { name: "Today's bar" })
export const pin = (page: Page) => page.getByRole('button', { name: 'Remove the pin' })
export const lockIn = (page: Page) => page.getByRole('button', { name: 'Lock in guess' })

/** Goes from the start screen to a map that has finished drawing. */
export async function openBar(page: Page) {
  await page.goto('/')
  await barCard(page).click()
  await mapIsStill(page)
}

export const mapIsStill = (page: Page) => expect(page.locator('[aria-busy]')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 })

/** Puts the pin exactly where the player would aim it, and returns the spot under its tip. */
export async function aim(page: Page, target: Spot): Promise<Spot> {
  // The first tap zooms in. It goes a little too high, so the pin doesn't cover the target.
  const { width, height } = await mapBox(page)
  const first = await tapMap(page, target, cameraFor([], { width, height }), -3)
  return tapMap(page, target, cameraFor([first], { width, height }))
}

/** Locks in the pin and waits until the map shows the answer. */
export async function submit(page: Page) {
  await lockIn(page).tap()
  await expect(pin(page)).toBeHidden()
  await mapIsStill(page)
}

/** Plays the whole round and returns the exact spot that was guessed. */
export async function guess(page: Page, target: Spot): Promise<Spot> {
  const spot = await aim(page, target)
  await submit(page)
  return spot
}

/** The way a friend plays it, from opening the site to a score that is still there after a refresh. */
export async function playJourney(page: Page) {
  const bar = barOn(TODAY)
  await openBar(page)
  await expect(page.getByRole('heading', { name: bar.name })).toBeVisible()

  const spot = await aim(page, spotAway(bar, 250))
  await lockIn(page).tap()
  const points = (await page.getByText(/^\d+ points$/).textContent())!
  await expect(page.getByText(`Hot, ${written(metersBetween(spot, bar))} away.`)).toBeVisible()

  await page.getByRole('link', { name: 'Done' }).tap()
  await expect(barCard(page)).toContainText(points)
  await page.reload()
  await expect(barCard(page)).toContainText(points)

  await barCard(page).tap()
  await mapIsStill(page)
  await expect(page.getByText(points)).toBeVisible()
}

export async function tapMap(page: Page, target: Spot, camera: Camera, offsetY = 0): Promise<Spot> {
  const wanted = await toPixel(page, target, camera)
  const pixel = { x: Math.round(wanted.x), y: Math.round(wanted.y + offsetY) }
  await page.touchscreen.tap(pixel.x, pixel.y)
  await expect(pin(page)).toBeVisible()
  await mapIsStill(page)
  return toSpot(page, pixel, camera)
}

/** Two quick taps in the same place, then a moment for the second one to do something. */
export async function doubleTap(page: Page, button: Locator) {
  const { x, y, width, height } = (await button.boundingBox())!
  for (const wait of [100, 300]) {
    await page.touchscreen.tap(x + width / 2, y + height / 2)
    await page.waitForTimeout(wait)
  }
}

export async function mapBox(page: Page) {
  return (await page.locator('canvas').boundingBox())!
}

/** The straight-line distance in the spec, worked out apart from the game. */
export const metersBetween = (a: Spot, b: Spot) => Math.sqrt(((a.lon - b.lon) * 84357) ** 2 + ((a.lat - b.lat) * 111132) ** 2)

/** A distance the way the spec writes it, worked out apart from the game. */
export function written(meters: number): string {
  const rounded = (distance: number) => (Math.round(distance / 10) * 10).toLocaleString('en-US')
  return `${rounded(meters)} m (${rounded(meters / 0.3048)} ft)`
}

/** A place in the play area this many meters from `from`. */
export function spotAway(from: Spot, meters: number): Spot {
  for (let turn = 0; turn < 2 * Math.PI; turn += Math.PI / 8) {
    const move = (distance: number) => ({
      lat: from.lat + (Math.cos(turn) * distance) / 111132,
      lon: from.lon + (Math.sin(turn) * distance) / 84357,
    })
    // Aim a bit further too, to stay clear of the edge.
    if (isInPlayArea(move(meters)) && isInPlayArea(move(meters + 200))) return move(meters)
  }
  throw new Error(`Nothing in the play area is ${meters} m away.`)
}

// The checks work out for themselves where a place is on the screen. If the map were turned,
// moved or zoomed differently than it should be, their taps would land somewhere else.

const TURN = (29 * Math.PI) / 180
const world = ({ lat, lon }: Spot) => ({
  x: 256 + (lon / 360) * 512,
  y: 256 - (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) * 256,
})

export async function toPixel(page: Page, spot: Spot, { center, zoom }: Camera) {
  const box = await mapBox(page)
  const [a, b] = [world(spot), world(center)]
  const [dx, dy] = [(a.x - b.x) * 2 ** zoom, (a.y - b.y) * 2 ** zoom]
  return {
    x: box.x + box.width / 2 + dx * Math.cos(TURN) + dy * Math.sin(TURN),
    y: box.y + box.height / 2 + dy * Math.cos(TURN) - dx * Math.sin(TURN),
  }
}

export async function toSpot(page: Page, pixel: { x: number; y: number }, { center, zoom }: Camera): Promise<Spot> {
  const box = await mapBox(page)
  const [dx, dy] = [pixel.x - box.x - box.width / 2, pixel.y - box.y - box.height / 2]
  const middle = world(center)
  const x = middle.x + (dx * Math.cos(TURN) - dy * Math.sin(TURN)) / 2 ** zoom
  const y = middle.y + (dy * Math.cos(TURN) + dx * Math.sin(TURN)) / 2 ** zoom
  return {
    lat: (Math.atan(Math.exp(((256 - y) / 256) * Math.PI)) * 360) / Math.PI - 90,
    lon: ((x - 256) / 512) * 360,
  }
}

/** Reads pixels off the screen as [red, green, blue], in boxes around the given points. */
export async function readPixels(page: Page, points: { x: number; y: number }[], width = 1, height = 1) {
  const screen = page.viewportSize()!
  for (const { x, y } of points) {
    if (x < width / 2 || y < height / 2 || x > screen.width - width / 2 || y > screen.height - height / 2) {
      throw new Error(`The point ${Math.round(x)}, ${Math.round(y)} isn't on the screen.`)
    }
  }
  const picture = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ({ picture, points, width, height }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      canvas.drawImage(image, 0, 0)
      return points.map(({ x, y }) => {
        const { data } = canvas.getImageData(Math.round(x - width / 2), Math.round(y - height / 2), width, height)
        return Array.from({ length: width * height }, (_, i) => [...data.slice(i * 4, i * 4 + 3)])
      })
    },
    { picture, points, width, height },
  )
}
