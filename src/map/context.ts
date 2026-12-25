import type * as maplibregl from 'maplibre-gl'
import { createContext } from 'react'

/** The map that markers, lines and vehicles are drawn on. */
export const MapContext = createContext<maplibregl.Map | null>(null)
