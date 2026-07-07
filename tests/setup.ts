import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});

// Polyfill matchMedia used by some Radix/Tailwind hooks under jsdom
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

// Ensure crypto.subtle is available for hash tests (jsdom provides it in modern Node)
if (typeof globalThis.crypto === "undefined") {
  // @ts-expect-error node types
  globalThis.crypto = (await import("node:crypto")).webcrypto;
}
