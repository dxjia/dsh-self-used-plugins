/** Test resolution mirrors the build-time zod-typert alias. */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { 'zod-typert': 'zod4' } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
})
