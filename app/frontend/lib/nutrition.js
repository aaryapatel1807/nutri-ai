// Shared nutrition math — mirrors the backend coaching route exactly
// (app/backend/routes/coaching.js: mifflinTdee + goalAdjustment + targets),
// so onboarding, dashboard and coach can never disagree about a goal again.
// A single source of truth here; do not re-implement these numbers elsewhere.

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

// Mifflin-St Jeor BMR x activity factor. Returns null without weight+height.
export function mifflinTdee({ gender, age, heightCm, weightKg, activityLevel }) {
  const weight = Number(weightKg)
  const height = Number(heightCm)
  const ageNum = Number(age)
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(height) || height <= 0) return null
  const female = String(gender || '').toLowerCase().startsWith('f')
  const bmr = 10 * weight + 6.25 * height - 5 * (Number.isFinite(ageNum) ? ageNum : 30) + (female ? -161 : 5)
  return Math.round(bmr * activityFactor(activityLevel))
}

export function goalAdjustment(fitnessGoal) {
  const g = String(fitnessGoal || '').toLowerCase()
  if (/(loss|lose|cut|fat|slim|shred)/.test(g)) return { adjustment: -500, goal: 'fat_loss' }
  if (/(muscle|gain|bulk|build)/.test(g)) return { adjustment: 250, goal: 'muscle_gain' }
  return { adjustment: 0, goal: 'maintain' }
}

// Full personalised targets from onboarding inputs. Returns null when the
// inputs cannot support a real calculation (caller must not fall back to 2000).
export function computeTargets({ gender, age, heightCm, weightKg, activityLevel, fitnessGoal }) {
  const tdee = mifflinTdee({ gender, age, heightCm, weightKg, activityLevel })
  if (tdee == null) return null
  const { adjustment, goal } = goalAdjustment(fitnessGoal)
  const calorieGoal = Math.round((tdee + adjustment) / 10) * 10
  const weight = Number(weightKg)
  const proteinGoal = Math.round(2 * weight) // 2 g/kg
  const fatGoal = Math.round((0.25 * calorieGoal) / 9) // 25% of calories from fat
  const carbGoal = Math.max(0, Math.round((calorieGoal - proteinGoal * 4 - fatGoal * 9) / 4))
  // Sensible default target weight: -10% for fat loss, +5% for muscle gain,
  // hold steady otherwise. The user can change it in Profile.
  const ratio = goal === 'fat_loss' ? 0.9 : goal === 'muscle_gain' ? 1.05 : 1
  const targetWeight = Math.round(weight * ratio * 2) / 2
  return { tdee, calorieGoal, proteinGoal, carbGoal, fatGoal, targetWeight, goal }
}
