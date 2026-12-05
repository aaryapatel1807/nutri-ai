const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
// Turn 13: goal math lives in ONE place (utils/nutrition.js) — the coach,
// onboarding and profile all share Mifflin-St Jeor, the calorie floor,
// safety gates and diet-driven macros. Do not re-implement them here.
const {
  mifflinTdee: sharedMifflinTdee, goalAdjustment,
  computeTargets, forecastWeight, calorieFloorKcal, macroTargets,
} = require('../utils/nutrition')

// ============================================================================
// Adaptive coaching — learned TDEE, goal-based targets, daily readiness.
//
// LEARNED-TDEE ALGORITHM (MacroFactor-style energy-balance method):
//   1. Take the last 28 days of weight logs. Require >= 10 readings spanning
//      >= 14 days, otherwise the trend is noise -> insufficient_data.
//   2. Collapse to one reading per calendar day (latest wins), then fit an
//      ordinary least-squares line: weight(kg) vs days -> slope (kg/day).
//   3. Convert mass change to energy: 1 kg of body mass ~= 7700 kcal, so
//      dailyBalanceKcal = slopeKgPerDay * 7700 (negative = losing weight).
//   4. Average intake = mean of daily calorie totals over days with at least
//      one meal logged (require >= 7 such days, else intake is unreliable).
//   5. learnedTDEE = avgIntake - dailyBalanceKcal.
//      (Losing 0.5 kg/wk = -550 kcal/day balance while eating 2000 -> TDEE 2550.)
//   6. Sanity clamp: if the learned value falls outside 0.6x-1.8x of the
//      Mifflin-St Jeor formula estimate, the input data is almost certainly
//      bad (missed logs, wrong entries) -> insufficient_data with fallback.
// ============================================================================

const KCAL_PER_KG = 7700
const WINDOW_DAYS = 28
const MIN_WEIGHT_READINGS = 10
const MIN_SPAN_DAYS = 14
const MIN_INTAKE_DAYS = 7

function round2(n) { return Math.round(n * 100) / 100 }

// Ordinary least-squares slope of weight (kg) against days since first reading.
function weightTrendKgPerDay(daily) {
  const n = daily.length
  if (n < 2) return 0
  const t0 = daily[0].date.getTime()
  const xs = daily.map(e => (e.date.getTime() - t0) / 86400000)
  const ys = daily.map(e => e.weight)
  const meanX = xs.reduce((a, b) => a + b, 0) / n
  const meanY = ys.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY)
    den += (xs[i] - meanX) * (xs[i] - meanX)
  }
  return den === 0 ? 0 : num / den
}

function estimateAge(dob) {
  if (!dob) return null
  const m = String(dob).match(/(\d{4})/)
  if (!m) return null
  const age = new Date().getFullYear() - parseInt(m[1], 10)
  return age >= 10 && age <= 100 ? age : null
}

// Mifflin-St Jeor BMR x activity factor, via the shared helper in
// utils/nutrition.js (the ONLY BMR formula in the app — Profile used to
// use Harris-Benedict and disagree with the coach by ~70 kcal).
// Returns null when inputs are missing.
function mifflinTdee(user, weightKg) {
  const weight = weightKg || user.weight
  if (!weight || !user.height) return null
  const age = estimateAge(user.dob) ?? 30
  return sharedMifflinTdee({ gender: user.gender, age, heightCm: user.height, weightKg: weight, activityLevel: user.activityLevel })
}

async function getLatestWeightKg(userId, user) {
  const latest = await prisma.weightLog.findFirst({
    where: { userId },
    orderBy: { date: 'desc' },
    select: { weight: true }
  })
  return latest ? latest.weight : (user.weight || null)
}

