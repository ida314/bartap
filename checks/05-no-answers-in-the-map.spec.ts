import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { barNames } from './helpers.ts'

const folder = new URL('../public/map/v1/', import.meta.url)
const tiles = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => /^\d+\/\d+\/\d+\.pbf$/.test(file))

test('the map files hold only land, water, parks and streets, and nothing but a street is named like a bar', () => {
  expect(tiles.length).toBeGreaterThan(0)
  const layers = new Set<string>()
  const streets = new Set<string>()
  const otherNames = new Set<string>()
  for (const tile of tiles) {
    for (const layer of fields(readFileSync(new URL(tile, folder)))) {
      const parts = fields(layer.bytes)
      const layerName = text(parts.find(({ number }) => number === 1)!.bytes)
      layers.add(layerName)
      const names = layerName === 'roads' ? streets : otherNames
      for (const { number, bytes } of parts) {
        // A layer keeps its texts in field 4, one per entry.
        if (number === 4) for (const value of fields(bytes)) if (value.number === 1) names.add(plain(text(value.bytes)))
      }
    }
  }
  expect([...layers].sort()).toEqual(['earth', 'landuse', 'roads', 'water'])
  // Proof that this reads the texts: a street and a river that must be there.
  expect(streets).toContain('west 4th street')
  expect(otherNames).toContain('hudson river')
  // A bar can share its name with a street, like Chambers on Chambers St. Any other match is a bar that slipped in.
  expect(barNames.filter((name) => otherNames.has(plain(name)))).toEqual([])
})

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const plain = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Splits a protobuf message into its fields. Number values come back without bytes. */
function fields(message: Uint8Array) {
  const found: { number: number; bytes: Uint8Array }[] = []
  let at = 0
  const readNumber = () => {
    let value = 0
    for (let scale = 1; ; scale *= 128) {
      const byte = message[at++]
      value += (byte & 127) * scale
      if (byte < 128) return value
    }
  }
  while (at < message.length) {
    const tag = readNumber()
    const type = tag % 8
    const length = type === 2 ? readNumber() : type === 1 ? 8 : type === 5 ? 4 : 0
    if (type === 0) readNumber()
    found.push({ number: Math.floor(tag / 8), bytes: message.subarray(at, at + length) })
    at += length
  }
  return found
}
