// Turn 13 (P0) — coach safety tests. Run with: node --test test/
// Zero dependencies (node:test is built-in). No DB, no network.
// Every worked example here is mirrored in app/frontend/lib/nutrition.test.js
// and lib/workout-energy.test.js so frontend/backend can never drift silently.
const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const {
  mifflinBmr, mifflinTdee, calorieFloorKcal, bmiOf, safetyGate,
  normalizeDiet, macroTargets, computeTargets,
  metForCategory, sessionMetForCategory, metCalories, workoutCalories, forecastWeight,
} = require('../utils/nutrition')

// 70 kg man, 30 y, 175 cm, moderately active — the worked example.
const MAN70 = { gender: 'Male', age: 30, heightCm: 175, weightKg: 70, activityLevel: 'moderate' }

describe('one BMR formula (Mifflin-St Jeor everywhere)', () => {
  it('70kg man: BMR 1649, TDEE 2556 — the old Harris-Benedict profile gave 1695 / 2628', () => {
    assert.equal(mifflinBmr(MAN70), 1649)
    assert.equal(mifflinTdee(MAN70), 2556)
    // Harris-Benedict (revised) for the same man — what Profile used to show:
    const hb = Math.round(88.36 + 13.4 * 70 + 4.8 * 175 - 5.7 * 30)
    assert.equal(hb, 1695)
    assert.notEqual(mifflinBmr(MAN70), hb)
  })

  it('70kg woman, 30y, 165cm: BMR 1420', () => {
    // 10*70 + 6.25*165 - 5*30 - 161 = 1420.25
    assert.equal(mifflinBmr({ gender: 'Female', age: 30, heightCm: 165, weightKg: 70 }), 1420)
  })

  it('returns null without weight or height', () => {
    assert.equal(mifflinBmr({ gender: 'Male', age: 30, heightCm: 175 }), null)
    assert.equal(mifflinTdee({ gender: 'Male', age: 30, weightKg: 70 }), null)
  })
})

describe('calorie floor', () => {
  it('floor is 1200 women / 1500 men', () => {
    assert.equal(calorieFloorKcal('Female'), 1200)
    assert.equal(calorieFloorKcal('Male'), 1500)
  })

  it('clamps a fat-loss target that would go below the floor, and says so', () => {
    // Woman 55kg, 160cm, 25y, sedentary: BMR 1264, TDEE 1517, -500 -> 1017 -> floored to 1200
    const t = computeTargets({
      gender: 'Female', age: 25, heightCm: 160, weightKg: 55,
      activityLevel: 'sedentary', fitnessGoal: 'Fat Loss',
    })
    assert.equal(t.tdee, 1517)
    assert.equal(t.calorieGoal, 1200)
    assert.equal(t.floorApplied, true)
    assert.ok(t.warnings.some(w => w.includes('1,200')))
    // Implied loss is now ~0.29 kg/week, not the 0.45 a -500 deficit promises
    assert.ok(Math.abs(t.impliedKgPerWeek - (-0.29)) < 0.02)
  })

  it('does not clamp a target already above the floor', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' })
    assert.equal(t.calorieGoal, 2060) // 2556 - 500 = 2056 -> 2060
    assert.equal(t.floorApplied, false)
  })
})

describe('safety gates', () => {
  it('under-18 forces maintenance + clinician message', () => {
    const t = computeTargets({ ...MAN70, age: 16, fitnessGoal: 'Fat Loss' })
    assert.equal(t.safetyGate.active, true)
    assert.ok(t.safetyGate.reasons.some(r => r.code === 'under18'))
    assert.equal(t.calorieGoal, t.tdee)
    assert.equal(t.goal, 'maintain')
  })

  it('underweight (BMI < 18.5) forces maintenance', () => {
    // 50kg / 175cm -> BMI 16.3
    assert.ok(bmiOf(50, 175) < 18.5)
    const t = computeTargets({ ...MAN70, weightKg: 50, fitnessGoal: 'Fat Loss' })
    assert.ok(t.safetyGate.reasons.some(r => r.code === 'underweight'))
    assert.equal(t.calorieGoal, t.tdee)
  })

  it('pregnancy, diabetes and eating-disorder flags each gate', () => {
    for (const flag of ['isPregnant', 'hasDiabetes', 'hasEatingDisorder']) {
      const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', [flag]: true })
      assert.equal(t.safetyGate.active, true, flag)
      assert.equal(t.calorieGoal, t.tdee, flag)
    }
  })

  it('no flags, healthy BMI: no gate', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' })
    assert.equal(t.safetyGate.active, false)
  })
})

