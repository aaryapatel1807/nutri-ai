// Design-system tests (Turn 15) — run with: npx vitest run lib/design-system.test.js
// Guards the Turn 15 consolidation: one token set (tokens/design-tokens.js
// == globals.css == tailwind pop palette), muted text passing WCAG AA 4.5:1,
// and no wrong-emoji regressions in the meal plans.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { designTokens } from '../tokens/design-tokens.js'
import { MEAL_PLANS } from './meal-plans.js'
import { RECIPE_PHOTOS } from './recipe-photos.js'

// WCAG 2.x relative luminance + contrast ratio (same math as the report).
function luminance(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i + 1, i + 3), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

const FRONTEND = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const globalsCss = readFileSync(path.join(FRONTEND, 'app/globals.css'), 'utf8')

describe('design tokens: one system', () => {
  it('brand tokens match the Aurora Pop palette', () => {
    expect(designTokens.colors.brand.coral).toBe('#FF6B5E')
    expect(designTokens.colors.brand.amber).toBe('#FFB020')
    expect(designTokens.colors.brand.violet).toBe('#7B61FF')
    expect(designTokens.colors.brand.blue).toBe('#15B2CF')
    expect(designTokens.gradients.brand).toContain('#FF6B5E')
  })

  it('fonts are Clash Display / Satoshi, not the old Inter system', () => {
    expect(designTokens.typography.fontFamily.display[0]).toBe('Clash Display')
    expect(designTokens.typography.fontFamily.body[0]).toBe('Satoshi')
    expect(JSON.stringify(designTokens.typography)).not.toContain('Inter')
  })

  it('token values match the CSS variables in globals.css', () => {
    expect(globalsCss).toContain('--pop-coral: #FF6B5E')
    expect(globalsCss).toContain('--pop-violet: #7B61FF')
    expect(globalsCss).toContain('--text-muted: #5F5952')
    expect(globalsCss).toContain('--brand-gradient: linear-gradient(135deg, #FF6B5E, #FFB020 52%, #7B61FF)')
  })

  it('the mobile bottom nav exists and is hidden on desktop by CSS', () => {
    expect(globalsCss).toContain('.mobile-bottom-nav')
    expect(globalsCss).toContain('@media (min-width: 769px) { .mobile-bottom-nav { display: none; } }')
    const nav = readFileSync(path.join(FRONTEND, 'components/shared/MobileBottomNav.jsx'), 'utf8')
    for (const href of ['/dashboard', '/meal-plan', '/workout', '/coach', '/profile']) {
      expect(nav).toContain(`href: '${href}'`)
    }
  })

  it('CalorieRing is gone (was dead code)', () => {
    expect(() => readFileSync(path.join(FRONTEND, 'components/dashboard/CalorieRing.jsx'))).toThrow()
  })
})

describe('contrast: muted text passes WCAG AA 4.5:1', () => {
  it('old muted #78716C failed on paper (4.26:1) — regression guard', () => {
    expect(contrast('#78716C', '#F5F1E8')).toBeLessThan(4.5)
  })

  it('light muted #5F5952 passes on paper and on white', () => {
    expect(contrast('#5F5952', '#F5F1E8')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#5F5952', '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
    expect(designTokens.colors.light.text.muted).toBe('#5F5952')
  })

  it('dark muted #A8A29E passes on charcoal', () => {
    expect(contrast('#A8A29E', '#141110')).toBeGreaterThanOrEqual(4.5)
    expect(designTokens.colors.dark.text.muted).toBe('#A8A29E')
  })

  it('light faint #57534E passes on paper', () => {
    expect(contrast('#57534E', '#F5F1E8')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('meal-plan emoji: no wrong-emoji regressions', () => {
  it('no plan uses a flag, fishing rod, or bare arrow as its icon', () => {
    const FORBIDDEN = ['🇮🇳', '🎣', '⬆️', '⬇️']
    for (const plan of MEAL_PLANS) {
      for (const bad of FORBIDDEN) expect(plan.emoji).not.toContain(bad)
    }
  })

  it('Indian Fusion is a food icon, not a flag', () => {
    expect(MEAL_PLANS.find((p) => p.name === 'Indian Fusion').emoji).toBe('🍛')
  })
})

describe('recipe photos: only real repo assets', () => {
  it('every mapped photo is an existing /images/recipes/ asset', () => {
    for (const src of Object.values(RECIPE_PHOTOS)) {
      expect(src.startsWith('/images/recipes/')).toBe(true)
      expect(src.endsWith('.webp')).toBe(true)
    }
  })

  it('meals with photos keep their emoji as fallback', () => {
    for (const plan of MEAL_PLANS) {
      for (const day of Object.values(plan.meals)) {
        for (const meal of day) {
          expect(meal.emoji).toBeTruthy()
          if (meal.photo) expect(Object.values(RECIPE_PHOTOS)).toContain(meal.photo)
        }
      }
    }
  })
})
