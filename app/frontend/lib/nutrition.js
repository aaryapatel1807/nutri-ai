// Shared nutrition math — mirrors the backend exactly
// (app/backend/utils/nutrition.js: mifflinBmr + computeTargets + forecastWeight),
// so onboarding, dashboard, profile and coach can never disagree about a goal again.
// A single source of truth here; do not re-implement these numbers elsewhere.
// Turn 13: ONE BMR formula (Mifflin-St Jeor — Profile used to use
// Harris-Benedict and disagree with the coach by ~70 kcal), a calorie floor
// (1,200 women / 1,500 men), clinician safety gates, and diet-driven macros
// (Keto no longer gets the old 25%-fat high-carb split).

const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375, lightlyactive: 1.375,
  moderate: 1.55, moderatelyactive: 1.55,
  very: 1.725, active: 1.725,
  extra: 1.9, extraactive: 1.9, athlete: 1.9,
}

export function activityFactor(activityLevel) {
  const key = String(activityLevel || '').toLowerCase().replace(/[\s_-]/g, '')
  return ACTIVITY_FACTORS[key] ?? 1.4
}

function isFemale(gender) {
  return String(gender || '').toLowerCase().startsWith('f')
}

// Mifflin-St Jeor BMR (kcal/day). Null without weight+height.
export function mifflinBmr({ gender, age, heightCm, weightKg }) {
  const weight = Number(weightKg)
  const height = Number(heightCm)
  const ageNum = Number(age)
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(height) || height <= 0) return null
  const a = Number.isFinite(ageNum) ? ageNum : 30
  return Math.round(10 * weight + 6.25 * height - 5 * a + (isFemale(gender) ? -161 : 5))
}

// Mifflin-St Jeor BMR x activity factor. Returns null without weight+height.
export function mifflinTdee({ gender, age, heightCm, weightKg, activityLevel }) {
  const bmr = mifflinBmr({ gender, age, heightCm, weightKg })
  if (bmr == null) return null
  return Math.round(bmr * activityFactor(activityLevel))
}

export function calorieFloorKcal(gender) {
  return isFemale(gender) ? 1200 : 1500
}

export function bmiOf(weightKg, heightCm) {
  const w = Number(weightKg)
  const h = Number(heightCm)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) return null
  const m = h / 100
  return Math.round((w / (m * m)) * 10) / 10
}

// Safety gates — conditions under which the app must NOT prescribe an
// aggressive deficit. A gate forces maintenance calories and a
// "talk to a clinician" message. See backend utils/nutrition.js.
export function safetyGate({ age, bmi, isPregnant, hasDiabetes, hasEatingDisorder }) {
  const reasons = []
  const ageNum = Number(age)
  if (Number.isFinite(ageNum) && ageNum < 18)
    reasons.push({ code: 'under18', text: 'Under 18 — energy needs are still growing; a calorie deficit needs a clinician or dietitian.' })
  if (bmi != null && bmi < 18.5)
    reasons.push({ code: 'underweight', text: `Underweight (BMI ${bmi}) — weight loss is not safe; focus on adequate nutrition first.` })
  if (isPregnant)
    reasons.push({ code: 'pregnancy', text: 'Pregnancy — calorie targets during pregnancy need a clinician; the app will not prescribe a deficit.' })
  if (hasDiabetes)
    reasons.push({ code: 'diabetes', text: 'Diabetes — carb and calorie changes affect blood sugar and medication; check with your clinician before any deficit.' })
  if (hasEatingDisorder)
    reasons.push({ code: 'eating_disorder', text: 'Eating-disorder history — calorie targets and weight-loss goals can be harmful; please talk to a clinician before using them.' })
  return { active: reasons.length > 0, reasons }
}

// Diet-driven macro splits. Keto: carbs capped at 40 g/day, protein
// 2 g/kg, fat fills the rest. Low Carb: carbs 20% of kcal. High Protein:
// 2.2 g/kg. Vegetarian/Vegan: 1.8 g/kg plant protein. Default: 2 g/kg,
// fat 25%, carbs fill the rest (unchanged).
export function normalizeDiet(dietType) {
  const d = String(dietType || '').toLowerCase().replace(/[\s_-]/g, '')
  if (d.includes('keto')) return 'keto'
  if (d.includes('lowcarb')) return 'lowcarb'
  if (d.includes('highprotein')) return 'highprotein'
  if (d.includes('vegetarian') || d === 'vegan' || d.includes('vegan')) return 'vegetarian'
  if (d.includes('paleo')) return 'paleo'
  if (d.includes('intermittent') || d === 'if') return 'intermittentfasting'
  return 'default'
}

