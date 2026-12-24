import { aim, barCard, barOn, expect, lockIn, mapIsStill, metersBetween, openBar, spotAway, test, TODAY, written } from './helpers.ts'

// The way a friend plays it, with animations on.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

test('from opening the site to a score that is still there after a refresh', async ({ page }) => {
  const bar = barOn(TODAY)
  await openBar(page)
  await expect(page.getByRole('heading', { name: bar.name })).toBeVisible()

  const spot = await aim(page, spotAway(bar, 250))
  await lockIn(page).tap()
  const points = (await page.getByText(/^\d+ points$/).textContent())!
  await expect(page.getByText(`Hot, ${written(metersBetween(spot, bar))} away.`)).toBeVisible()

  await page.getByRole('link', { name: 'Done' }).tap()
  await expect(barCard(page)).toContainText(points)
  await page.reload()
  await expect(barCard(page)).toContainText(points)

  await barCard(page).tap()
  await mapIsStill(page)
  await expect(page.getByText(points)).toBeVisible()
})
