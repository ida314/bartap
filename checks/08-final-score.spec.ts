import { cameraFor } from '../src/map/camera.ts'
import {
  aim,
  barOn,
  dateOf,
  doubleTap,
  expect,
  guess,
  lockIn,
  mapBox,
  mapIsStill,
  metersBetween,
  noonInNewYork,
  openBar,
  pin,
  spotAway,
  submit,
  test,
  toPixel,
  TODAY,
  written,
} from './helpers.ts'

const bar = barOn(TODAY)
const realSpot = { name: `${bar.name} is here` }

test('locking in the guess ends the round, scores it and shows the real spot', async ({ page }) => {
  await openBar(page)
  const spot = await aim(page, spotAway(bar, 500))
  await expect(page.getByRole('link', realSpot)).toHaveCount(0)
  await submit(page)

  const meters = metersBetween(spot, bar)
  await expect(page.getByRole('status')).toHaveText(`${Math.round(1000 * Math.exp(-meters / 500))} pointsWarm, ${written(meters)} away.`)
  await expect(page.getByRole('link', { name: 'Done' })).toBeVisible()

  const { x, y, width, height } = await mapBox(page)
  const expected = await toPixel(page, bar, cameraFor([spot, bar], { width, height }))
  const box = (await page.getByRole('link', realSpot).boundingBox())!
  expect(Math.abs(box.x + box.width / 2 - expected.x)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - expected.y)).toBeLessThan(2)

  // There's no second guess.
  await page.touchscreen.tap(x + width / 2, y + height / 2)
  await page.waitForTimeout(300)
  await expect(pin(page)).toHaveCount(0)
  await expect(lockIn(page)).toHaveCount(0)
})

test('a bullseye scores 1000 points', async ({ page }) => {
  await openBar(page)
  const spot = await guess(page, spotAway(bar, 20))
  await expect(page.getByRole('status')).toHaveText(`1000 pointsOn fire, ${written(metersBetween(spot, bar))} away.`)
})

// Done appears where these buttons just were, so the second tap lands on it.
test("a double tap on Lock in guess doesn't close the map", async ({ page }) => {
  await openBar(page)
  await aim(page, spotAway(bar, 20))
  await doubleTap(page, lockIn(page))
  await mapIsStill(page)
  await expect(page.getByRole('link', realSpot)).toBeVisible()
})

test("a double tap on See the map doesn't close it again", async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 20))
  await page.getByRole('link', { name: 'Close' }).tap()
  await doubleTap(page, page.getByText('See the map'))
  await mapIsStill(page)
  await expect(page.getByRole('link', realSpot)).toBeVisible()
})

test('tapping the real spot searches for the bar in Google Maps', async ({ page, context }) => {
  // Stands in for Google, because checks never use the network.
  await context.route('https://www.google.com/**', (route) => route.fulfill({ body: 'Google Maps' }))
  const date = dateOf("McSorley's Old Ale House")
  await page.clock.setFixedTime(noonInNewYork(date))
  await openBar(page)
  // Nothing on the page may lead to the answer before the round is over.
  await expect(page.locator('a[href*="google"]')).toHaveCount(0)
  await guess(page, spotAway(barOn(date), 20))

  const link = page.getByRole('link', { name: "McSorley's Old Ale House is here. Open in Google Maps" })
  const { width, height } = (await link.boundingBox())!
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
  const opened = context.waitForEvent('page')
  await link.tap()
  const url = new URL((await opened).url())
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/')
  expect(url.searchParams.get('api')).toBe('1')
  // It's at 15 East 7th Street, as its own sign says.
  expect(url.searchParams.get('query')).toMatch(/^McSorley's Old Ale House, 15 E(ast)? 7th St(reet)?, New York, NY$/i)
  // The game is still there to come back to.
  await expect(page.getByRole('status')).toContainText('1000 points')
})
