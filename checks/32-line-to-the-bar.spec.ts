import type { Locator, Page } from '@playwright/test'
import { aim, barOn, expect, mapBox, mapIsStill, openBar, readPixels, spotAway, submit, test, TODAY } from './helpers.ts'

const bar = barOn(TODAY)
const COLD = [0x4d, 0xa8, 0xff]

const line = (page: Page) => page.getByTestId('line')
const guessMarker = (page: Page) => page.getByRole('img', { name: 'Your guess: Cold' })
const realSpot = (page: Page) => page.getByRole('link', { name: `${bar.name} is here` })

async function middleOf(marker: Locator) {
  const { x, y, width, height } = (await marker.boundingBox())!
  return { x: x + width / 2, y: y + height / 2 }
}

/** For every pixel on the way from the guess to the bar, whether it's dark. `aside` moves the path sideways. */
async function darkAlong(page: Page, aside = 0): Promise<boolean[]> {
  const [from, to] = [await middleOf(guessMarker(page)), await middleOf(realSpot(page))]
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  const path = Array.from({ length: Math.round(length) }, (_, i) => ({ x: from.x + dx * i - dy * aside, y: from.y + dy * i + dx * aside }))
  return (await readPixels(page, path)).map(([color]) => Math.max(...color) < 0x40)
}

async function expectLine(page: Page) {
  await expect(line(page)).toHaveCount(1)
  // From one marker to the other, every 12 pixels hold a dot and a gap.
  const dark = (await darkAlong(page)).slice(24, -16)
  expect(dark.length).toBeGreaterThan(60)
  for (let i = 0; i + 12 <= dark.length; i += 12) expect(new Set(dark.slice(i, i + 12)).size, `from pixel ${i}`).toBe(2)
  // Nothing dark lies beside that path, so the line is straight.
  expect(await darkAlong(page, 12)).not.toContain(true)
  expect(await darkAlong(page, -12)).not.toContain(true)
  // It starts under the marker, not on top of it.
  expect(await readPixels(page, [await middleOf(guessMarker(page))])).toEqual([[COLD]])
}

test('a dotted line runs from the guess to the real spot, and only once the guess is locked in', async ({ page }) => {
  await openBar(page)
  await expect(line(page)).toHaveCount(0)
  await aim(page, spotAway(bar, 1000))
  await expect(line(page)).toHaveCount(0)
  await submit(page)
  await expectLine(page)

  // It stays with the markers when the map moves.
  const before = await middleOf(guessMarker(page))
  const { x, y, width, height } = await mapBox(page)
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.wheel(0, 100)
  await expect.poll(() => middleOf(guessMarker(page))).not.toEqual(before)
  await mapIsStill(page)
  await expectLine(page)

  await page.reload()
  await mapIsStill(page)
  await expectLine(page)
})
