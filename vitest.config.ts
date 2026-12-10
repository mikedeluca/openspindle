import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

/**
 * The test runner. The app itself builds with electron-vite (electron.vite.config.ts); this
 * configuration only serves `npm test`. Component tests render in jsdom; the `@` alias matches
 * the app's, so tests import modules as the app does. Same setup as Chris's OpenSpindle fork
 * (didlawowo/openspindle), so its tests port unchanged.
 */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "electron/**/*.test.ts"],
    setupFiles: ["./src/test/setup.ts"],
    pool: "threads",
  },
})