// Core analysis shared by /tdee and /targets.
async function analyseEnergyBalance(userId, user) {
  const since = new Date()
  since.setDate(since.getDate() - WINDOW_DAYS)

  const [weights, meals] = await Promise.all([
    prisma.weightLog.findMany({
      where: { userId, date: { gte: since } },
      orderBy: { date: 'asc' },
      select: { weight: true, date: true }
    }),
    prisma.meal.findMany({
      where: { userId, date: { gte: since } },
      select: { calories: true, date: true }
    })
  ])

  const spanDays = weights.length >= 2
    ? (weights[weights.length - 1].date.getTime() - weights[0].date.getTime()) / 86400000
    : 0

  if (weights.length < MIN_WEIGHT_READINGS || spanDays < MIN_SPAN_DAYS) {
    return {
      ok: false, reason: 'insufficient_data',
      weightReadings: weights.length,
      spanDays: round2(spanDays),
      need: `Log your weight at least ${MIN_WEIGHT_READINGS} times over ${MIN_SPAN_DAYS} days`
    }
  }

  // One reading per day (latest wins) to avoid same-day duplicates skewing OLS.
  const byDay = new Map()
  for (const w of weights) byDay.set(w.date.toISOString().slice(0, 10), w)
  const daily = [...byDay.values()].sort((a, b) => a.date - b.date)

  const slopeKgPerDay = weightTrendKgPerDay(daily)
  const trendKgPerWeek = round2(slopeKgPerDay * 7)
  const dailyBalanceKcal = slopeKgPerDay * KCAL_PER_KG

  // Average intake over days with at least one logged meal.
  const intakeByDay = new Map()
  for (const m of meals) {
    const key = m.date.toISOString().slice(0, 10)
    intakeByDay.set(key, (intakeByDay.get(key) || 0) + (Number(m.calories) || 0))
  }
  // Turn 20 — days under 1,000 kcal are partial-logging days (a single
  // snack logged, a forgotten dinner), not real intake days. Counting one
  // as a full intake day dragged the learned TDEE down. They are excluded
  // from the average AND from the intake-day count.
  const MIN_INTAKE_KCAL_PER_DAY = 1000
  const lowIntakeDaysExcluded = [...intakeByDay.values()].filter(v => v < MIN_INTAKE_KCAL_PER_DAY).length
  const fullIntakeDays = [...intakeByDay.entries()].filter(([, v]) => v >= MIN_INTAKE_KCAL_PER_DAY)
  const intakeDays = fullIntakeDays.length
  if (intakeDays < MIN_INTAKE_DAYS) {
    return {
      ok: false, reason: 'insufficient_intake_data',
      weightReadings: daily.length, spanDays: round2(spanDays), intakeDays,
      lowIntakeDaysExcluded,
      need: `Log meals on at least ${MIN_INTAKE_DAYS} days in the last ${WINDOW_DAYS} (days under 1,000 kcal don't count — they look like partial logging)`
    }
  }
  const avgIntake = fullIntakeDays.reduce((a, [, v]) => a + v, 0) / intakeDays

  const latestWeightKg = await getLatestWeightKg(userId, user)
  const formulaAnchor = mifflinTdee(user, latestWeightKg)
  let learnedTDEE = Math.round(avgIntake - dailyBalanceKcal)

  // Sanity clamp against the formula estimate — protects against
  // systematically under-logged meals or bad scale entries.
  if (formulaAnchor && (learnedTDEE < formulaAnchor * 0.6 || learnedTDEE > formulaAnchor * 1.8)) {
    return {
      ok: false, reason: 'unreliable_data',
      weightReadings: daily.length, spanDays: round2(spanDays), intakeDays,
      need: 'Your weight trend and logged intake disagree — check for missed meals or scale errors'
    }
  }

  const confidence =
    (daily.length >= 20 && intakeDays >= 20) ? 'high' :
    (daily.length >= 14 && intakeDays >= 10) ? 'medium' : 'low'

  return {
    ok: true,
    learnedTDEE,
    trendKgPerWeek,
    avgIntake: Math.round(avgIntake),
    daysCovered: Math.round(spanDays),
    weightReadings: daily.length,
    intakeDays,
    lowIntakeDaysExcluded,
    confidence,
    series: daily.map(w => ({ date: w.date.toISOString().slice(0, 10), weight: round2(w.weight) }))
  }
}


