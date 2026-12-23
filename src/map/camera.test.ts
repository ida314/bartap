import { describe, expect, it } from 'vitest'
import { distanceInMeters } from '../game/score.ts'
import { cameraFor, keepInside } from './camera.ts'

const phone = { width: 390, height: 536 }
const middle = { lat: 40.7296, lon: -73.995 }

describe('cameraFor', () => {
  it('shows the whole play area when there is nothing to look at', () => {
    const { center, zoom } = cameraFor([], phone)
    expect(zoom).toBeCloseTo(12.22, 2)
    expect(distanceInMeters(center, middle)).toBeLessThan(50)
  })

  it('zooms in on one spot', () => {
    const { center, zoom } = cameraFor([middle], phone)
    expect(zoom).toBe(14.5)
    expect(distanceInMeters(center, middle)).toBeLessThan(0.01)
  })

  it('fits two spots, and zooms out more the further apart they are', () => {
    const near = cameraFor([middle, { lat: 40.7306, lon: -73.995 }], phone)
    const far = cameraFor([middle, { lat: 40.7396, lon: -73.995 }], phone)
    expect(near.zoom).toBe(14.5)
    // 974 m from top to bottom in the 344 pixels between the margins.
    expect(far.zoom).toBeCloseTo(14.35, 1)
    expect(far.center.lat).toBeCloseTo(40.7346, 3)
  })
})

describe('keepInside', () => {
  it('leaves a view inside the play area alone', () => {
    const { center, zoom } = keepInside({ center: middle, zoom: 15 }, phone)
    expect(zoom).toBe(15)
    expect(distanceInMeters(center, middle)).toBeLessThan(0.01)
  })

  it('stops zooming out at the whole play area, and zooming in at the limit', () => {
    const { center, zoom } = keepInside({ center: middle, zoom: 9 }, phone)
    const everything = cameraFor([], phone)
    expect(zoom).toBe(everything.zoom)
    expect(distanceInMeters(center, everything.center)).toBeLessThan(0.01)
    expect(keepInside({ center: middle, zoom: 22 }, phone).zoom).toBe(18)
  })

  it('stops at the edge when dragged toward Brooklyn', () => {
    const { center } = keepInside({ center: { lat: 40.7, lon: -73.9 }, zoom: 15 }, phone)
    expect(center.lon).toBeLessThan(-73.96)
    expect(center.lon).toBeGreaterThan(-73.99)
  })
})
