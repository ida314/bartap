import type { Page } from '@playwright/test'
import { cameraFor } from '../src/map/camera.ts'
import { aim, barOn, expect, lockIn, mapBox, mapIsStill, openBar, pin, readPixels, spotAway, submit, test, toPixel, toSpot, TODAY } from './helpers.ts'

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

test('they are gone while a pin is down or the map is close', async ({ page }) => {
  await openBar(page)
  const parked = await parkTaxi(page, 0.6)
  await aim(page, spotAway(bar, 1000))
  await expect(taxi(page)).toHaveCount(0)
  await expect(boat(page)).toHaveCount(0)
  await pin(page).tap()
  await expect(pin(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(taxi(page)).toHaveCount(0)

  // The hint zooms out to the full view.
  await page.getByRole('button', { name: 'Show the neighborhood' }).tap()
  await expect(taxi(page)).toHaveCount(1)
  await expect(boat(page)).toHaveCount(1)
  // The taxi goes on from where it was.
  await mapIsStill(page)
  const { width, height } = await mapBox(page)
  const [now, before] = [middle(await boxOf(page, 'taxi')), await toPixel(page, parked, cameraFor([], { width, height }))]
  expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(40)
})

// Today's bar is near Union Square.
const DRIVES = [
  { name: '2nd Ave', moment: 0.3, target: { lat: 40.7275, lon: -73.979 }, isInView: true },
  { name: 'outside the view', moment: 0.65, target: spotAway(bar, 300), isInView: false },
]
for (const { name, moment, target, isInView } of DRIVES) {
  test(`the guess plays one ring, the taxi drives to the bar from ${name}, and then the score appears`, async ({ page }) => {
    await openBar(page)
    const taxiSpot = await parkTaxi(page, moment)
    const spot = await aim(page, target)
    // Write down what the player sees in every frame.
    await page.evaluate(() => {
      const seen: object[] = []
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
        seen.push({ score, ring, ride, guess, bar, idle: document.querySelectorAll('[data-testid=taxi], [data-testid=boat]').length })
        requestAnimationFrame(write)
      }
      write()
    })
    await lockIn(page).tap()
    await page.waitForTimeout(4500)

    type Seen = (Point & { size: number; opacity: number }) | null
    const seen = await page.evaluate(() => (window as unknown as { seen: { score: number; ring: Seen; ride: Seen; guess: Seen; bar: Seen; idle: number }[] }).seen)
    expect(seen.filter(({ idle }) => idle > 0)).toEqual([])

    // One ring: it shows up once and only grows.
    const ringFrames = seen.flatMap(({ ring }, frame) => (ring && ring.opacity > 0.02 ? [frame] : []))
    expect(ringFrames.length).toBeGreaterThan(3)
    expect(ringFrames.at(-1)! - ringFrames[0]).toBe(ringFrames.length - 1)
    const sizes = ringFrames.map((frame) => Math.round(seen[frame].ring!.size))
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b))
    expect(sizes.at(-1)!).toBeGreaterThan(sizes[0] * 1.5)

    // One drive, on the straight line from where the taxi was to the bar.
    const driving = seen.flatMap((frame, i) => (frame.ride && frame.ride.opacity > 0.02 ? [{ ...frame, i, ride: frame.ride }] : []))
    const box = await mapBox(page)
    const camera = cameraFor([spot, bar], box)
    const [from, to] = [await toPixel(page, taxiSpot, camera), await toPixel(page, bar, camera)]
    expect(near(from, box, 0)).toBe(isInView)
    const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
    // The map has come to rest once the guess is where it ends up.
    const guessed = seen.at(-1)!.guess!
    const moving = driving.filter(({ guess }) => guess && gap(guess, guessed) < 0.5)
    expect(moving.length).toBeGreaterThan(5)
    for (const { ride } of moving) expect(gap(from, ride) + gap(ride, to) - gap(from, to)).toBeLessThan(3)
    // From outside the view, it comes in at the edge.
    const first = moving[0].ride
    if (isInView) expect(gap(first, from)).toBeLessThan(gap(from, to) / 4)
    else expect(near(first, box, 20) && !near(first, box, -40)).toBe(true)
    expect(gap(driving.at(-1)!.ride, to)).toBeLessThan(gap(first, to) / 8)

    // The score waits for the taxi.
    const firstScore = seen.findIndex(({ score }) => score > 0.02)
    expect(firstScore).toBeGreaterThanOrEqual(driving.at(-1)!.i - 1)
    expect(seen.at(-1)!.score).toBe(1)
  })
}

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
