import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { Spot } from '../src/game/score.ts'
import { cameraFor } from '../src/map/camera.ts'
import {
  aim,
  barOn,
  expect,
  lockIn,
  mapBox,
  mapIsStill,
  metersBetween,
  openBar,
  readPixels,
  spotAway,
  submit,
  tapMap,
  test,
  toPixel,
  toSpot,
  TODAY,
} from './helpers.ts'

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

const bar = barOn(TODAY)
const taxi = (page: Page) => page.getByTestId('taxi')
const boat = (page: Page) => page.getByTestId('boat')

// Street corners, from memory of the city.
const TAXI_STOPS = {
  '2nd Ave and 23rd St': { lat: 40.7386, lon: -73.9804 },
  '2nd Ave and 14th St': { lat: 40.7319, lon: -73.9853 },
  '2nd Ave and Houston St': { lat: 40.7237, lon: -73.9911 },
  'Houston St and Broadway': { lat: 40.7254, lon: -73.9968 },
  '6th Ave and Houston St': { lat: 40.7281, lon: -74.0029 },
  '6th Ave and 14th St': { lat: 40.7376, lon: -73.9967 },
  '6th Ave and 23rd St': { lat: 40.743, lon: -73.9928 },
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}
interface Point {
  x: number
  y: number
}
const middle = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 })
const boxOf = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!

/** Where something is at evenly spaced moments of one trip. */
function trip(page: Page, id: string, moments: number): Promise<Point[]> {
  return page.getByTestId(id).evaluate((element, moments) => {
    const [animation] = element.getAnimations()
    const { duration, delay = 0 } = animation.effect!.getTiming()
    const length = Number(duration)
    // The second trip, because the first one starts partway.
    const start = length + delay
    const places = Array.from({ length: moments }, (_, i) => {
      animation.currentTime = start + (length * (i + 0.5)) / moments
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })
    animation.currentTime = start + length / 2
    return places
  }, moments)
}

/** Stops the taxi at a moment of its trip, from 0 to 1, and returns the spot it's on. */
async function parkTaxi(page: Page, moment: number) {
  await taxi(page).evaluate((element, moment) => {
    const [animation] = element.getAnimations()
    const { duration, delay = 0 } = animation.effect!.getTiming()
    animation.pause()
    animation.currentTime = Number(duration) * (1 + moment) + delay
  }, moment)
  const { width, height } = await mapBox(page)
  return toSpot(page, middle(await boxOf(page, 'taxi')), cameraFor([], { width, height }))
}

/** The places where two pictures of the screen differ. */
function changes(page: Page, before: Buffer, after: Buffer): Promise<Point[]> {
  return page.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (picture) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
          const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!
          canvas.drawImage(image, 0, 0)
          return canvas.getImageData(0, 0, image.width, image.height)
        }),
      )
      const found = []
      for (let i = 0; i < a.data.length; i += 4) {
        const difference = Math.max(...[0, 1, 2].map((color) => Math.abs(a.data[i + color] - b.data[i + color])))
        if (difference > 8) found.push({ x: (i / 4) % a.width, y: Math.floor(i / 4 / a.width) })
      }
      return found
    },
    [before.toString('base64'), after.toString('base64')],
  )
}

const near = (point: Point, { x, y, width, height }: Box, room: number) =>
  point.x >= x - room && point.x <= x + width + room && point.y >= y - room && point.y <= y + height + room

test('on the start screen, one shape slowly changes and nothing else moves', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const shape = await boxOf(page, 'start-shape')
  const pictures = [await page.screenshot()]
  const amounts: number[] = []
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(1000)
    pictures.push(await page.screenshot())
    const changed = await changes(page, pictures[i], pictures[i + 1])
    amounts.push(changed.length)
    expect(changed.filter((point) => !near(point, shape, 1))).toEqual([])
  }
  // On its way back it can look the same as just before, so one pair of pictures may match.
  expect(amounts.filter((amount) => amount > 100).length).toBeGreaterThanOrEqual(2)

  // It passes through all five temperature colors.
  const colors = await page.getByTestId('start-shape').evaluate((element) => {
    const [animation] = element.getAnimations()
    const length = Number(animation.effect!.getTiming().duration)
    return Array.from({ length: 200 }, (_, i) => {
      animation.currentTime = (length * i) / 200
      return getComputedStyle(element).backgroundColor
    })
  })
  for (const color of ['rgb(222, 43, 31)', 'rgb(255, 122, 46)', 'rgb(255, 197, 48)', 'rgb(77, 168, 255)', 'rgb(47, 91, 255)']) {
    expect(colors).toContain(color)
  }
})

