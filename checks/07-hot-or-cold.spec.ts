import { aim, barOn, expect, metersBetween, openBar, spotAway, submit, test, TODAY, written } from './helpers.ts'

const bar = barOn(TODAY)
const GUESSES = [
  { meters: 1700, word: 'Freezing', color: 'rgb(47, 91, 255)' },
  { meters: 1200, word: 'Cold', color: 'rgb(77, 168, 255)' },
  { meters: 600, word: 'Warm', color: 'rgb(255, 197, 48)' },
  { meters: 300, word: 'Hot', color: 'rgb(255, 122, 46)' },
  { meters: 100, word: 'On fire', color: 'rgb(222, 43, 31)' },
]

for (const { meters, word, color } of GUESSES) {
  test(`${meters} m is ${word}`, async ({ page }) => {
    await openBar(page)
    const spot = await aim(page, spotAway(bar, meters))
    const panel = page.getByRole('status')
    const shape = page.getByTestId('temperature')
    // Nothing gives it away before the guess is locked in.
    await expect(panel).not.toContainText(/freezing|cold|warm|hot|on fire/i)
    await expect(page.locator('body')).not.toContainText(/\d\s*(m|km|meters|ft|feet)\b/)
    const colorBefore = await shape.evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(GUESSES.map((guess) => guess.color)).not.toContain(colorBefore)

    await submit(page)
    await expect(panel).toContainText(`${word}, ${written(metersBetween(spot, bar))} away.`)
    // The shape beside the words and the marker on the map have the same color.
    await expect(shape).toHaveCSS('background-color', color)
    const marker = page.getByRole('img', { name: `Your guess: ${word}` })
    await expect(marker).toBeVisible()
    await expect(marker.getByTestId('fill')).toHaveCSS('background-color', color)
  })
}
