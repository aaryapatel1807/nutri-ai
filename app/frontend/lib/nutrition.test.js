// Turn 13 (P0) — coach safety tests. Run with: npx vitest run lib/nutrition.test.js
// Mirrors app/backend/test/coach-safety.test.js — same worked examples on
// both sides so frontend/backend can never drift silently.
import { describe, it, expect } from 'vitest'
import {
  mifflinBmr, mifflinTdee, calorieFloorKcal, safetyGate,
  macroTargets, computeTargets, forecastWeight,
} from './nutrition.js'

const MAN70 = { gender: 'Male', age: 30, heightCm: 175, weightKg: 70, activityLevel: 'moderate' }

describe('one BMR formula (Mifflin-St Jeor everywhere)', () => {
  it('70kg man: BMR 1649, TDEE 2556 — the old Harris-Benedict profile gave 1695 / 2628', () => {
    expect(mifflinBmr(MAN70)).toBe(1649)
    expect(mifflinTdee(MAN70)).toBe(2556)
    const hb = Math.round(88.36 + 13.4 * 70 + 4.8 * 175 - 5.7 * 30)
    expect(hb).toBe(1695)
    expect(mifflinBmr(MAN70)).not.toBe(hb)
  })
})

describe('calorie floor', () => {
  it('clamps a fat-loss target below the floor, and says so', () => {
    const t = computeTargets({
      gender: 'Female', age: 25, heightCm: 160, weightKg: 55,
      activityLevel: 'sedentary', fitnessGoal: 'Fat Loss',
    })
    expect(t.tdee).toBe(1517)
    expect(t.calorieGoal).toBe(1200)
    expect(t.floorApplied).toBe(true)
    expect(t.warnings.join(' ')).toContain('1,200')
    expect(t.impliedKgPerWeek).toBeCloseTo(-0.29, 2)
  })

  it('does not clamp a target already above the floor', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' })
    expect(t.calorieGoal).toBe(2060)
    expect(t.floorApplied).toBe(false)
  })
})

describe('safety gates', () => {
  it('under-18, underweight, pregnancy, diabetes and eating-disorder flags each force maintenance', () => {
    const cases = [
      { ...MAN70, age: 16, fitnessGoal: 'Fat Loss' },
      { ...MAN70, weightKg: 50, fitnessGoal: 'Fat Loss' }, // BMI 16.3
      { ...MAN70, fitnessGoal: 'Fat Loss', isPregnant: true },
      { ...MAN70, fitnessGoal: 'Fat Loss', hasDiabetes: true },
      { ...MAN70, fitnessGoal: 'Fat Loss', hasEatingDisorder: true },
    ]
    for (const c of cases) {
      const t = computeTargets(c)
      expect(t.safetyGate.active).toBe(true)
      expect(t.calorieGoal).toBe(t.tdee)
      expect(t.goal).toBe('maintain')
    }
  })

  it('no flags, healthy BMI: no gate', () => {
    expect(computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' }).safetyGate.active).toBe(false)
  })
})

describe('diet-driven macros', () => {
  it('keto: 40g carbs, high fat — not the old 25%-fat high-carb split', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', dietType: 'Keto' })
    expect(t.diet).toBe('keto')
    expect(t.proteinGoal).toBe(140)
    expect(t.carbGoal).toBe(40)
    expect(t.fatGoal).toBe(149)
  })

  it('keto at the Keto plan energy (1817 kcal) lands near the plan', () => {
    const m = macroTargets({ calorieGoal: 1817, weightKg: 70, dietType: 'Keto' })
    expect(m).toEqual({ proteinG: 140, carbsG: 40, fatG: 122, diet: 'keto' })
  })

  it('default split is unchanged (2 g/kg protein, 25% fat)', () => {
    expect(macroTargets({ calorieGoal: 2000, weightKg: 70, dietType: 'No Restriction' }))
      .toEqual({ proteinG: 140, carbsG: 234, fatG: 56, diet: 'default' })
  })
})

