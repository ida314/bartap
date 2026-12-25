import { cameraFor } from '../src/map/camera.ts'
import { expect, mapBox, openBar, readPixels, test, toPixel } from './helpers.ts'

// Positions from memory of the city, not from the map files.
const GREEN = {
  'Washington Square Park': { lat: 40.7308, lon: -73.9973 },
  'Tompkins Square Park': { lat: 40.7265, lon: -73.9817 },
  'Union Square Park': { lat: 40.7361, lon: -73.9903 },
  'Madison Square Park': { lat: 40.7421, lon: -73.988 },
}
const BLUE = {
  'the Hudson off Christopher St': { lat: 40.7318, lon: -74.0145 },
  'the Hudson off Canal St': { lat: 40.7255, lon: -74.0178 },
  'the East River off Houston St': { lat: 40.7175, lon: -73.9722 },
  'the East River off 23rd St': { lat: 40.7355, lon: -73.9715 },
}
const NAMES = {
  Chelsea: { lat: 40.7472, lon: -73.9992 },
  Gramercy: { lat: 40.7381, lon: -73.9877 },
  'West Village': { lat: 40.7352, lon: -74.0069 },
  'East Village': { lat: 40.7245, lon: -73.9831 },
  SoHo: { lat: 40.7233, lon: -74.0026 },
  'Lower East Side': { lat: 40.7185, lon: -73.9842 },
  Chinatown: { lat: 40.7138, lon: -73.9958 },
  Tribeca: { lat: 40.7184, lon: -74.0082 },
}

test('parks are green, rivers are blue, names show and every file loads', async ({ page }) => {
  const problems: string[] = []
  page.on('response', (response) => !response.ok() && problems.push(`${response.status()} ${response.url()}`))
  page.on('requestfailed', (request) => problems.push(`failed ${request.url()}`))
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  await openBar(page)
  const { width, height } = await mapBox(page)
  const camera = cameraFor([], { width, height })
  const pixels = (places: object) => Promise.all(Object.values(places).map((spot) => toPixel(page, spot, camera)))

  const parks = await readPixels(page, await pixels(GREEN))
  expect(Object.fromEntries(Object.keys(GREEN).map((name, i) => [name, parks[i][0]]))).toEqual(
    Object.fromEntries(Object.keys(GREEN).map((name) => [name, [0xc9, 0xe3, 0xc1]])),
  )
  const rivers = await readPixels(page, await pixels(BLUE))
  expect(Object.fromEntries(Object.keys(BLUE).map((name, i) => [name, rivers[i][0]]))).toEqual(
    Object.fromEntries(Object.keys(BLUE).map((name) => [name, [0xd6, 0xe5, 0xf0]])),
  )

  // The map is pale, so anything dark is lettering.
  const names = await readPixels(page, await pixels(NAMES), 50, 16)
  const withoutName = Object.keys(NAMES).filter((_, i) => names[i].filter(([red]) => red < 0x90).length < 20)
  expect(withoutName).toEqual([])
  expect(problems).toEqual([])
})
