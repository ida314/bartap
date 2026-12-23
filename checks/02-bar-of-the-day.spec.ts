import type { Browser } from '@playwright/test'
import { barOn, daysLater, expect, noonInNewYork, test, TODAY } from './helpers.ts'

async function barOnPhone(browser: Browser, timezoneId: string, time: string) {
  const phone = await browser.newContext({ timezoneId })
  const page = await phone.newPage()
  await page.clock.setFixedTime(new Date(time))
  await page.goto('/#bar')
  const name = await page.getByRole('heading').textContent()
  await phone.close()
  return name
}

test('phones in different time zones show the same bar on the same date', async ({ browser }) => {
  // Noon on December 25 in each city.
  const names = [
    await barOnPhone(browser, 'Pacific/Auckland', '2026-12-24T23:00:00Z'),
    await barOnPhone(browser, 'Asia/Tokyo', '2026-12-25T03:00:00Z'),
    await barOnPhone(browser, 'America/New_York', '2026-12-25T17:00:00Z'),
    await barOnPhone(browser, 'America/Los_Angeles', '2026-12-25T20:00:00Z'),
  ]
  expect(names).toEqual(Array(4).fill(barOn('2026-12-25').name))

  // While it's noon on December 25 in Auckland, it's still the 24th in Los Angeles.
  expect(await barOnPhone(browser, 'America/Los_Angeles', '2026-12-24T23:00:00Z')).toBe(barOn('2026-12-24').name)
})

test('14 days in a row give 14 different bars', async ({ page }) => {
  // The map isn't needed to read a name, and leaving it out is much faster.
  await page.route('**/map/**', (route) => route.abort())
  const names = new Set<string | null>()
  for (let day = 0; day < 14; day++) {
    await page.clock.setFixedTime(noonInNewYork(daysLater(TODAY, day)))
    await page.goto('about:blank')
    await page.goto('/#bar')
    names.add(await page.getByRole('heading').textContent())
  }
  expect(names.size).toBe(14)
})
