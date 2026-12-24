import { barCard, barOn, daysLater, expect, guess, mapIsStill, noonInNewYork, openBar, spotAway, test, TODAY } from './helpers.ts'

const bar = barOn(TODAY)

test('a refresh keeps the guess and its score, and the next day starts fresh', async ({ page }) => {
  await openBar(page)
  await guess(page, spotAway(bar, 900))
  const result = (await page.getByRole('status').textContent())!
  const points = result.match(/^\d+ points/)![0]

  await page.reload()
  await mapIsStill(page)
  await expect(page.getByRole('status')).toHaveText(result)
  await expect(page.getByRole('img', { name: 'Your guess: Cold' })).toBeVisible()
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
  await expect(page.getByRole('img', { name: /^Your guess/ })).toHaveCount(0)
})
