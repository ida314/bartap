import type { Page } from '@playwright/test'
import { cameraFor } from '../src/map/camera.ts'
import { expect, lockIn, mapBox, openBar, pin, readPixels, tapMap, test, toPixel } from './helpers.ts'

// Turn animations on, because the zoom is one.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

const bobstLibrary = { lat: 40.7295, lon: -73.9972 }
const mercerSt = { lat: 40.728, lon: -73.9958 }
const washingtonSquarePark = { lat: 40.7308, lon: -73.9973 }

async function pinTip(page: Page) {
  const box = (await pin(page).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height }
}

test('a tap zooms in and drops a pin, another tap moves it, and tapping the pin removes it', async ({ page }) => {
  await openBar(page)
  const { width, height } = await mapBox(page)
  await expect(pin(page)).toHaveCount(0)
  await expect(lockIn(page)).toHaveCount(0)

  const first = await tapMap(page, bobstLibrary, cameraFor([], { width, height }))
  const zoomedIn = cameraFor([first], { width, height })
  const spot = await toPixel(page, first, zoomedIn)
  await expect.poll(async () => Math.abs((await pinTip(page)).x - spot.x)).toBeLessThan(2)
  expect(Math.abs((await pinTip(page)).y - spot.y)).toBeLessThan(2)
  await expect(lockIn(page)).toHaveText('Lock in guess 1 of 3')
  // It really zoomed in: the park is where it should be on the closer map.
  const [[color]] = await readPixels(page, [await toPixel(page, washingtonSquarePark, zoomedIn)])
  expect(color).toEqual([0xc9, 0xe3, 0xc1])

  const second = await tapMap(page, mercerSt, zoomedIn)
  const newSpot = await toPixel(page, second, zoomedIn)
  await expect.poll(async () => Math.abs((await pinTip(page)).y - newSpot.y)).toBeLessThan(2)
  expect(Math.abs((await pinTip(page)).x - newSpot.x)).toBeLessThan(2)

  await pin(page).tap()
  await expect(pin(page)).toHaveCount(0)
  await expect(lockIn(page)).toHaveCount(0)
})
