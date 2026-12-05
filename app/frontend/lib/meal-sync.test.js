// Frontend pure-helper tests for Turn 21 — the shared meal-sync helpers
// that every mutation path (meal-logger, recipe-maker, community, Navbar)
// now funnels through. Run with: npx vitest run lib/meal-sync.test.js
//
// Bug 1 was one click = one row per POST with no key and no lock; Bug 2
// was rollback on ANY error (including 404 "already deleted") plus
// index-based removal. These helpers are the single implementation of
// the fix on the frontend side, so the rules are pinned here.

import { describe, it, expect } from 'vitest'
import {
  newIdempotencyKey,
  nextIdempotencyKey,
  appendMealOnce,
  removeMealById,
  reinsertMeal,
  isAlreadyDeletedError,
  tipForGoal,
} from './meal-sync.js'

describe('newIdempotencyKey', () => {
  it('produces unique, valid keys (1–128 chars, alphanumerics + - _)', () => {
    const keys = new Set(Array.from({ length: 100 }, () => newIdempotencyKey()))
    expect(keys.size).toBe(100)
    for (const k of keys) expect(k).toMatch(/^[A-Za-z0-9_-]{1,128}$/)
  })
})

describe('nextIdempotencyKey', () => {
  it('retries the same payload with the same key (safe retry)', () => {
    const first = nextIdempotencyKey(null, '{"name":"Dal Makhani"}')
    const retry = nextIdempotencyKey(first, '{"name":"Dal Makhani"}')
    expect(retry.key).toBe(first.key)
    expect(retry.signature).toBe(first.signature)
  })

  it('an intentional re-log of the same food gets a fresh key (2 entries allowed)', () => {
    const first = nextIdempotencyKey(null, '{"name":"Dal Makhani"}')
    const second = nextIdempotencyKey(null, '{"name":"Dal Makhani"}')
    expect(second.key).not.toBe(first.key)
  })

  it('a different payload gets a fresh key even mid-retry', () => {
    const first = nextIdempotencyKey(null, '{"name":"Dal Makhani"}')
    const changed = nextIdempotencyKey(first, '{"name":"Paneer Tikka"}')
    expect(changed.key).not.toBe(first.key)
    expect(changed.signature).toBe('{"name":"Paneer Tikka"}')
  })
})

describe('appendMealOnce (no duplicate rows from double delivery)', () => {
  it('appends a new meal once', () => {
    const list = [{ id: 'a', calories: 100 }]
    const next = appendMealOnce(list, { id: 'b', calories: 320 })
    expect(next).toHaveLength(2)
    expect(next[1].id).toBe('b')
  })

  it('a replayed response with the same id is ignored, not appended twice', () => {
    const list = [{ id: 'a', calories: 100 }]
    const once = appendMealOnce(list, { id: 'a', calories: 100 })
    expect(once).toHaveLength(1)
    expect(once).toBe(list)
  })

  it('does not mutate the input list', () => {
    const list = [{ id: 'a', calories: 100 }]
    appendMealOnce(list, { id: 'b', calories: 320 })
    expect(list).toHaveLength(1)
  })
})

describe('removeMealById / reinsertMeal (id-based, never name-based)', () => {
  const list = [
    { id: 'a', name: 'Dal Makhani', calories: 320 },
    { id: 'b', name: 'Dal Makhani', calories: 320 },
    { id: 'c', name: 'Rice', calories: 200 },
  ]

  it('deletes only the selected id when two entries share a name', () => {
    const { list: next, removed, index } = removeMealById(list, 'b')
    expect(next.map((m) => m.id)).toEqual(['a', 'c'])
    expect(removed.id).toBe('b')
    expect(index).toBe(1)
  })

  it('removing an unknown id changes nothing', () => {
    const { list: next, removed, index } = removeMealById(list, 'nope')
    expect(next).toBe(list)
    expect(removed).toBe(null)
    expect(index).toBe(-1)
  })

  it('reinsert restores the exact entry at its original index', () => {
    const { list: removedList, removed, index } = removeMealById(list, 'b')
    const restored = reinsertMeal(removedList, removed, index)
    expect(restored).toEqual(list)
  })

  it('reinsert clamps an out-of-range index instead of dropping the meal', () => {
    const { list: removedList, removed } = removeMealById(list, 'a')
    const restored = reinsertMeal(removedList, removed, 99)
    expect(restored.map((m) => m.id)).toEqual(['b', 'c', 'a'])
  })

  it('reinsert never creates a duplicate if the entry is already present', () => {
    expect(reinsertMeal(list, list[0], 0)).toBe(list)
  })
})

describe('isAlreadyDeletedError', () => {
  it('a 404 (axios-style or fetch-style) means already deleted', () => {
    expect(isAlreadyDeletedError({ response: { status: 404 } })).toBe(true)
    expect(isAlreadyDeletedError({ status: 404 })).toBe(true)
  })

  it('real failures are not already-deleted', () => {
    expect(isAlreadyDeletedError({ response: { status: 500 } })).toBe(false)
    expect(isAlreadyDeletedError({ response: { status: 403 } })).toBe(false)
    expect(isAlreadyDeletedError(new Error('Network Error'))).toBe(false)
    expect(isAlreadyDeletedError(null)).toBe(false)
  })
})

describe('tipForGoal — one authoritative comparison (the Navbar bug)', () => {
  const GOAL = 2000

  it('below goal by >300 kcal: under-goal tip with the exact gap', () => {
    const tip = tipForGoal(1000, GOAL)
    expect(tip.status).toBe('under')
    expect(tip.text).toBe("You're 1000 kcal under goal. Consider a healthy snack!")
    expect(tip.diff).toBe(1000)
  })

  it('over goal by >200 kcal: over-goal tip, never "under goal"', () => {
    const tip = tipForGoal(2400, GOAL)
    expect(tip.status).toBe('over')
    expect(tip.text).toBe("You're 400 kcal over goal. Stay active!")
    expect(tip.text).not.toContain('under')
  })

  it('exactly at goal: on-track, never "under" or "over"', () => {
    const tip = tipForGoal(2000, GOAL)
    expect(tip.status).toBe('equal')
    expect(tip.text).toBe('Daily calorie goal reached exactly — nice work.')
  })

  it('within the band (under by 300, over by 200): on track', () => {
    expect(tipForGoal(1700, GOAL).status).toBe('ontrack')
    expect(tipForGoal(2200, GOAL).status).toBe('ontrack')
  })

  it('no goal set: neutral tip, never an invented 2000 kcal gap', () => {
    const tip = tipForGoal(1200, null)
    expect(tip.status).toBe('nogoal')
    expect(tip.text).toBe('Log your first meal to get personalized tips!')
    expect(tip.text).not.toContain('2,000')
    expect(tip.text).not.toContain('2000')
  })

  it('the tip matches the totals it was computed from (no stale snapshot)', () => {
    // The reported scenario: total passes the goal, tip must flip.
    expect(tipForGoal(1800, GOAL).status).toBe('ontrack')
    expect(tipForGoal(2300, GOAL).status).toBe('over')
    expect(tipForGoal(2300, GOAL).text).toContain('300 kcal over')
  })
})