export function macroTargets({ calorieGoal, weightKg, dietType }) {
  const kcal = Number(calorieGoal)
  const weight = Number(weightKg)
  if (!Number.isFinite(kcal) || kcal <= 0 || !Number.isFinite(weight) || weight <= 0) return null
  const diet = normalizeDiet(dietType)
  const proteinPerKg = diet === 'highprotein' ? 2.2 : diet === 'vegetarian' ? 1.8 : 2
  const proteinG = Math.round(proteinPerKg * weight)
  let carbsG, fatG
  if (diet === 'keto') {
    carbsG = 40
    fatG = Math.max(30, Math.round((kcal - proteinG * 4 - carbsG * 4) / 9))
  } else if (diet === 'lowcarb') {
    carbsG = Math.round((0.20 * kcal) / 4)
    fatG = Math.max(30, Math.round((kcal - proteinG * 4 - carbsG * 4) / 9))
  } else {
    fatG = Math.round((0.25 * kcal) / 9)
    carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4))
  }
  return { proteinG, carbsG, fatG, diet }
}

export function goalAdjustment(fitnessGoal) {
  const g = String(fitnessGoal || '').toLowerCase()
  if (/(loss|lose|cut|fat|slim|shred)/.test(g)) return { adjustment: -500, goal: 'fat_loss' }
  if (/(muscle|gain|bulk|build)/.test(g)) return { adjustment: 250, goal: 'muscle_gain' }
  return { adjustment: 0, goal: 'maintain' }
}

