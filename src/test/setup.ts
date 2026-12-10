import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// jsdom lacks these; input-otp, base-ui and the 3D viewer stages call them.
document.elementFromPoint = () => null
Element.prototype.getAnimations = () => []
class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = StubResizeObserver

afterEach(() => cleanup())
