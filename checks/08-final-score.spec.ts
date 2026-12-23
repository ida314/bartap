import type { Spot } from '../src/game/score.ts'
import { cameraFor } from '../src/map/camera.ts'
import { barOn, expect, guess, lockIn, mapBox, openBar, spotAway, test, toPixel, TODAY } from './helpers.ts'

const bar = barOn(TODAY)
const metersFromBar = (spot: Spot) => Math.sqrt(((spot.lon - bar.lon) * 84357) ** 2 + ((spot.lat - bar.lat) * 111132) ** 2)
const realSpot = { name: `${bar.name} is here` }

test('after three guesses, the best one is scored and the real spot appears', async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 900))
  const best = await guess(page, spotAway(bar, 400))
  await expect(page.getByRole('img', realSpot)).toHaveCount(0)
  await guess(page, spotAway(bar, 700))

  const meters = metersFromBar(best)
  await expect(page.getByRole('status')).toHaveText(
    `${Math.round(1000 * Math.exp(-meters / 500))} pointsYour best guess was ${Math.round(meters / 10) * 10} m away.`,
  )
  await expect(lockIn(page)).toHaveCount(0)

  const { width, height } = await mapBox(page)
  const expected = await toPixel(page, bar, cameraFor([best, bar], { width, height }))
  const box = (await page.getByRole('img', realSpot).boundingBox())!
  expect(Math.abs(box.x + box.width / 2 - expected.x)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - expected.y)).toBeLessThan(2)
})

test('a bullseye ends the round right away with 1000 points', async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 20))
  await expect(page.getByRole('status')).toContainText('1000 points')
  await expect(page.getByRole('img', realSpot)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Done' })).toBeVisible()
})
