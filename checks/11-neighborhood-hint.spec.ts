import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { BarList, Neighborhood } from '../src/game/day.ts'
import type { Spot } from '../src/game/score.ts'
import { cameraFor } from '../src/map/camera.ts'
import {
  aim,
  barCard,
  barOn,
  dateOf,
  daysLater,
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
  readPixels,
  spotAway,
  test,
  toPixel,
  TODAY,
} from './helpers.ts'

// A bar and the middle of a block in each of the city's areas. Which area they are in is from memory of the city, not
// from the data.
const AREAS = [
  // W 20th to W 21st St, 8th to 9th Ave
  { bar: 'Peter McManus Cafe', where: 'in Chelsea or Hudson Yards', block: { lat: 40.74433, lon: -74.00108 } },
  // W 20th to W 21st St, 5th to 6th Ave
  { bar: 'Old Town Bar', where: 'in Midtown South, Flatiron or Union Square', block: { lat: 40.74057, lon: -73.99241 } },
  // E 28th to E 29th St, 1st to 2nd Ave
  { bar: "Paddy Reilly's", where: 'in Murray Hill or Kips Bay', block: { lat: 40.74093, lon: -73.97715 } },
  // E 21st to E 22nd St, 2nd to 3rd Ave
  { bar: 'Dear Irving', where: 'in Gramercy', block: { lat: 40.73747, lon: -73.98268 } },
  // Perry to Charles St, W 4th to Bleecker St
  { bar: 'White Horse Tavern', where: 'in the West Village', block: { lat: 40.7351, lon: -74.00405 } },
  // W 11th to W 12th St, 5th to 6th Ave
  { bar: 'The Bitter End', where: 'in Greenwich Village', block: { lat: 40.73504, lon: -73.99643 } },
  // E 12th to E 13th St, 1st Ave to Ave A
  { bar: "McSorley's Old Ale House", where: 'in the East Village', block: { lat: 40.72987, lon: -73.9822 } },
  // Prince to Spring St, Greene to Mercer St
  { bar: 'Ear Inn', where: 'in SoHo, Little Italy or Hudson Square', block: { lat: 40.72419, lon: -73.9995 } },
  // Rivington to Stanton St, Clinton to Attorney St
  { bar: 'Pianos', where: 'on the Lower East Side', block: { lat: 40.71954, lon: -73.98435 } },
  // Bayard to Canal St, Mott to Mulberry St
  { bar: 'Whiskey Tavern', where: 'in Chinatown or Two Bridges', block: { lat: 40.71636, lon: -73.99855 } },
  // White to Franklin St, Church St to Broadway
  { bar: 'Brandy Library', where: 'in Tribeca or the Civic Center', block: { lat: 40.71815, lon: -74.00417 } },
]
const TOMPKINS_SQUARE_PARK = { lat: 40.7265, lon: -73.9817 }
// In Tribeca, where City Vineyard is.
const PIER_26 = { lat: 40.72136, lon: -74.01269 }
const BLOCK = [0xe9, 0xed, 0xf2]
const SHADED = [0xdc, 0xd2, 0xf3]
const PARK = [0xc9, 0xe3, 0xc1]

const link = (page: Page) => page.getByRole('button', { name: 'Show the neighborhood for 30% less' })
const answer = (page: Page, where: string) => page.getByText(`It's ${where}. Score cut by 30%.`, { exact: true })

/**
 * Checks the color of a block in every area, on a map that shows the whole play area. A pier is shaded with its area,
 * and parks never are.
 */
async function expectShadedOnly(page: Page, shaded?: string) {
  const { width, height } = await mapBox(page)
  const colorIn = (where: string) => (where === shaded ? SHADED : BLOCK)
  const expected = [
    ...AREAS.map(({ where, block }) => ({ name: where, spot: block, color: colorIn(where) })),
    { name: 'pier', spot: PIER_26, color: colorIn('in Tribeca or the Civic Center') },
    { name: 'park', spot: TOMPKINS_SQUARE_PARK, color: PARK },
  ]
  const colors = await readPixels(page, await Promise.all(expected.map(({ spot }) => toPixel(page, spot, cameraFor([], { width, height })))))
  expect(Object.fromEntries(expected.map(({ name }, i) => [name, colors[i][0]]))).toEqual(
    Object.fromEntries(expected.map(({ name, color }) => [name, color])),
  )
}

