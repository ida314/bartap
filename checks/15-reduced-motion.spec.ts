import type { Page } from '@playwright/test'
import { cameraFor } from '../src/map/camera.ts'
import { aim, barOn, expect, lockIn, mapBox, mapIsStill, openBar, pin, playJourney, spotAway, submit, test, TODAY, toPixel } from './helpers.ts'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

const bar = barOn(TODAY)

const PARTS = {
  pin: '[aria-label="Remove the pin"]',
  guess: '[aria-label^="Your guess"]',
  bar: '[aria-label*=" is here"]',
  line: '[data-testid=line] path',
  score: '[role=status] p',
  shape: '[data-testid=temperature]',
}

/** Writes down how each part looks in every frame from now on. */
async function startWatching(page: Page) {
  await page.evaluate((parts) => {
    const frames: Record<string, string | null>[] = []
    Object.assign(window, { frames })
    const look = (selector: string) => {
      const element = document.querySelector(selector)
      if (!element) return null
      const { x, y, width, height } = element.getBoundingClientRect()
      let opacity = 1
      for (let at: Element | null = element; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity)
      const { backgroundColor, clipPath } = getComputedStyle(element)
      return JSON.stringify([[x, y, width, height].map(Math.round), opacity, backgroundColor, clipPath, element.getAttribute('d')])
    }
    const write = () => {
      frames.push(Object.fromEntries(Object.entries(parts).map(([name, selector]) => [name, look(selector)])))
      requestAnimationFrame(write)
    }
    requestAnimationFrame(write)
  }, PARTS)
}

/** The different looks a part has had since the watching began, in order. */
async function looksOf(page: Page, part: keyof typeof PARTS) {
  const frames = await page.evaluate(() => (window as unknown as { frames: Record<string, string | null>[] }).frames)
  expect(frames.length).toBeGreaterThan(10)
  return frames.map((frame) => frame[part]).filter((look, i, all) => look !== null && look !== all[i - 1])
}

test('the whole journey still passes', async ({ page }) => {
  await playJourney(page)
})

test('the shape on the start screen stays the same', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const before = await page.screenshot()
  await page.waitForTimeout(1000)
  expect(before.equals(await page.screenshot())).toBe(true)
})

test('the map jumps, and the pin and the answer are simply there', async ({ page }) => {
  await openBar(page)
  for (const id of ['taxi', 'boat']) await expect(page.getByTestId(id)).toHaveCount(0)

  const { x, y, width, height } = await mapBox(page)
  await startWatching(page)
  // Away from the middle, so a zoom that takes time would carry the pin along.
  await page.touchscreen.tap(x + width * 0.3, y + height * 0.35)
  await expect(pin(page)).toBeVisible()
  await page.waitForTimeout(1200)
  expect(await looksOf(page, 'pin')).toHaveLength(1)

  await mapIsStill(page)
  await startWatching(page)
  await lockIn(page).tap()
  await expect(pin(page)).toBeHidden()
  await page.waitForTimeout(2000)
  for (const part of ['guess', 'bar', 'line'] as const) expect(await looksOf(page, part), part).toHaveLength(1)
  // These two were there before, so they change once.
  for (const part of ['score', 'shape'] as const) expect(await looksOf(page, part), part).toHaveLength(2)
  await expect(page.getByText(/^\d+ points$/)).toBeVisible()
  for (const id of ['ring', 'ride']) await expect(page.getByTestId(id)).toHaveCount(0)
})

test('the map stops as soon as the finger lifts', async ({ page }) => {
  await openBar(page)
  await aim(page, bar)
  const start = (await pin(page).boundingBox())!
  const { x, y, width, height } = await mapBox(page)
  const [fromX, fromY] = [x + width / 2, y + height * 0.75]
  const finger = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', moved = 0) =>
    finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: fromX, y: fromY - moved }] })
  await touch('touchStart')
  // A quick flick, because the map wouldn't glide on after a slow drag anyway.
  for (let moved = 50; moved <= 250; moved += 50) await touch('touchMove', moved)
  await touch('touchEnd')
  await page.waitForTimeout(1000)
  // The pin went along with the finger, and no further.
  const moved = start.y - (await pin(page).boundingBox())!.y
  expect(moved).toBeGreaterThan(200)
  expect(moved).toBeLessThan(255)
})

test.describe('turned on during a visit', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } })

  test('the shape on the start screen stops', async ({ page }) => {
    await page.goto('/')
    const animations = () => page.getByTestId('start-shape').evaluate((element) => element.getAnimations().length)
    expect(await animations()).toBe(1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(animations).toBe(0)
  })

  test('the taxi and the boat disappear, and the round goes on', async ({ page }) => {
    await openBar(page)
    for (const id of ['taxi', 'boat']) await expect(page.getByTestId(id)).toHaveCount(1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of ['taxi', 'boat']) await expect(page.getByTestId(id)).toHaveCount(0)

    const spot = await aim(page, spotAway(bar, 1000))
    await submit(page)
    await expect(page.getByText(/^\d+ points$/)).toBeVisible()
    for (const id of ['ring', 'ride']) await expect(page.getByTestId(id)).toHaveCount(0)
    // The map has jumped to the answer.
    const guess = (await page.getByRole('img', { name: 'Your guess' }).boundingBox())!
    const wanted = await toPixel(page, spot, cameraFor([spot, bar], await mapBox(page)))
    expect(Math.hypot(guess.x + guess.width / 2 - wanted.x, guess.y + guess.height / 2 - wanted.y)).toBeLessThan(3)
  })
})