test('with nobody touching the map, only the taxi and the boat move', async ({ page }) => {
  await openBar(page)
  await expect(taxi(page)).toHaveCount(1)
  await expect(boat(page)).toHaveCount(1)
  // Names have faded in by now.
  await page.waitForTimeout(500)
  const look = async () => ({ picture: await page.screenshot(), taxi: await boxOf(page, 'taxi'), boat: await boxOf(page, 'boat') })
  const before = await look()
  await page.waitForTimeout(3000)
  const after = await look()

  const changed = await changes(page, before.picture, after.picture)
  const around = (id: 'taxi' | 'boat') => changed.filter((point) => near(point, before[id], 8) || near(point, after[id], 8))
  expect(around('taxi').length).toBeGreaterThan(10)
  expect(around('boat').length).toBeGreaterThan(10)
  expect(changed.length).toBe(new Set([...around('taxi'), ...around('boat')]).size)
})

for (const phone of [390, 360]) {
  test(`at ${phone} px, the taxi keeps to its streets, the boat to the river, and neither covers a name`, async ({ page }) => {
    await page.setViewportSize({ width: phone, height: 844 })
    await openBar(page)
    const { width, height } = await mapBox(page)
    const camera = cameraFor([], { width, height })
    const drive = await trip(page, 'taxi', 300)
    let last = -1
    for (const [corner, spot] of Object.entries(TAXI_STOPS)) {
      const pixel = await toPixel(page, spot, camera)
      const distances = drive.map(({ x, y }) => Math.hypot(x - pixel.x, y - pixel.y))
      const closest = distances.indexOf(Math.min(...distances))
      expect(distances[closest], corner).toBeLessThan(5)
      expect(closest, `${corner} comes in order`).toBeGreaterThan(last)
      last = closest
    }

    const box = await mapBox(page)
    const sail = (await trip(page, 'boat', 60)).filter((point) => near(point, box, -12))
    // On a phone, the river's upper part is off the screen. The boat still shows for at least half of its trip.
    expect(sail.length).toBeGreaterThanOrEqual(30)
    expect(sail.at(-1)!.y).toBeGreaterThan(sail[0].y + 250)

    // Take them away to see what's under them.
    await page.addStyleTag({ content: '[data-testid=taxi], [data-testid=boat] { visibility: hidden }' })
    const water = await readPixels(page, sail, 11, 11)
    expect(water.flat().filter((color) => String(color) !== '214,229,240')).toEqual([])
    const streets = await readPixels(page, drive.filter((point) => near(point, box, -8)), 9, 9)
    expect(streets.flat().filter((color) => Math.max(...color) < 0xb0)).toEqual([])
  })
}