describe('diet-driven macros', () => {
  it('keto: 40g carbs, high fat — not the old 25%-fat high-carb split', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', dietType: 'Keto' })
    // 2060 kcal, 140g protein, 40g carbs, fat fills the rest: (2060-560-160)/9 = 149g
    assert.equal(t.diet, 'keto')
    assert.equal(t.proteinGoal, 140)
    assert.equal(t.carbGoal, 40)
    assert.equal(t.fatGoal, 149)
    // Old (wrong) split for the same target was fat 57g / carbs ~235g
    assert.notEqual(t.fatGoal, 57)
  })

  it('keto at the Keto plan energy (1817 kcal) lands near the plan: ~122g fat', () => {
    const m = macroTargets({ calorieGoal: 1817, weightKg: 70, dietType: 'Keto' })
    assert.equal(m.carbsG, 40)
    assert.equal(m.fatG, 122) // plan header: 116g fat / 34g carbs — same shape
    assert.equal(m.proteinG, 140)
  })

  it('low carb caps carbs at 20% of calories', () => {
    const m = macroTargets({ calorieGoal: 2000, weightKg: 70, dietType: 'Low Carb' })
    assert.equal(m.carbsG, 100)
    assert.equal(m.proteinG, 140)
    assert.equal(m.fatG, 116) // (2000-560-400)/9
  })

  it('high protein raises protein to 2.2 g/kg', () => {
    const m = macroTargets({ calorieGoal: 2000, weightKg: 70, dietType: 'High Protein' })
    assert.equal(m.proteinG, 154)
    assert.equal(m.fatG, 56) // 25% of 2000
  })

  it('default split is unchanged (2 g/kg protein, 25% fat)', () => {
    const m = macroTargets({ calorieGoal: 2000, weightKg: 70, dietType: 'No Restriction' })
    assert.deepEqual(m, { proteinG: 140, carbsG: 234, fatG: 56, diet: 'default' })
  })
})

describe('MET workout energy', () => {
  it('strength 6 MET x 70kg x 45min = 315 kcal (raw active MET — metCalories is unchanged)', () => {
    assert.equal(metCalories({ met: 6, weightKg: 70, durationMin: 45 }), 315)
  })

  // Turn 20 — session totals use the SESSION-average MET (strength 4.0,
  // not the active 6.0), because the timer runs through rest. 70kg × 70min
  // at 4.0 MET = 327 kcal, not 490.
  it('powerlifting (strength, 70 min, 70kg) = 327 kcal at the 4.0 session MET', () => {
    assert.equal(workoutCalories({ category: 'Strength', weightKg: 70, durationMin: 70 }), 327)
  })

  it('HIIT 30 min at 70kg = 245 kcal at the 7.0 session MET (old invented header was 480)', () => {
    assert.equal(workoutCalories({ category: 'Cardio', weightKg: 70, durationMin: 30 }), 245)
  })

  it('yoga is light: 50 min at 70kg = 146 kcal', () => {
    assert.equal(workoutCalories({ category: 'Flexibility', weightKg: 70, durationMin: 50 }), 146)
  })

  it('session MET is below the active MET for rest-heavy categories', () => {
    assert.ok(sessionMetForCategory('Strength') < metForCategory('Strength'))
    assert.equal(sessionMetForCategory('Strength'), 4.0)
    assert.equal(metForCategory('Strength'), 6.0)
  })

  it('returns null without weight or duration', () => {
    assert.equal(metCalories({ met: 6, weightKg: 70, durationMin: 0 }), null)
    assert.equal(workoutCalories({ category: 'Strength', durationMin: 45 }), null)
  })
})

describe('weight forecast with confidence band', () => {
  it('-500 kcal/day forecasts -0.45 kg/week with a widening band', () => {
    const f = forecastWeight({ currentWeightKg: 80, dailyBalanceKcal: -500, weeks: 4, confidence: 'medium' })
    assert.equal(f.kgPerWeek, -0.45)
    assert.equal(f.points.length, 4)
    assert.deepEqual(f.points[0], { week: 1, low: 79.4, mid: 79.6, high: 79.8 })
    // Week 4: mid 78.2, band ±0.8
    assert.deepEqual(f.points[3], { week: 4, low: 77.4, mid: 78.2, high: 79.0 })
    assert.equal(f.capped, false)
  })

  it('caps an implied loss faster than 1 kg/week and flags it', () => {
    const f = forecastWeight({ currentWeightKg: 80, dailyBalanceKcal: -1500, weeks: 2, confidence: 'low' })
    assert.equal(f.kgPerWeek, -1)
    assert.equal(f.capped, true)
  })

  it('maintenance forecasts flat weight with a band, not a false loss', () => {
    const f = forecastWeight({ currentWeightKg: 70, dailyBalanceKcal: 0, weeks: 2, confidence: 'high' })
    assert.equal(f.kgPerWeek, 0)
    assert.equal(f.points[0].mid, 70)
  })
})

