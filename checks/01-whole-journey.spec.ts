import { aim, barCard, barOn, expect, guess, lockIn, mapIsStill, openBar, spotAway, test, TODAY } from './helpers.ts'

// The way a friend plays it, with animations on.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

test('from opening the site to a score that is still there after a refresh', async ({ page }) => {
  const bar = barOn(TODAY)
  await openBar(page)
  await expect(page.getByRole('heading', { name: bar.name })).toBeVisible()

  await guess(page, spotAway(bar, 1700))
  await expect(page.getByText('Freezing')).toBeVisible()
  await expect(page.getByText('2 guesses left.')).toBeVisible()

  await guess(page, spotAway(bar, 600))
  await expect(page.getByText('Warm')).toBeVisible()
  await expect(page.getByText('Hotter than last time. 1 guess left.')).toBeVisible()

  await aim(page, spotAway(bar, 250))
  await expect(lockIn(page)).toHaveText('Lock in guess 3 of 3')
  await lockIn(page).tap()
  const points = (await page.getByText(/^\d+ points$/).textContent())!
  await expect(page.getByText('Your best guess was 250 m away.')).toBeVisible()

  await page.getByRole('link', { name: 'Done' }).tap()
  await expect(barCard(page)).toContainText(points)
  await page.reload()
  await expect(barCard(page)).toContainText(points)

  await barCard(page).tap()
  await mapIsStill(page)
  await expect(page.getByText(points)).toBeVisible()
})
