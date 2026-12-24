import { aim, barOn, expect, mapBox, mapIsStill, openBar, spotAway, submit, test, TODAY } from './helpers.ts'

const bar = barOn(TODAY)

// The narrowest phone in the spec's plan for screen sizes, and the usual one.
for (const width of [360, 390]) {
  test.describe(`${width} px wide`, () => {
    test.use({ viewport: { width, height: 844 } })

    test("a small line under the bar's name says how to play until the guess is locked in", async ({ page }) => {
      await openBar(page)
      const howTo = page.getByText('Place a pin on the map where you think it is.')
      await expect(howTo).toBeVisible()
      const name = (await page.getByRole('heading', { name: bar.name }).boundingBox())!
      const box = (await howTo.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(name.y + name.height)
      // One line of small type.
      expect(box.height).toBeLessThanOrEqual(20)

      const map = await mapBox(page)
      await aim(page, spotAway(bar, 500))
      await expect(howTo).toBeVisible()
      await submit(page)
      await expect(howTo).toBeHidden()
      // The map would jump if it changed size.
      expect(await mapBox(page)).toEqual(map)

      await page.reload()
      await mapIsStill(page)
      await expect(howTo).toBeHidden()
      expect(await mapBox(page)).toEqual(map)
    })

    test("the map's place doesn't change when the game has loaded", async ({ page }) => {
      let load = () => {}
      const loading = new Promise<void>((resolve) => (load = resolve))
      await page.route('**/data/bars.json', async (route) => {
        await loading
        await route.continue()
      })
      await page.goto('/#bar')
      const placeholder = await page.locator('main[aria-busy=true] > .bg-water').boundingBox()
      load()
      await expect(page.locator('canvas')).toBeVisible()
      expect(await mapBox(page)).toEqual(placeholder)
    })
  })
}