// Full personalised targets from onboarding inputs. Returns null when the
// inputs cannot support a real calculation (caller must not fall back to 2000).
// Applies, in order: safety gate → maintenance; goal adjustment; calorie
// floor; diet-driven macros.
//
// Turn 14 — explicit target + pace (onboarding step 6): when the caller
// supplies targetWeightKg and paceKgPerWeek, the adjustment comes from the
// PACE, not the goal default: 1 kg ≈ 7,700 kcal, so pace kg/week costs
// pace × 7700 / 7 kcal/day, capped at 1 kg/week loss (1,100 kcal/day) /
// 0.5 kg/week gain (550 kcal/day). The target weight is used as given —
// never silently derived as current × 0.9. Without a pace, the old goal
// defaults (−500/+250) still apply, so coach callers are unaffected.
// weeksToTarget is derived from the IMPLIED rate (after any floor clamp),
// so a floor-raised target honestly reports a longer timeline.
export function computeTargets({ gender, age, heightCm, weightKg, activityLevel, fitnessGoal, dietType, isPregnant, hasDiabetes, hasEatingDisorder, targetWeightKg, paceKgPerWeek }) {
  const bmr = mifflinBmr({ gender, age, heightCm, weightKg })
  const tdee = bmr == null ? null : Math.round(bmr * activityFactor(activityLevel))
  if (tdee == null) return null
  const weight = Number(weightKg)
  const bmi = bmiOf(weightKg, heightCm)
  const gate = safetyGate({ age, bmi, isPregnant, hasDiabetes, hasEatingDisorder })
  const floorKcal = calorieFloorKcal(gender)
  const warnings = []
  let calorieGoal, adjustment, goal
  const adj = goalAdjustment(fitnessGoal)
  goal = adj.goal
  // Pace the user actually chose (kg/week). Only honoured for a matching
  // direction: loss pace on a fat-loss goal, gain pace on a muscle goal.
  const rawPace = Number(paceKgPerWeek)
  const wantsPace = Number.isFinite(rawPace) && rawPace > 0 && !gate.active
    && ((goal === 'fat_loss') || (goal === 'muscle_gain'))
  const paceCap = goal === 'fat_loss' ? 1 : 0.5
  const pace = wantsPace ? Math.min(rawPace, paceCap) : null
  const paceCapped = wantsPace && rawPace > paceCap
  if (gate.active) {
    adjustment = 0
    goal = 'maintain'
    calorieGoal = Math.max(floorKcal, tdee)
    warnings.push('Your calorie target is set to maintenance — not a deficit — because of a health flag. Talk to a clinician before aiming for weight loss.')
  } else if (pace != null) {
    const kcalPerDay = Math.round((pace * KCAL_PER_KG) / 7 / 10) * 10
    adjustment = goal === 'fat_loss' ? -kcalPerDay : kcalPerDay
    const raw = Math.round((tdee + adjustment) / 10) * 10
    calorieGoal = Math.max(floorKcal, raw)
    if (paceCapped) {
      warnings.push(`A pace of ${rawPace} kg/week is faster than the safe maximum of ${paceCap} kg/week — your target uses ${paceCap} kg/week instead.`)
    }
    if (calorieGoal > raw) {
      warnings.push(`A ${Math.abs(adjustment)} kcal deficit would put you at ${raw.toLocaleString('en-GB')} kcal/day, below the ${floorKcal.toLocaleString('en-GB')} kcal/day minimum — your target is raised to the floor instead, so weight loss will be slower.`)
    }
  } else {
    adjustment = adj.adjustment
    const raw = Math.round((tdee + adjustment) / 10) * 10
    calorieGoal = Math.max(floorKcal, raw)
    if (calorieGoal > raw) {
      warnings.push(`A ${Math.abs(adjustment)} kcal deficit would put you at ${raw.toLocaleString('en-GB')} kcal/day, below the ${floorKcal.toLocaleString('en-GB')} kcal/day minimum — your target is raised to the floor instead, so weight loss will be slower.`)
    }
  }
  const macros = macroTargets({ calorieGoal, weightKg: weight, dietType })
  const impliedKgPerWeek = Math.round(((calorieGoal - tdee) * 7 / 7700) * 100) / 100
  // Explicit target weight wins; the old current × 0.9 / × 1.05 derivation
  // only runs for callers that never asked the user (coach, profile).
  const explicitTarget = Number(targetWeightKg)
  const targetWeight = (Number.isFinite(explicitTarget) && explicitTarget >= 30 && explicitTarget <= 300)
    ? Math.round(explicitTarget * 2) / 2
    : (() => {
      const ratio = gate.active ? 1 : goal === 'fat_loss' ? 0.9 : goal === 'muscle_gain' ? 1.05 : 1
      return Math.round(weight * ratio * 2) / 2
    })()
  // Weeks to target at the rate the FINAL target actually implies (after
  // floor/clamp), not the requested pace — a floor-raised target takes
  // longer, and the summary must say so.
  const weeksToTarget = (impliedKgPerWeek !== 0 && targetWeight !== weight)
    ? Math.max(1, Math.round(Math.abs(targetWeight - weight) / Math.abs(impliedKgPerWeek)))
    : null
  return {
    bmr, tdee, calorieGoal, proteinGoal: macros.proteinG, carbGoal: macros.carbsG, fatGoal: macros.fatG,
    targetWeight, goal, diet: macros.diet, adjustment,
    floorKcal, floorApplied: calorieGoal === floorKcal && !gate.active && (tdee + adjustment) < floorKcal,
    safetyGate: gate, warnings, impliedKgPerWeek,
    paceKgPerWeek: pace, paceCapped, weeksToTarget,
  }
}

// Weight forecast with a confidence band (mirrors backend forecastWeight).
// Deterministic: current weight + daily balance at 7,700 kcal/kg, rate
// capped at 1 kg/week loss / 0.5 kg/week gain. Band ±0.10/0.20/0.35 kg per
// week (high/medium/low confidence), widening with the horizon.
export const KCAL_PER_KG = 7700
const BAND_PER_WEEK = { high: 0.10, medium: 0.20, low: 0.35 }

export function forecastWeight({ currentWeightKg, dailyBalanceKcal, weeks = 4, confidence = 'low' }) {
  const w = Number(currentWeightKg)
  const bal = Number(dailyBalanceKcal)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(bal)) return null
  let kgPerWeek = (bal * 7) / KCAL_PER_KG
  let capped = false
  if (kgPerWeek < -1) { kgPerWeek = -1; capped = true }
  if (kgPerWeek > 0.5) { kgPerWeek = 0.5; capped = true }
  kgPerWeek = Math.round(kgPerWeek * 100) / 100
  const halfPerWeek = BAND_PER_WEEK[confidence] ?? BAND_PER_WEEK.low
  const points = []
  for (let week = 1; week <= weeks; week++) {
    const mid = Math.round((w + kgPerWeek * week) * 10) / 10
    const half = Math.round(halfPerWeek * week * 10) / 10
    points.push({ week, low: Math.round((mid - half) * 10) / 10, mid, high: Math.round((mid + half) * 10) / 10 })
  }
  return { currentWeightKg: w, kgPerWeek, confidence, capped, points }
}
