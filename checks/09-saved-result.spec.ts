import { barCard, barOn, daysLater, expect, guess, lockIn, aim, mapIsStill, noonInNewYork, openBar, spotAway, test, TODAY } from './helpers.ts'

const bar = barOn(TODAY)

test('a refresh keeps used guesses and the finished score, and the next day starts fresh', async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 900))

  // During the round.
  await page.reload()
  await mapIsStill(page)
  await expect(page.getByRole('status')).toHaveText('Cold2 guesses left.')
  await expect(page.getByRole('img', { name: 'Guess 1: Cold' })).toBeVisible()
  await aim(page, spotAway(bar, 500))
  await expect(lockIn(page)).toHaveText('Lock in guess 2 of 3')
  await lockIn(page).tap()
  await mapIsStill(page)
  await guess(page, spotAway(bar, 700))

  // Afterwards.
  const result = (await page.getByRole('status').textContent())!
  const points = result.match(/^\d+ points/)![0]
  await page.reload()
  await mapIsStill(page)
  await expect(page.getByRole('status')).toHaveText(result)
  await page.goto('/')
  await expect(barCard(page)).toContainText(points)

  // The next day.
  await page.clock.setFixedTime(noonInNewYork(daysLater(TODAY, 1)))
  await page.reload()
  await expect(page.getByText('Friday, December 25')).toBeVisible()
  await expect(barCard(page)).not.toContainText('points')
  await barCard(page).tap()
  await mapIsStill(page)
  await expect(page.getByRole('heading', { name: barOn(daysLater(TODAY, 1)).name })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Where is it?')
  await expect(page.getByRole('img', { name: /^Guess/ })).toHaveCount(0)
})
