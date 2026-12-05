// ─── Pure nutrition helpers ─────────────────────────────────────────────────
// Zero-dependency, DB-free functions used by the meals routes. Extracted so the
// math/validation is unit-testable without Prisma. Semantics intentionally
// match the historical route behavior (parseFloat(x) || 0, 'Unknown' default).

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack']

// Sanity caps: a single meal above these is certainly a data-entry error.
const CAPS = { calories: 20000, protein: 2000, carbs: 2000, fat: 2000 }

// Strict numeric check for meal fields: blank/absent → 0 (not an error —
// the logger sends '' for untouched macro fields), but a present value
// must be a finite number, ≥ 0 and ≤ the cap. Turn 20: -5 kcal used to be
// stored as 0 and 999999 as 20,000 — silent clamping hid data-entry errors
// and made the log lie. Now they are 400s, like weight validation.
function strictMealNum(v, cap, field) {
  if (v === undefined || v === null || v === '') return { value: 0 }
  const n = Number(v)
  if (!Number.isFinite(n)) return { error: `${field} must be a number` }
  if (n < 0) return { error: `${field} must be a non-negative number` }
  if (n > cap) return { error: `${field} must be at most ${cap.toLocaleString('en-GB')}` }
  return { value: n }
}

const MEAL_SOURCES = ['manual', 'food-db', 'ai-recipe', 'ai-photo', 'barcode']

/**
 * Validate + normalize a meal-log request body.
 * @returns {{ error: string } | { value: { name, calories, protein, carbs, fat, mealType, date, source } }}
 */
function normalizeMealInput(body = {}) {
  const { name, calories, protein, carbs, fat, mealType, date, source } = body

  let parsedDate = new Date()
  if (date !== undefined && date !== null && date !== '') {
    parsedDate = new Date(date)
    if (isNaN(parsedDate.getTime())) return { error: 'Invalid date' }
  }

  const type = MEAL_TYPES.includes(mealType) ? mealType : 'Breakfast'

  const fields = {}
  const raw = { calories, protein, carbs, fat }
  for (const [field, cap] of [['calories', CAPS.calories], ['protein', CAPS.protein], ['carbs', CAPS.carbs], ['fat', CAPS.fat]]) {
    const r = strictMealNum(raw[field], cap, field)
    if (r.error) return { error: r.error }
    fields[field] = r.value
  }

  return {
    value: {
      name: (typeof name === 'string' && name.trim()) || 'Unknown',
      ...fields,
      mealType: type,
      date: parsedDate,
      // Turn 20 — where the numbers came from. AI entries are estimates and
      // the log tags them "(est.)"; an unknown source defaults to manual.
      source: MEAL_SOURCES.includes(source) ? source : 'manual',
    },
  }
}

/** Sum macros across an array of meal-like objects. */
function sumMacros(meals) {
  return (meals || []).reduce(
    (acc, m) => ({
      calories: acc.calories + (Number(m.calories) || 0),
      protein: acc.protein + (Number(m.protein) || 0),
      carbs: acc.carbs + (Number(m.carbs) || 0),
      fat: acc.fat + (Number(m.fat) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  )
}

/**
 * Macro calorie split as percentages (protein/carbs ×4, fat ×9 kcal/g).
 * Returns { protein, carbs, fat } summing to ~100 (0s when total is 0).
 */
function macroSplit(totals) {
  const p = (Number(totals.protein) || 0) * 4
  const c = (Number(totals.carbs) || 0) * 4
  const f = (Number(totals.fat) || 0) * 9
  const total = p + c + f
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 }
  const pct = (n) => Math.round((n / total) * 100)
  return { protein: pct(p), carbs: pct(c), fat: pct(f) }
}

// ─── Turn 13 (P0): ONE formula, calorie floor, safety gates, diet-driven ───
// ─── macros, MET workout energy, weight forecast with a confidence band. ───
// These are the single source of truth for goal math. The frontend mirrors
// them in app/frontend/lib/nutrition.js + lib/workout-energy.js (same
// constants, same formulas); keep the two in sync — the tests in
// test/coach-safety.test.js and lib/nutrition.test.js assert the same
// worked examples on both sides so a drift fails loudly.
//
// Formulas (all showable, no invented data):
//   BMR  — Mifflin-St Jeor (the standard): men 10w + 6.25h − 5a + 5,
//          women 10w + 6.25h − 5a − 161. This REPLACES the Harris-Benedict
//          formula the Profile page used to use (88.36 + 13.4w + 4.8h −
//          5.7a men / 447.6 + 9.25w + 3.1h − 4.3a women), which disagreed
//          with the coach by ~70 kcal for the same person.
//   TDEE — BMR × activity factor (1.2 / 1.375 / 1.55 / 1.725 / 1.9).
//   Floor — 1,200 kcal/day women, 1,500 men. A −500 deficit that would
//          land below the floor is clamped TO the floor, never below it.
//   1 kg body mass ≈ 7,700 kcal (same constant as coaching.js).
//   MET energy — kcal = MET × bodyweight(kg) × hours (Compendium of
//          Physical Activities, Ainsworth et al.). Per-category METs below.

const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375, lightlyactive: 1.375,
  moderate: 1.55, moderatelyactive: 1.55,
  very: 1.725, active: 1.725, veryactive: 1.725,
  extra: 1.9, extraactive: 1.9, athlete: 1.9,
}

function activityFactor(activityLevel) {
  const key = String(activityLevel || '').toLowerCase().replace(/[\s_-]/g, '')
  return ACTIVITY_FACTORS[key] ?? 1.4
}

function isFemale(gender) {
  return String(gender || '').toLowerCase().startsWith('f')
}

/** Mifflin-St Jeor BMR (kcal/day). Null without weight+height. */
function mifflinBmr({ gender, age, heightCm, weightKg }) {
  const weight = Number(weightKg)
  const height = Number(heightCm)
  const ageNum = Number(age)
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(height) || height <= 0) return null
  const a = Number.isFinite(ageNum) ? ageNum : 30
  return Math.round(10 * weight + 6.25 * height - 5 * a + (isFemale(gender) ? -161 : 5))
}

