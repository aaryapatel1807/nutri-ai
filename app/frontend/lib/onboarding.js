// Turn 14 — onboarding enforcement, shared by the guard and the tests.
// Onboarding is complete when the backend profile has the three inputs
// every target depends on: height, weight and a fitness goal. Anything
// else (calorieGoal, targetWeight, pace) is derived from those + saved
// by onboarding itself, so missing goals alone must NOT re-trigger it —
// a user mid-profile-edit with a null goal is onboarded, not lost.

export function needsOnboarding(user) {
  if (!user) return false
  // Demo accounts are a tour, not a real user — they ship pre-onboarded.
  if (user.isDemo) return false
  const email = String(user.email || '')
  if (/^demo(\+[^@]*)?@nutriai\.app$/i.test(email)) return false
  if (user.name === 'Demo Guest') return false
  return !user.height || !user.weight || !user.fitnessGoal
}

// Routes the guard must NEVER redirect away from: the public landing +
// auth, the onboarding flow itself, and the legal/help pages. Every other
// /app route is an app route and gets the guard.
export const PUBLIC_PATHS = [
  '/',
 '/login',
  '/onboarding',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/privacy',
  '/terms',
  '/help',
  '/careers',
  '/certificates',
]

export function isPublicPath(pathname) {
  const p = String(pathname || '').replace(/\/$/, '') || '/'
  return PUBLIC_PATHS.includes(p)
}