// GET /api/coaching/tdee — learned TDEE from the last 28 days
router.get('/tdee', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user) return res.status(404).json({ error: 'User not found' })

    const analysis = await analyseEnergyBalance(req.userId, user)
    if (!analysis.ok) {
      const latestWeightKg = await getLatestWeightKg(req.userId, user)
      return res.status(200).json({
        status: 'insufficient_data',
        reason: analysis.reason,
        need: analysis.need,
        fallbackTDEE: mifflinTdee(user, latestWeightKg),
        estimated: true
      })
    }

    res.status(200).json({ status: 'ok', estimated: false, ...analysis })
  } catch (err) {
    console.error('Coaching TDEE error:', err.message)
    res.status(500).json({ error: 'Failed to calculate TDEE' })
  }
})

// GET /api/coaching/targets — calorie + macro targets from learned TDEE (or formula fallback).
// Turn 13: the floor, safety gate and diet split all live in computeTargets
// (utils/nutrition.js). The learned TDEE replaces the formula TDEE as the
// base when it exists, but the gate/floor/diet rules still apply on top —
// a learned TDEE never justifies a sub-floor target or a deficit for a
// gated user.
router.get('/targets', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user) return res.status(404).json({ error: 'User not found' })

    const analysis = await analyseEnergyBalance(req.userId, user)
    const latestWeightKg = await getLatestWeightKg(req.userId, user)
    const formula = computeTargets({
      gender: user.gender,
      age: estimateAge(user.dob) ?? 30,
      heightCm: user.height,
      weightKg: latestWeightKg || user.weight,
      activityLevel: user.activityLevel,
      fitnessGoal: user.fitnessGoal,
      dietType: user.dietType,
      isPregnant: user.isPregnant,
      hasDiabetes: user.hasDiabetes,
      hasEatingDisorder: user.hasEatingDisorder,
    })
    const base = analysis.ok ? analysis.learnedTDEE : (formula?.tdee ?? 2000)

    // Re-apply the gate/floor/diet rules on the learned base: same rules,
    // different starting TDEE. (computeTargets already did this for the
    // formula base; redo it here so a learned TDEE gets identical treatment.)
    let calorieTarget, adjustment, goal, safetyGate, warnings, floorApplied
    if (formula?.safetyGate?.active) {
      safetyGate = formula.safetyGate
      warnings = formula.warnings
      adjustment = 0
      goal = 'maintain'
      calorieTarget = Math.max(formula.floorKcal, base)
      floorApplied = false
    } else {
      const adj = goalAdjustment(user.fitnessGoal)
      adjustment = adj.adjustment
      goal = adj.goal
      const raw = Math.round((base + adjustment) / 10) * 10
      calorieTarget = Math.max(formula?.floorKcal ?? calorieFloorKcal(user.gender), raw)
      floorApplied = calorieTarget > raw
      warnings = floorApplied
        ? [`A ${Math.abs(adjustment)} kcal deficit would put you at ${raw.toLocaleString('en-GB')} kcal/day, below the ${(formula?.floorKcal ?? 1500).toLocaleString('en-GB')} kcal/day minimum — your target is raised to the floor instead, so weight loss will be slower.`]
        : []
      safetyGate = { active: false, reasons: [] }
    }
    // Turn 16 (P0-1) — this line used to read `macroTargets({ calorieGoal, ... })`
    // where `calorieGoal` was never declared (the variable is `calorieTarget`).
    // That ReferenceError 500'd /targets for EVERY user while /tdee, /forecast
    // and /readiness all worked — and no test ever called the route, so the
    // pure-function unit tests stayed green. Fixed to pass the computed
    // target; if the macro split ever comes back null, the page still gets
    // honest defaults instead of a 500.
    const targetWeightKg = latestWeightKg || user.weight || 70
    let macros = macroTargets({ calorieGoal: calorieTarget, weightKg: targetWeightKg, dietType: user.dietType })
    if (!macros) {
      const proteinG = Math.round(2 * targetWeightKg)
      const fatG = Math.round((0.25 * calorieTarget) / 9)
      macros = {
        proteinG, fatG,
        carbsG: Math.max(0, Math.round((calorieTarget - proteinG * 4 - fatG * 9) / 4)),
        diet: 'default',
      }
    }
    const impliedKgPerWeek = Math.round(((calorieTarget - base) * 7 / 7700) * 100) / 100

    res.status(200).json({
      calorieTarget, proteinG: macros.proteinG, carbsG: macros.carbsG, fatG: macros.fatG,
      goal, adjustment, diet: macros.diet,
      basedOn: analysis.ok ? 'learned' : 'estimate',
      confidence: analysis.ok ? analysis.confidence : null,
      tdee: base, bmr: formula?.bmr ?? null,
      floorKcal: formula?.floorKcal ?? null, floorApplied,
      safetyGate, warnings, impliedKgPerWeek,
    })
  } catch (err) {
    console.error('Coaching targets error:', err.message)
    res.status(500).json({ error: 'Failed to calculate targets' })
  }
})