describe('Turn 14 — explicit target weight + pace (onboarding step 6)', () => {
  it('0.5 kg/week at 70kg: -550 kcal/day -> 2,010 kcal, target 65kg, ~10 weeks', () => {
    const t = computeTargets({
      ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 65, paceKgPerWeek: 0.5,
    })
    assert.equal(t.tdee, 2556)
    assert.equal(t.adjustment, -550)
    assert.equal(t.calorieGoal, 2010)
    assert.equal(t.targetWeight, 65)
    assert.equal(t.paceKgPerWeek, 0.5)
    assert.equal(t.paceCapped, false)
    assert.equal(t.impliedKgPerWeek, -0.5)
    assert.equal(t.weeksToTarget, 10)
    assert.equal(t.proteinGoal, 140)
  })

  it('muscle gain 0.5 kg/week: +550 kcal/day -> 3,110 kcal, target 75kg, ~10 weeks', () => {
    const t = computeTargets({
      ...MAN70, fitnessGoal: 'Muscle Building', targetWeightKg: 75, paceKgPerWeek: 0.5,
    })
    assert.equal(t.adjustment, 550)
    assert.equal(t.calorieGoal, 3110)
    assert.equal(t.targetWeight, 75)
    assert.equal(t.weeksToTarget, 10)
  })

  it('a 1.5 kg/week pace is capped at 1 kg/week and flagged, never prescribed', () => {
    const t = computeTargets({
      gender: 'Male', age: 30, heightCm: 180, weightKg: 90, activityLevel: 'moderate',
      fitnessGoal: 'Fat Loss', targetWeightKg: 80, paceKgPerWeek: 1.5,
    })
    assert.equal(t.paceKgPerWeek, 1)
    assert.equal(t.paceCapped, true)
    assert.equal(t.adjustment, -1100)
    assert.equal(t.calorieGoal, 1810)
    assert.ok(t.warnings.join(' ').includes('1 kg/week'))
  })

  it('the floor still wins over a pace — and the timeline stretches honestly', () => {
    const t = computeTargets({
      gender: 'Female', age: 25, heightCm: 160, weightKg: 55,
      activityLevel: 'sedentary', fitnessGoal: 'Fat Loss',
      targetWeightKg: 50, paceKgPerWeek: 0.5,
    })
    assert.equal(t.tdee, 1517)
    assert.equal(t.calorieGoal, 1200)
    assert.equal(t.floorApplied, true)
    assert.equal(t.impliedKgPerWeek, -0.29)
    // Asked pace 0.5 would reach 50kg in 10 weeks; the floored rate needs ~17.
    assert.equal(t.weeksToTarget, 17)
  })

  it('a safety gate ignores the pace entirely — maintenance, no timeline', () => {
    const t = computeTargets({
      ...MAN70, age: 16, fitnessGoal: 'Fat Loss', targetWeightKg: 65, paceKgPerWeek: 0.5,
    })
    assert.equal(t.safetyGate.active, true)
    assert.equal(t.calorieGoal, 2664)
    assert.equal(t.paceKgPerWeek, null)
    assert.equal(t.weeksToTarget, null)
  })

  it('without a pace the old goal defaults still apply (coach callers unaffected)', () => {
    const t = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss' })
    assert.equal(t.calorieGoal, 2060)
    assert.equal(t.targetWeight, 63) // the old 0.9 derivation, coach-only
    assert.equal(t.paceKgPerWeek, null)
    assert.equal(t.weeksToTarget, 16)
  })

  it('an explicit target weight wins over the 0.9 derivation; an absurd one does not', () => {
    const explicit = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 68 })
    assert.equal(explicit.targetWeight, 68)
    const absurd = computeTargets({ ...MAN70, fitnessGoal: 'Fat Loss', targetWeightKg: 999 })
    assert.equal(absurd.targetWeight, 63)
  })
})
