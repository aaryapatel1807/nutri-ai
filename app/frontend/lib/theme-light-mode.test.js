// Theme tests (Turn 25) — run with: npx vitest run lib/theme-light-mode.test.js
// Guards the Turn 25 fix: in Light Mode EVERY page must be light. The bug
// was hardcoded charcoal (#141210) page surfaces that ignored the theme —
// the landing root stayed black while only the sign-in card went white, and
// the forgot/reset/404/legal pages were black in both modes. These tests pin
// the fix at the source level: a literal dark page background outside a
// dark-mode override fails, and both theme token blocks must still exist
// (dark mode is kept, not removed).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const FRONTEND = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (rel) => readFileSync(path.join(FRONTEND, rel), 'utf8')

describe('light mode: no hardcoded dark page backgrounds', () => {
  it('landing root is light by default, charcoal only in dark mode', () => {
    const landing = read('app/page.jsx')
    expect(landing).toContain('.nl-root { background:var(--bg-primary);')
    expect(landing).toContain('html[data-theme="dark"] .nl-root { background:${CHARCOAL};')
    // No inline charcoal page background anywhere on the landing.
    expect(landing).not.toContain("background: '#141210'")
    expect(landing).not.toContain('background:#141210')
  })

  it('landing copy uses theme text, not fixed dark-mode greys', () => {
    const landing = read('app/page.jsx')
    // Everything after the hero: the marketing sections + footer + sign-in
    // composition. (The .nl-auth var blocks above it legitimately define
    // their own dark/light values.)
    const [, sections] = landing.split('function LandingHero()')
    expect(sections).not.toContain('#A8A29E')
    expect(sections).not.toContain('#F5EFE4')
  })

  it('landing glass + inputs are light by default, dark only in dark mode', () => {
    const landing = read('app/page.jsx')
    expect(landing).toContain('.nl-glass { background:linear-gradient(160deg, rgba(255,255,255,.88)')
    expect(landing).toContain('html[data-theme="dark"] .nl-glass')
    expect(landing).toContain('.nl-input { width:100%; background:var(--input-bg);')
    expect(landing).toContain('html[data-theme="dark"] .nl-input')
  })

  it.each([
    ['forgot-password', 'app/forgot-password/page.jsx'],
    ['reset-password', 'app/reset-password/page.jsx'],
    ['404', 'app/not-found.jsx'],
    ['legal shell', 'components/legal/LegalPage.jsx'],
  ])('%s has no hardcoded charcoal background', (_name, rel) => {
    const src = read(rel)
    expect(src).not.toContain('#141210')
    expect(src).not.toContain('#F5EFE4')
    expect(src).toContain('var(--bg-primary)')
  })

  it('careers job modal uses the theme card surface, not a fixed dark fill', () => {
    const src = read('app/careers/page.jsx')
    expect(src).not.toContain('bg-[#12121c]')
    expect(src).not.toContain('text-gray-300')
    expect(src).not.toContain('text-gray-400')
    expect(src).toContain('bg-[var(--card-solid)]')
  })

  it('both theme token blocks still exist — dark mode is kept, not removed', () => {
    const css = read('app/globals.css')
    expect(css).toContain(':root, html[data-theme="light"]')
    expect(css).toContain('html[data-theme="dark"]')
    expect(css).toContain('--bg-primary: #F5F1E8')
    expect(css).toContain('--bg-primary: #141110')
  })
})