for (const { bar, where } of AREAS) {
  test(`${bar} is ${where}`, async ({ page }) => {
    await page.clock.setFixedTime(noonInNewYork(dateOf(bar)))
    await openBar(page)
    await expect(page.getByRole('heading', { name: bar })).toBeVisible()
    await expectShadedOnly(page)

    await link(page).tap()
    await expect(answer(page, where)).toBeVisible()
    await mapIsStill(page)
    await expectShadedOnly(page, where)
  })
}

test('every bar is in one area, and it is the one on its record', () => {
  const read = (file: string) => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), 'utf8'))
  const { bars }: BarList = read('bars.json')
  const neighborhoods: Neighborhood[] = read('neighborhoods.json')
  expect(neighborhoods).toHaveLength(AREAS.length)

  // A spot is inside an outline if an odd number of its edges lie west of it.
  const isInside = ({ lat, lon }: Spot, { outline }: Neighborhood) => {
    const edges = outline.flat().flatMap((ring) => ring.slice(1).map((end, i) => [ring[i], end]))
    const isWest = ([[x1, y1], [x2, y2]]: number[][]) => y1 > lat !== y2 > lat && lon > x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)
    return edges.filter(isWest).length % 2 === 1
  }
  const areasAround = (spot: Spot) => neighborhoods.filter((area) => isInside(spot, area)).map(({ name }) => name)
  expect(bars.filter((bar) => String(areasAround(bar)) !== bar.neighborhood)).toEqual([])
})

const bar = barOn(TODAY)
const { where } = AREAS.find((area) => area.bar === bar.name)!

test('it can be used once, any time before the last guess, and never while a pin is down', async ({ page }) => {
  await openBar(page)
  await expect(link(page)).toBeVisible()
  await guess(page, spotAway(bar, 1200))
  const best = await guess(page, spotAway(bar, 500))

  await aim(page, spotAway(bar, 1700))
  await expect(link(page)).toHaveCount(0)
  await pin(page).tap()
  await expect(lockIn(page)).toHaveCount(0)

  // The map is still zoomed in, far from the neighborhood. The hint zooms it out.
  await link(page).tap()
  await expect(answer(page, where)).toBeVisible()
  await expect(link(page)).toHaveCount(0)
  await mapIsStill(page)
  await expectShadedOnly(page, where)

  // A refresh doesn't undo it.
  await page.reload()
  await mapIsStill(page)
  await expect(answer(page, where)).toBeVisible()
  await expect(link(page)).toHaveCount(0)
  await expectShadedOnly(page, where)

  // It gives way to the button too.
  await aim(page, spotAway(bar, 900))
  await expect(answer(page, where)).toHaveCount(0)
  await lockIn(page).tap()
  const points = Math.round(1000 * Math.exp(-metersBetween(best, bar) / 500))
  await expect(page.getByRole('status')).toContainText(`${Math.round((points * 7) / 10)} points`)

  await page.clock.setFixedTime(noonInNewYork(daysLater(TODAY, 1)))
  await page.reload()
  await mapIsStill(page)
  await expect(link(page)).toBeVisible()
  await expectShadedOnly(page)
})

test('a bullseye scores 700 points with the hint', async ({ page }) => {
  await openBar(page)
  await link(page).tap()
  await guess(page, spotAway(bar, 20))
  await expect(page.getByRole('status')).toContainText('700 points')
  await page.getByRole('link', { name: 'Done' }).tap()
  await expect(barCard(page)).toContainText('700 points')
})

test('it is gone once the round is over', async ({ page }) => {
  await openBar(page)
  await expect(link(page)).toBeVisible()
  await guess(page, spotAway(bar, 20))
  await expect(page.getByRole('status')).toContainText('1000 points')
  await expect(link(page)).toHaveCount(0)
})

// The link appears where these buttons just were, so the second tap lands on it.
test("a double tap on Lock in guess doesn't use it", async ({ page }) => {
  await openBar(page)
  await aim(page, spotAway(bar, 1200))
  await doubleTap(page, lockIn(page))
  await mapIsStill(page)
  await expect(link(page)).toBeVisible()
})

test("a double tap on Play doesn't use it", async ({ page }) => {
  // Once the game has been open, it opens fast enough for the second tap to land on the link.
  await openBar(page)
  await page.getByRole('link', { name: 'Close' }).tap()
  await doubleTap(page, page.getByText('Play', { exact: true }))
  await mapIsStill(page)
  await expect(link(page)).toBeVisible()
})