// GET /api/coaching/weight-forecast — deterministic weight forecast with a
// confidence band (Turn 13). No AI, no invented data: current weight +
// (calorie target − TDEE) converted at 7,700 kcal/kg, rate capped at
// 1 kg/week loss. The band widens with the horizon and with lower
// confidence (learned TDEE = tighter than a formula estimate).
router.get('/weight-forecast', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user) return res.status(404).json({ error: 'User not found' })

    const analysis = await analyseEnergyBalance(req.userId, user)
    const latestWeightKg = await getLatestWeightKg(req.userId, user)
    const formula = computeTargets({
      gender: user.gender,
      age: estimateAge(user.dob) ?? 30,
      heightCm: user.height,
      weightKg: latestWeightKg || user.weight,
      activityLevel: user.activityLevel,
      fitnessGoal: user.fitnessGoal,
      dietType: user.dietType,
      isPregnant: user.isPregnant,
      hasDiabetes: user.hasDiabetes,
      hasEatingDisorder: user.hasEatingDisorder,
    })
    if (!formula || !latestWeightKg) {
      return res.status(200).json({
        status: 'insufficient_data',
        need: 'Add your height and weight in Profile so the coach can forecast your weight.',
      })
    }
    const base = analysis.ok ? analysis.learnedTDEE : formula.tdee
    // Same gate/floor treatment as /targets: a gated user forecasts at
    // maintenance (flat), a floored user at the floor target.
    const calorieTarget = formula.safetyGate.active
      ? Math.max(formula.floorKcal, base)
      : Math.max(formula.floorKcal, Math.round((base + formula.adjustment) / 10) * 10)
    const forecast = forecastWeight({
      currentWeightKg: latestWeightKg,
      dailyBalanceKcal: calorieTarget - base,
      weeks: 4,
      confidence: analysis.ok ? analysis.confidence : 'low',
    })
    res.status(200).json({
      status: 'ok',
      basedOn: analysis.ok ? 'learned' : 'estimate',
      confidence: analysis.ok ? analysis.confidence : 'low',
      currentWeightKg: latestWeightKg,
      calorieTarget, tdee: base,
      safetyGate: formula.safetyGate,
      // Turn 20 — say so plainly when the forecast is maintenance-only:
      // a gated profile must never be shown a weight-loss projection as if
      // it were a plan.
      gateNote: formula.safetyGate.active
        ? 'Forecast is at maintenance — no deficit is projected for this profile. Talk to a clinician before aiming for weight loss.'
        : null,
      ...forecast,
      note: 'Estimate from your calorie target vs expenditure (1 kg ≈ 7,700 kcal). The band is uncertainty, not a promise — actual weight moves with water, food and logging accuracy.',
    })
  } catch (err) {
    console.error('Coaching weight-forecast error:', err.message)
    res.status(500).json({ error: 'Failed to calculate weight forecast' })
  }
})

// ---------------------------------------------------------------------------
// Readiness score (0-100) — software-only recovery proxy, Whoop-style.
//
//   50% sleep: last night's log (within 40h). Hours scored against an 8h
//              ideal, blended with subjective quality (1-5).
//   30% recent training strain: sessions + calories in the last 48h —
//              heavy recent load lowers readiness.
//   20% soreness: self-reported 1-5 via ?soreness — ONLY when the user has
//              actually logged it today. Never defaulted.
//
// Honesty rules (fixed 3 Dec 2026 — the old formula scored a user with zero
// workouts as strain 100, which with sleep alone produced 85 'Peak'):
//   * A missing component is EXCLUDED and the remaining weights are
//     renormalised — it is never silently filled in with a neutral value.
//     In particular, zero workouts in 48h means "no strain data", not
//     "perfectly recovered".
//   * No components at all -> score null, zone null, dataQuality 'none'.
//     The frontend shows an honest "not enough data" state, never 70 'Steady'.
// ---------------------------------------------------------------------------