/** Mifflin-St Jeor BMR × activity factor. Null without weight+height. */
function mifflinTdee({ gender, age, heightCm, weightKg, activityLevel }) {
  const bmr = mifflinBmr({ gender, age, heightCm, weightKg })
  if (bmr == null) return null
  return Math.round(bmr * activityFactor(activityLevel))
}

function calorieFloorKcal(gender) {
  return isFemale(gender) ? 1200 : 1500
}

function bmiOf(weightKg, heightCm) {
  const w = Number(weightKg)
  const h = Number(heightCm)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) return null
  const m = h / 100
  return Math.round((w / (m * m)) * 10) / 10
}

/**
 * Safety gates — conditions under which the app must NOT prescribe an
 * aggressive deficit. Returns { active, reasons[] }; each reason is a
 * short code + human text. A gate forces maintenance calories (no
 * deficit, no surplus) and a "talk to a clinician" message.
 */
function safetyGate({ age, bmi, isPregnant, hasDiabetes, hasEatingDisorder }) {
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

// ─── Diet-driven macro splits ───────────────────────────────────────────────
// The old code gave EVERY diet the same split (protein 2 g/kg, fat 25% of
// kcal, carbs fill the rest) — so a Keto user got high-carb targets while
// the Keto meal plan itself is ~35 g carbs / ~116 g fat per day. The diet
// now selects the split:
//   keto        — carbs capped at 40 g/day, protein 2 g/kg, fat fills rest
//                 (at 1,817 kcal / 70 kg: 140 g protein, 40 g carbs,
//                 ~122 g fat — matches the Keto plan's low-carb/high-fat shape)
//   lowcarb     — carbs 20% of kcal, protein 2 g/kg, fat fills rest
//   highprotein — protein 2.2 g/kg, fat 25%, carbs fill rest
//   vegetarian / vegan / indian vegetarian — protein 1.8 g/kg (plant
//                 protein), fat 25%, carbs fill rest
//   default     — protein 2 g/kg, fat 25%, carbs fill rest (unchanged)
function normalizeDiet(dietType) {
  const d = String(dietType || '').toLowerCase().replace(/[\s_-]/g, '')
  if (d.includes('keto')) return 'keto'
  if (d.includes('lowcarb')) return 'lowcarb'
  if (d.includes('highprotein')) return 'highprotein'
  if (d.includes('vegetarian') || d === 'vegan' || d.includes('vegan')) return 'vegetarian'
  if (d.includes('paleo')) return 'paleo'
  if (d.includes('intermittent') || d === 'if') return 'intermittentfasting'
  return 'default'
}

function macroTargets({ calorieGoal, weightKg, dietType }) {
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

function goalAdjustment(fitnessGoal) {
  const g = String(fitnessGoal || '').toLowerCase()
  if (/(loss|lose|cut|fat|slim|shred)/.test(g)) return { adjustment: -500, goal: 'fat_loss' }
  if (/(muscle|gain|bulk|build)/.test(g)) return { adjustment: 250, goal: 'muscle_gain' }
  return { adjustment: 0, goal: 'maintain' }
}

/**
 * Full personalised targets from one input object. Applies, in order:
 *   1. safety gate → maintenance, no deficit/surplus, clinician message
 *   2. goal adjustment (−500 fat loss / +250 muscle gain / 0)
 *   3. calorie floor (1,200 women / 1,500 men) — clamps, never below
 *   4. diet-driven macros
 * Returns null when the inputs cannot support a real calculation.
 * impliedKgPerWeek is the loss rate the target implies (negative = loss),
 * capped in magnitude at 1 kg/week — anything faster is flagged, never prescribed.
 *
 * Turn 14 — explicit target + pace (onboarding step 6): when the caller
 * supplies targetWeightKg and paceKgPerWeek, the adjustment comes from the
 * PACE, not the goal default: 1 kg ≈ 7,700 kcal, so pace kg/week costs
 * pace × 7700 / 7 kcal/day, capped at 1 kg/week loss (1,100 kcal/day) /
 * 0.5 kg/week gain (550 kcal/day). The target weight is used as given —
 * never silently derived as current × 0.9. Without a pace, the old goal
 * defaults (−500/+250) still apply, so coach callers are unaffected.
 * weeksToTarget is derived from the IMPLIED rate (after any floor clamp),
 * so a floor-raised target honestly reports a longer timeline.
 */
function computeTargets({ gender, age, heightCm, weightKg, activityLevel, fitnessGoal, dietType, isPregnant, hasDiabetes, hasEatingDisorder, targetWeightKg, paceKgPerWeek }) {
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
    // No deficit, no surplus: maintenance at (or above) the floor.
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

// ─── MET workout energy ─────────────────────────────────────────────────────
// kcal = MET × bodyweight(kg) × duration(hours). METs are the Compendium of
// Physical Activities values for the closest activity: weight lifting
// vigorous 6.0, calisthenics vigorous 6.0, HIIT / vigorous aerobic 8.0,
// boxing / combat 7.0, functional circuit 5.5, core / moderate
// calisthenics 4.0, yoga 2.5. Unknown categories fall back to 5.0 and are
// labelled as estimates by the caller.
//
// Turn 20 — TWO MET tables, because the app measures two different things:
//   * metForCategory: the ACTIVE MET (Compendium) — energy while actually
//     moving. Use it only when the duration is active time.
//   * sessionMetForCategory: the SESSION AVERAGE. The running timer keeps
//     going through rest periods, so a session total at the active MET
//     overstates strength calories by 40–90% (round-3 review: 6.0 MET ×
//     total timer minutes incl. rest). Session totals (workoutCalories)
//     use these lower averages: strength 4.0, calisthenics 4.5, core 3.5,
//     functional 4.5, cardio 7.0, athletic 7.0, combat 6.0, flexibility
//     2.5 (continuous — no rest sets, unchanged).
const CATEGORY_METS = {
  strength: 6.0, cardio: 8.0, core: 4.0, flexibility: 2.5,
  functional: 5.5, calisthenics: 6.0, athletic: 8.0, combat: 7.0,
}
const SESSION_METS = {
  strength: 4.0, cardio: 7.0, core: 3.5, flexibility: 2.5,
  functional: 4.5, calisthenics: 4.5, athletic: 7.0, combat: 6.0,
}

function metForCategory(category) {
  const key = String(category || '').toLowerCase().trim()
  return CATEGORY_METS[key] ?? 5.0
}

function sessionMetForCategory(category) {
  const key = String(category || '').toLowerCase().trim()
  return SESSION_METS[key] ?? 4.0
}

/** MET-based calories for a session. Returns null without weight/duration. */
function metCalories({ met, weightKg, durationMin }) {
  const w = Number(weightKg)
  const mins = Number(durationMin)
  const m = Number(met)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(mins) || mins <= 0 || !Number.isFinite(m) || m <= 0) return null
  return Math.round(m * w * (mins / 60))
}

// Session total: the timer includes rest, so this uses the SESSION-average
// MET, not the active MET — and the result is an estimate (callers label it).
function workoutCalories({ category, weightKg, durationMin }) {
  return metCalories({ met: sessionMetForCategory(category), weightKg, durationMin })
}

// ─── Weight forecast with a confidence band ─────────────────────────────────
// Deterministic (no AI, no invented data): from the current weight and the
// daily energy balance (target − TDEE), 1 kg ≈ 7,700 kcal. The weekly rate
// is capped at 1 kg/week loss / 0.5 kg/week gain — a target implying more
// is flagged, never plotted as-is. The band widens with the horizon and
// with lower confidence: ±0.10 / ±0.20 / ±0.35 kg per week (high / medium /
// low), because a learned TDEE is tighter than a formula estimate.
const KCAL_PER_KG = 7700
const BAND_PER_WEEK = { high: 0.10, medium: 0.20, low: 0.35 }

function forecastWeight({ currentWeightKg, dailyBalanceKcal, weeks = 4, confidence = 'low' }) {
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

module.exports = {
  MEAL_TYPES, normalizeMealInput, sumMacros, macroSplit,
  activityFactor, mifflinBmr, mifflinTdee, calorieFloorKcal, bmiOf,
  safetyGate, normalizeDiet, macroTargets, goalAdjustment, computeTargets,
  metForCategory, sessionMetForCategory, metCalories, workoutCalories, forecastWeight, KCAL_PER_KG,
}