test('they stay while a pin is down, under it, and taps go through them', async ({ page }) => {
  await openBar(page)
  const { width, height } = await mapBox(page)
  const parked = await parkTaxi(page, 0.3)
  // This tap lands right on the taxi.
  await tapMap(page, parked, cameraFor([], { width, height }))
  await expect(taxi(page)).toHaveCount(1)
  await expect(boat(page)).toHaveCount(1)
  const isUnderPin = await taxi(page).evaluate((element) => {
    const marker = document.querySelector('[aria-label="Remove the pin"]')!
    return Boolean(element.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(isUnderPin).toBe(true)

  // It's still on the same spot of the closer map, and drives on from there.
  const camera = cameraFor([parked], { width, height })
  const [now, expected] = [middle(await boxOf(page, 'taxi')), await toPixel(page, parked, camera)]
  expect(Math.hypot(now.x - expected.x, now.y - expected.y)).toBeLessThan(4)
  await taxi(page).evaluate((element) => element.getAnimations()[0].play())
  await expect.poll(async () => Math.abs(middle(await boxOf(page, 'taxi')).y - now.y)).toBeGreaterThan(30)
})

/** The city's streets, and whether each goes only from the start of its line to the end. */
const streets: { oneWay: boolean; line: number[][] }[] = JSON.parse(readFileSync(new URL('../public/data/streets.json', import.meta.url), 'utf8'))

/** Whether some street runs through the middle of this step, in its direction. */
function followsStreet(from: Spot, to: Spot): boolean {
  const flat = ({ lat, lon }: Spot) => ({ x: lon * 84357, y: lat * 111132 })
  const [a, b] = [flat(from), flat(to)]
  const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2]
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  return streets.some(({ oneWay, line }) =>
    line.slice(1).some(([lat, lon], i) => {
      const [start, end] = [flat({ lat: line[i][0], lon: line[i][1] }), flat({ lat, lon })]
      const [sx, sy] = [end.x - start.x, end.y - start.y]
      const share = Math.min(Math.max(((x - start.x) * sx + (y - start.y) * sy) / (sx * sx + sy * sy), 0), 1)
      const away = Math.hypot(start.x + share * sx - x, start.y + share * sy - y)
      const turn = (dx * sx + dy * sy) / (Math.hypot(dx, dy) * Math.hypot(sx, sy))
      return away < 12 && (oneWay ? turn : Math.abs(turn)) > 0.6
    }),
  )
}

// Today's bar is near Union Square.
const DRIVES = [
  { name: '2nd Ave', moment: 0.3, target: { lat: 40.7275, lon: -73.979 }, isInView: true },
  { name: 'outside the view', moment: 0.65, target: spotAway(bar, 300), isInView: false },
]
for (const { name, moment, target, isInView } of DRIVES) {
  test(`the guess plays one ring, and the taxi takes the streets to the bar from ${name}`, async ({ page }) => {
    await openBar(page)
    const taxiSpot = await parkTaxi(page, moment)
    const spot = await aim(page, target)
    // Write down what the player sees in every frame.
    await page.evaluate(() => {
      const seen: object[] = []
      const start = performance.now()
      Object.assign(window, { seen })
      const boxOf = (selector: string) => {
        const element = document.querySelector(selector)
        if (!element) return null
        const { x, y, width, height } = element.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2, size: width, opacity: Number(getComputedStyle(element).opacity) }
      }
      const write = () => {
        const points = [...document.querySelectorAll('[role=status] *')].find((element) => /^\d+ points$/.test(element.textContent!))
        let score = points ? 1 : 0
        for (let element = points; element; element = element.parentElement ?? undefined) score *= Number(getComputedStyle(element).opacity)
        const [ring, ride, guess, bar] = ['[data-testid=ring]', '[data-testid=ride]', '[aria-label^="Your guess"]', '[aria-label*=" is here"]'].map(boxOf)
        seen.push({ time: performance.now() - start, score, ring, ride, guess, bar, idle: document.querySelectorAll('[data-testid=taxi], [data-testid=boat]').length })
        requestAnimationFrame(write)
      }
      write()
    })
    await lockIn(page).tap()
    await page.waitForTimeout(4500)

    type Seen = (Point & { size: number; opacity: number }) | null
    const seen = await page.evaluate(() => (window as unknown as { seen: { time: number; score: number; ring: Seen; ride: Seen; guess: Seen; bar: Seen; idle: number }[] }).seen)
    // The taxi never disappears: it's on its loop with the boat, or on its way to the bar.
    expect(seen.filter(({ idle, ride }) => idle !== (ride ? 0 : 2))).toEqual([])

    // One ring: it shows up once and only grows.
    const ringFrames = seen.flatMap(({ ring }, frame) => (ring && ring.opacity > 0.02 ? [frame] : []))
    expect(ringFrames.length).toBeGreaterThan(3)
    expect(ringFrames.at(-1)! - ringFrames[0]).toBe(ringFrames.length - 1)
    const sizes = ringFrames.map((frame) => Math.round(seen[frame].ring!.size))
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b))
    expect(sizes.at(-1)!).toBeGreaterThan(sizes[0] * 1.5)

    // The score comes with the line and doesn't wait for the taxi.
    const locked = seen.find(({ ride }) => ride)!.time
    const scored = seen.find(({ score }) => score > 0.02)!.time - locked
    expect(scored).toBeGreaterThan(1000)
    expect(scored).toBeLessThan(2000)
    expect(seen.at(-1)!.score).toBe(1)

    const box = await mapBox(page)
    const camera = cameraFor([spot, bar], box)
    const start = await toPixel(page, taxiSpot, camera)
    expect(near(start, box, 0)).toBe(isInView)

    // Where it is every tenth of a second.
    const { seconds, places } = await page.getByTestId('ride').evaluate((element) => {
      const [animation] = element.getAnimations()
      const seconds = Number(animation.effect!.getTiming().duration) / 1000
      const places = Array.from({ length: Math.floor(seconds * 10) }, (_, i) => {
        animation.currentTime = i * 100
        const { x, y, width, height } = element.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      })
      animation.finish()
      return { seconds, places }
    })
    if (isInView) expect(Math.hypot(places[0].x - start.x, places[0].y - start.y)).toBeLessThan(4)
    // From outside the view, it comes in at the edge just as the map comes to rest.
    else expect(near(places[8], box, 20) && !near(places[8], box, -20)).toBe(true)

    // Every step follows a street in the right direction, except where it cuts a corner.
    const spots = await Promise.all(places.map((place) => toSpot(page, place, camera)))
    const steps = spots.slice(1).map((spot, i) => ({ from: spots[i], to: spot, meters: metersBetween(spots[i], spot) }))
    const astray = steps.map(({ from, to }) => !followsStreet(from, to))
    expect(astray.filter((isAstray, i) => isAstray && astray[i + 1])).toEqual([])
    expect(astray.filter(Boolean).length).toBeLessThan(steps.length / 8)

    // It's twice as fast as on its loop, which is 6.4 km in 47 seconds.
    const speeds = steps.map(({ meters }) => meters * 10).toSorted((a, b) => a - b)
    expect(speeds[speeds.length >> 1]).toBeGreaterThan(255)
    expect(speeds[speeds.length >> 1]).toBeLessThan(285)
    expect(speeds.at(-1)!).toBeLessThan(310)
    expect(seconds).toBeGreaterThan(1)

    // It stays parked next to the bar.
    const parked = await toSpot(page, middle(await boxOf(page, 'ride')), camera)
    expect(metersBetween(parked, bar)).toBeLessThan(40)
    await page.waitForTimeout(300)
    // Its yellow is on the screen, so the bar's dot doesn't cover it. How much of it depends on the computer's drawing.
    const [pixels] = await readPixels(page, [middle(await boxOf(page, 'ride'))], 9, 9)
    expect(pixels.filter(([red, green, blue]) => red > 0xf0 && green > 0xb0 && green < 0xd8 && blue < 0x60).length).toBeGreaterThan(8)
    // Tapping the dot still works.
    await expect(page.getByRole('link', { name: `${bar.name} is here` })).toBeVisible()
    await page.getByRole('link', { name: `${bar.name} is here` }).click({ trial: true })
  })
}