function readinessZone(score) {
  if (score >= 85) return 'Peak'
  if (score >= 70) return 'Primed'
  if (score >= 50) return 'Steady'
  return 'Recover'
}

const ZONE_ADVICE = {
  Peak: 'You are primed — a great day to push intensity or chase a personal best.',
  Primed: 'Good to go. Train as planned and keep fuelling well.',
  Steady: 'Solid base. Keep sessions moderate, prioritise protein and steps.',
  Recover: 'Take it easy today — light movement, extra sleep and hydrate well.'
}

// GET /api/coaching/readiness?soreness=1-5 (soreness optional — only when logged)
router.get('/readiness', authMiddleware, async (req, res) => {
  try {
    // Soreness is a LOGGED input: valid 1-5 only when the client sends it.
    // An absent/invalid value means "not logged today", never a silent 3.
    const rawSoreness = Number(req.query.soreness)
    const sorenessLogged = Number.isInteger(rawSoreness) && rawSoreness >= 1 && rawSoreness <= 5
    const soreness = sorenessLogged ? rawSoreness : null

    const now = new Date()
    const sleepCutoff = new Date(now.getTime() - 40 * 3600 * 1000)
    const strainCutoff = new Date(now.getTime() - 48 * 3600 * 1000)

    // Guarded: the SleepLog model is applied centrally; degrade gracefully until then.
    let lastSleep = null
    if (prisma.sleepLog) {
      lastSleep = await prisma.sleepLog.findFirst({
        where: { userId: req.userId, date: { gte: sleepCutoff } },
        orderBy: { date: 'desc' }
      })
    }

    const recentWorkouts = await prisma.workout.findMany({
      where: { userId: req.userId, completedAt: { gte: strainCutoff } },
      select: { calories: true }
    })

    let sleepScore = null
    if (lastSleep) {
      const hoursScore = Math.max(0, 100 - 14 * Math.abs(lastSleep.hours - 8))
      const qualityScore = lastSleep.quality * 20
      sleepScore = Math.round(0.6 * hoursScore + 0.4 * qualityScore)
    }

    // Strain only exists when the user actually trained: zero sessions in
    // 48h is "no strain data", NOT a perfect 100 that inflates the score.
    let strainScore = null
    if (recentWorkouts.length > 0) {
      const recentKcal = recentWorkouts.reduce((a, w) => a + (Number(w.calories) || 0), 0)
      strainScore = Math.max(0, Math.round(100 - (recentWorkouts.length * 15 + recentKcal / 40)))
    }

    const sorenessScore = sorenessLogged ? (6 - soreness) * 25 : null // 1 -> 100, 5 -> 25

    // Weighted mean over the components that actually exist; missing ones
    // are excluded and the weights renormalise. Nothing present -> no score.
    const parts = [
      { weight: 0.5, value: sleepScore },
      { weight: 0.3, value: strainScore },
      { weight: 0.2, value: sorenessScore },
    ].filter(p => p.value != null)
    const totalWeight = parts.reduce((a, p) => a + p.weight, 0)
    const score = totalWeight > 0
      ? Math.round(parts.reduce((a, p) => a + p.weight * p.value, 0) / totalWeight)
      : null
    const zone = score == null ? null : readinessZone(score)

    res.status(200).json({
      score, zone,
      suggestion: score == null
        ? 'Not enough data yet — log last night\'s sleep, a workout, or today\'s soreness to get your readiness score.'
        : ZONE_ADVICE[zone],
      soreness,
      sorenessLogged,
      components: {
        sleep: sleepScore,
        strain: strainScore,
        soreness: sorenessScore,
        sessionsLast48h: recentWorkouts.length
      },
      dataQuality: totalWeight === 0 ? 'none' : (lastSleep ? 'good' : 'partial')
    })
  } catch (err) {
    console.error('Coaching readiness error:', err.message)
    res.status(500).json({ error: 'Failed to calculate readiness' })
  }
})

module.exports = router
