import { cameraFor } from '../src/map/camera.ts'
import { aim, barOn, doubleTap, expect, guess, lockIn, mapBox, mapIsStill, metersBetween, openBar, spotAway, test, toPixel, TODAY } from './helpers.ts'

const bar = barOn(TODAY)
const realSpot = { name: `${bar.name} is here` }

test('after three guesses, the best one is scored and the real spot appears', async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 900))
  const best = await guess(page, spotAway(bar, 400))
  await expect(page.getByRole('img', realSpot)).toHaveCount(0)
  await guess(page, spotAway(bar, 700))

  const meters = metersBetween(best, bar)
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

// Done appears where these buttons just were, so the second tap lands on it.
test("a double tap on the last guess doesn't close the map", async ({ page }) => {
  await openBar(page)
  await aim(page, spotAway(bar, 20))
  await doubleTap(page, lockIn(page))
  await mapIsStill(page)
  await expect(page.getByRole('img', realSpot)).toBeVisible()
})

test("a double tap on See the map doesn't close it again", async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 20))
  await page.getByRole('link', { name: 'Close' }).tap()
  await doubleTap(page, page.getByText('See the map'))
  await mapIsStill(page)
  await expect(page.getByRole('img', realSpot)).toBeVisible()
})