describe('weight forecast with confidence band', () => {
  it('-500 kcal/day forecasts -0.45 kg/week with a widening band', () => {
    const f = forecastWeight({ currentWeightKg: 80, dailyBalanceKcal: -500, weeks: 4, confidence: 'medium' })
    expect(f.kgPerWeek).toBe(-0.45)
    expect(f.points[0]).toEqual({ week: 1, low: 79.4, mid: 79.6, high: 79.8 })
    expect(f.points[3]).toEqual({ week: 4, low: 77.4, mid: 78.2, high: 79.0 })
  })
})

describe('Turn 14 — explicit target weight + pace (onboarding step 6)', () => {
  it('0.5 kg/week at 70kg: -550 kcal/day -> 2,010 kcal, target 65kg, ~10 weeks', () => {
    const t = computeTargets({
      ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 65, paceKgPerWeek: 0.5,
    })
    expect(t.tdee).toBe(2556)
    expect(t.adjustment).toBe(-550)
    expect(t.calorieGoal).toBe(2010)
    expect(t.targetWeight).toBe(65)
    expect(t.paceKgPerWeek).toBe(0.5)
    expect(t.paceCapped).toBe(false)
    expect(t.impliedKgPerWeek).toBe(-0.5)
    expect(t.weeksToTarget).toBe(10)
    expect(t.proteinGoal).toBe(140)
  })

  it('muscle gain 0.5 kg/week: +550 kcal/day -> 3,110 kcal, target 75kg, ~10 weeks', () => {
    const t = computeTargets({
      ...MAN70, fitnessGoal: 'Muscle Building', targetWeightKg: 75, paceKgPerWeek: 0.5,
    })
    expect(t.adjustment).toBe(550)
    expect(t.calorieGoal).toBe(3110)
    expect(t.targetWeight).toBe(75)
    expect(t.weeksToTarget).toBe(10)
  })

  it('a 1.5 kg/week pace is capped at 1 kg/week and flagged, never prescribed', () => {
    const t = computeTargets({
      gender: 'Male', age: 30, heightCm: 180, weightKg: 90, activityLevel: 'moderate',
      fitnessGoal: 'Fat Loss', targetWeightKg: 80, paceKgPerWeek: 1.5,
    })
    expect(t.paceKgPerWeek).toBe(1)
    expect(t.paceCapped).toBe(true)
    expect(t.adjustment).toBe(-1100)
    expect(t.calorieGoal).toBe(1810)
    expect(t.warnings.join(' ')).toContain('1 kg/week')
  })

  it('the floor still wins over a pace — and the timeline stretches honestly', () => {
    const t = computeTargets({
      gender: 'Female', age: 25, heightCm: 160, weightKg: 55,
      activityLevel: 'sedentary', fitnessGoal: 'Fat Loss',
      targetWeightKg: 50, paceKgPerWeek: 0.5,
    })
    expect(t.tdee).toBe(1517)
    expect(t.calorieGoal).toBe(1200)
    expect(t.floorApplied).toBe(true)
    expect(t.impliedKgPerWeek).toBeCloseTo(-0.29, 2)
    // Asked pace 0.5 would reach 50kg in 10 weeks; the floored rate needs ~17.
    expect(t.weeksToTarget).toBe(17)
  })

  it('a safety gate ignores the pace entirely — maintenance, no timeline', () => {
    const t = computeTargets({
      ...MAN70, age: 16, fitnessGoal: 'Fat Loss', targetWeightKg: 65, paceKgPerWeek: 0.5,
    })
    expect(t.safetyGate.active).toBe(true)
    expect(t.calorieGoal).toBe(2664)
    expect(t.paceKgPerWeek).toBeNull()
    expect(t.weeksToTarget).toBeNull()
  })

  it('without a pace the old goal defaults still apply (coach callers unaffected)', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' })
    expect(t.calorieGoal).toBe(2060)
    expect(t.targetWeight).toBe(63) // the old 0.9 derivation, coach-only
    expect(t.paceKgPerWeek).toBeNull()
    expect(t.weeksToTarget).toBe(16)
  })

  it('an explicit target weight wins over the 0.9 derivation; an absurd one does not', () => {
    expect(computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 68 }).targetWeight).toBe(68)
    expect(computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 999 }).targetWeight).toBe(63)
  })
})
