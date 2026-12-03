// Turn 14 — onboarding enforcement tests. Run with: npx vitest run lib/onboarding.test.js
import { describe, it, expect } from 'vitest'
import { needsOnboarding, isPublicPath } from './onboarding.js'

const ONBOARDED = { height: 175, weight: 70, fitnessGoal: 'Fat Loss' }

describe('needsOnboarding', () => {
  it('a complete profile does not need onboarding', () => {
    expect(needsOnboarding(ONBOARDED)).toBe(false)
  })

  it('missing height, weight or goal each trigger onboarding', () => {
    expect(needsOnboarding({ weight: 70, fitnessGoal: 'Fat Loss' })).toBe(true)
    expect(needsOnboarding({ height: 175, fitnessGoal: 'Fat Loss' })).toBe(true)
    expect(needsOnboarding({ height: 175, weight: 70 })).toBe(true)
    expect(needsOnboarding({})).toBe(true)
  })

  it('a null user never triggers a redirect (guard skips quietly)', () => {
    expect(needsOnboarding(null)).toBe(false)
    expect(needsOnboarding(undefined)).toBe(false)
  })

  it('a null calorie goal alone does NOT re-trigger onboarding', () => {
    // Goals are derived + saved by onboarding; a user mid-edit with a
    // null goal is onboarded, not lost.
    expect(needsOnboarding({ ...ONBOARDED, calorieGoal: null })).toBe(false)
  })

  it('demo accounts never trigger onboarding', () => {
    expect(needsOnboarding({ isDemo: true })).toBe(false)
    expect(needsOnboarding({ email: 'demo+abc123@nutriai.app' })).toBe(false)
    expect(needsOnboarding({ email: 'demo@nutriai.app' })).toBe(false)
    expect(needsOnboarding({ name: 'Demo Guest' })).toBe(false)
  })
})

describe('isPublicPath', () => {
  it('landing, auth, onboarding, legal and marketing pages are public', () => {
    for (const p of ['/', '/login', '/onboarding', '/forgot-password', '/reset-password',
      '/verify-email', '/privacy', '/terms', '/help', '/careers', '/certificates']) {
      expect(isPublicPath(p)).toBe(true)
    }
  })

  it('every app route is guarded — including the old bypasses', () => {
    for (const p of ['/dashboard', '/meal-logger', '/workout', '/meal-plan', '/profile',
      '/achievements', '/chatbot', '/coach', '/recap', '/barcode', '/recipe-maker',
      '/roadmap', '/quizzes', '/community']) {
      expect(isPublicPath(p)).toBe(false)
    }
  })

  it('trailing slashes do not slip past the guard', () => {
    expect(isPublicPath('/dashboard/')).toBe(false)
    expect(isPublicPath('/privacy/')).toBe(true)
  })
})
