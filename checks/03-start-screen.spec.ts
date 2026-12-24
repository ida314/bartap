import { barCard, barOn, expect, test, TODAY } from './helpers.ts'

test('shows the date and one card, and loads the game only after a tap', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname))
  const gameFiles = () => loaded.filter((path) => /BarGame|worker|\/data\/|\/map\//.test(path))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'BarTap' })).toBeVisible()
  await expect(page.getByText('Thursday, December 24')).toBeVisible()
  await expect(barCard(page)).toHaveCount(1)
  await expect(barCard(page)).toContainText('Find it on the map in one guess.')
  await page.waitForLoadState('networkidle')
  expect(gameFiles()).toEqual([])
  await expect(page.locator('body')).not.toContainText(barOn(TODAY).name)

  await barCard(page).tap()
  await expect(page.getByRole('heading', { name: barOn(TODAY).name })).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  expect(gameFiles().some((path) => path.endsWith('/data/bars.json'))).toBe(true)
  expect(gameFiles().some((path) => path.includes('BarGame'))).toBe(true)
})
