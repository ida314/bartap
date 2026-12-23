import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the site works at a domain root and under /bartap/.
  base: './',
  plugins: [react(), tailwindcss()],
  // The map library is about 1 MB. It loads on its own, once the game opens.
  build: { chunkSizeWarningLimit: 1100 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
