// Turn 13 (P0) — MET workout energy tests. Run with: npx vitest run lib/workout-energy.test.js
// Mirrors the MET cases in app/backend/test/coach-safety.test.js.
import { describe, it, expect } from 'vitest'
import { metCalories, workoutCalories, nextWeightKg } from './workout-energy.js'

describe('MET workout energy', () => {
  it('strength 6 MET x 70kg x 45min = 315 kcal', () => {
    expect(metCalories({ met: 6, weightKg: 70, durationMin: 45 })).toBe(315)
  })

  it('powerlifting (strength, 70 min, 70kg) = 490 kcal — replaces header 450 and invented sum 534', () => {
    expect(workoutCalories({ category: 'Strength', weightKg: 70, durationMin: 70 })).toBe(490)
  })

  it('HIIT 30 min at 70kg = 280 kcal (old invented header was 480)', () => {
    expect(workoutCalories({ category: 'Cardio', weightKg: 70, durationMin: 30 })).toBe(280)
  })

  it('scales with bodyweight: same session costs more at 90kg than 60kg', () => {
    const light = workoutCalories({ category: 'Strength', weightKg: 60, durationMin: 45 })
    const heavy = workoutCalories({ category: 'Strength', weightKg: 90, durationMin: 45 })
    expect(light).toBe(270)
    expect(heavy).toBe(405)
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
