import { playJourney, test } from './helpers.ts'

// With animations on, as most friends play it.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

test('from opening the site to a score that is still there after a refresh', async ({ page }) => {
  await playJourney(page)
})