test('without the street list, the round still ends with the score', async ({ page }) => {
  await page.route('**/data/streets.json', (route) => route.abort())
  await openBar(page)
  await aim(page, spotAway(bar, 1000))
  await submit(page)
  await expect(page.getByRole('status')).toContainText('points')
  await expect(page.getByTestId('ride')).toHaveCount(0)
})

test('a refresh shows the finished round without playing it again', async ({ page }) => {
  await openBar(page)
  await aim(page, spotAway(bar, 1000))
  await submit(page)
  await page.reload()
  await mapIsStill(page)
  await expect(page.getByRole('status')).toContainText('points')
  for (const id of ['ring', 'ride', 'taxi', 'boat']) await expect(page.getByTestId(id)).toHaveCount(0)
  await page.waitForTimeout(500)
  const before = await page.screenshot()
  await page.waitForTimeout(1000)
  expect(await changes(page, before, await page.screenshot())).toEqual([])
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('none of it shows', async ({ page }) => {
    await openBar(page)
    await expect(taxi(page)).toHaveCount(0)
    await expect(boat(page)).toHaveCount(0)
    await aim(page, spotAway(bar, 1000))
    await submit(page)
    await expect(page.getByText(/^\d+ points$/)).toBeVisible()
    for (const id of ['ring', 'ride']) await expect(page.getByTestId(id)).toHaveCount(0)
  })
})
