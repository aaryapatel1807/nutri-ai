// MET-based workout energy — mirrors app/backend/utils/nutrition.js
// (metForCategory / metCalories / workoutCalories). One formula, both sides.
//
// kcal = MET × bodyweight (kg) × duration (hours), using the Compendium of
// Physical Activities (Ainsworth et al.): weight lifting vigorous 6.0,
// calisthenics vigorous 6.0, HIIT / vigorous aerobic 8.0, boxing 7.0,
// functional circuit 5.5, core / moderate calisthenics 4.0, yoga 2.5.
// This REPLACES the invented per-exercise calories in app/workout/page.jsx
// (Face Pulls 18 kcal, Deadlift 72 kcal…) and the template headers that
// did not even sum to their own exercises (Powerlifting header 450 vs
// exercises summing 534). A workout's energy is now one MET number for the
// whole session — honest about being an estimate, and it scales with the
// user's actual bodyweight and the time they actually trained.
//
// Turn 20 — session totals use SESSION-average METs, not the active MET:
// the running timer keeps going through rest, so 6.0 MET × total timer
// minutes overstated strength calories by 40–90%. metForCategory keeps
// the active values; workoutCalories (the session total) uses the
// session averages.
export const CATEGORY_METS = {
  strength: 6.0, cardio: 8.0, core: 4.0, flexibility: 2.5,
  functional: 5.5, calisthenics: 6.0, athletic: 8.0, combat: 7.0,
}
export const SESSION_METS = {
  strength: 4.0, cardio: 7.0, core: 3.5, flexibility: 2.5,
  functional: 4.5, calisthenics: 4.5, athletic: 7.0, combat: 6.0,
}

export function metForCategory(category) {
  const key = String(category || '').toLowerCase().trim()
  return CATEGORY_METS[key] ?? 5.0
}

export function sessionMetForCategory(category) {
  const key = String(category || '').toLowerCase().trim()
  return SESSION_METS[key] ?? 4.0
}

/** MET-based calories for a session. Null without weight/duration. */
export function metCalories({ met, weightKg, durationMin }) {
  const w = Number(weightKg)
  const mins = Number(durationMin)
  const m = Number(met)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(mins) || mins <= 0 || !Number.isFinite(m) || m <= 0) return null
  return Math.round(m * w * (mins / 60))
}

export function workoutCalories({ category, weightKg, durationMin }) {
  return metCalories({ met: sessionMetForCategory(category), weightKg, durationMin })
}

/** Next-weight progression: +2.5 kg on the last working weight, the
 * standard smallest jump for barbell lifts. Null without a previous PR. */
export function nextWeightKg(prevWeightKg, stepKg = 2.5) {
  const w = Number(prevWeightKg)
  if (!Number.isFinite(w) || w <= 0) return null
  return Math.round((w + stepKg) * 4) / 4
}
