import { barOn, expect, guess, openBar, spotAway, test, TODAY } from './helpers.ts'

const bar = barOn(TODAY)
const ROUNDS = [
  [
    { meters: 1700, word: 'Freezing', color: 'rgb(47, 91, 255)', line: '2 guesses left.' },
    { meters: 1200, word: 'Cold', color: 'rgb(77, 168, 255)', line: 'Hotter than last time. 1 guess left.' },
  ],
  [
    { meters: 300, word: 'Hot', color: 'rgb(255, 122, 46)', line: '2 guesses left.' },
    { meters: 600, word: 'Warm', color: 'rgb(255, 197, 48)', line: 'Colder than last time. 1 guess left.' },
  ],
  [
    { meters: 100, word: 'On fire', color: 'rgb(222, 43, 31)', line: '2 guesses left.' },
    { meters: 100, word: 'On fire', color: 'rgb(222, 43, 31)', line: 'About the same as last time. 1 guess left.' },
  ],
]

for (const round of ROUNDS) {
  test(round.map(({ meters, word }) => `${meters} m is ${word}`).join(', then '), async ({ page }) => {
    await openBar(page)
    for (const [i, { meters, word, color, line }] of round.entries()) {
      await guess(page, spotAway(bar, meters))
      const panel = page.getByRole('status')
      await expect(panel).toHaveText(`${word}${line}`)
      // The shape beside the words and the marker on the map have the same color.
      await expect(page.getByTestId('temperature')).toHaveCSS('background-color', color)
      const marker = page.getByRole('img', { name: `Guess ${i + 1}: ${word}` })
      await expect(marker).toBeVisible()
      await expect(marker.getByTestId('fill')).toHaveCSS('background-color', color)
      await expect(page.locator('body')).not.toContainText(/\d\s*(m|km|meters)\b/)
    }
  })
}
