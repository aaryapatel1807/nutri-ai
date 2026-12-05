// Turn 13 (P0) — MET workout energy tests. Run with: npx vitest run lib/workout-energy.test.js
// Mirrors the MET cases in app/backend/test/coach-safety.test.js.
import { describe, it, expect } from 'vitest'
import { metCalories, workoutCalories, nextWeightKg } from './workout-energy.js'

describe('MET workout energy', () => {
  it('strength 6 MET x 70kg x 45min = 315 kcal (raw active MET)', () => {
    expect(metCalories({ met: 6, weightKg: 70, durationMin: 45 })).toBe(315)
  })

  // Turn 20 — session totals use the SESSION-average MET (strength 4.0,
  // not the active 6.0): the timer runs through rest.
  it('powerlifting (strength, 70 min, 70kg) = 327 kcal at the 4.0 session MET', () => {
    expect(workoutCalories({ category: 'Strength', weightKg: 70, durationMin: 70 })).toBe(327)
  })

  it('HIIT 30 min at 70kg = 245 kcal at the 7.0 session MET (old invented header was 480)', () => {
    expect(workoutCalories({ category: 'Cardio', weightKg: 70, durationMin: 30 })).toBe(245)
  })

  it('scales with bodyweight: same session costs more at 90kg than 60kg', () => {
    const light = workoutCalories({ category: 'Strength', weightKg: 60, durationMin: 45 })
    const heavy = workoutCalories({ category: 'Strength', weightKg: 90, durationMin: 45 })
    expect(light).toBe(180)
    expect(heavy).toBe(270)
  })

  it('returns null without weight or duration', () => {
    expect(metCalories({ met: 6, weightKg: 70, durationMin: 0 })).toBe(null)
    expect(workoutCalories({ category: 'Strength', durationMin: 45 })).toBe(null)
  })
})

describe('progression', () => {
  it('suggests +2.5kg over the last working weight', () => {
    expect(nextWeightKg(80)).toBe(82.5)
    expect(nextWeightKg(60)).toBe(62.5)
    expect(nextWeightKg(null)).toBe(null)
  })
})
