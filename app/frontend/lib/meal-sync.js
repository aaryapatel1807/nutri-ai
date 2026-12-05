// Turn 21 — pure helpers for meal create/delete synchronisation.
//
// The duplicate-logging and auto-rollback bugs both came from the same
// root: mutations with no identity and no in-flight coordination.
//   * addFood fired one POST per click with no lock and no idempotency key,
//     so a double-click logged the same meal twice (three times, …).
//   * removeFood removed by INDEX, and treated ANY delete error —
//     including 404 "already deleted" — as a failure, silently restoring
//     an entry the server had already deleted.
//
// These helpers are pure (no React, no network) so they are unit-tested
// in lib/meal-sync.test.js; the pages use them plus an in-flight lock.

export function newIdempotencyKey() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch { /* fall through */ }
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

// One key per *intended* submission. Retrying the same submission (same
// payload signature) after a lost/failed response reuses its key, so a
// first request that actually landed server-side is replayed instead of
// duplicated. A different payload gets a fresh key — logging the same food
// again on purpose is still a separate entry.
export function nextIdempotencyKey(prev, signature) {
  if (prev && prev.signature === signature && prev.key) return prev
  return { key: newIdempotencyKey(), signature }
}

// Append a saved meal, but never twice: a late duplicate response for an
// id that is already in the list is ignored (out-of-order responses).
export function appendMealOnce(list, meal) {
  if (!meal || meal.id == null) return [...list, meal]
  if (list.some((m) => m.id === meal.id)) return list
  return [...list, meal]
}

// Remove exactly one entry, by its stable backend id — never by index or
// by name (duplicate names made the old index/name lookup delete the
// wrong row). Returns the new list, the removed entry and its index (so a
// genuine failure can put it back in the same place).
export function removeMealById(list, id) {
  const index = list.findIndex((m) => m.id === id)
  if (index === -1) return { list, removed: null, index: -1 }
  const removed = list[index]
  return { list: [...list.slice(0, index), ...list.slice(index + 1)], removed, index }
}

// Put a removed entry back at its old position (genuine delete failure
// only). A no-op when the id is already present — a late restore must
// never duplicate a row that is already in the list.
export function reinsertMeal(list, meal, index) {
  if (!meal || list.some((m) => m.id === meal.id)) return list
  const at = Math.max(0, Math.min(Number.isFinite(index) ? index : list.length, list.length))
  return [...list.slice(0, at), meal, ...list.slice(at)]
}

// A delete that answers 404 means the entry is already gone server-side
// (repeat delete / retried request) — that is a success, not a failure.
// Treating it as a failure is what silently restored deleted entries.
export function isAlreadyDeletedError(err) {
  return err?.response?.status === 404 || err?.status === 404
}

// One authoritative goal comparison for every tip/banner in the app.
// `goal` is the user's saved calorieGoal (null = not onboarded: no
// under/over to report). `calories` is today's total from the same
// /api/meals/today response the totals come from — never a hardcoded
// 2000 and never a snapshot from page load.
export function tipForGoal(calories, goal) {
  if (goal == null || !Number.isFinite(goal) || goal <= 0) {
    return { status: 'nogoal', diff: null, text: 'Log your first meal to get personalized tips!' }
  }
  const cal = Math.round(Number(calories) || 0)
  const diff = goal - cal
  if (diff > 300) return { status: 'under', diff, text: `You're ${diff} kcal under goal. Consider a healthy snack!` }
  if (diff < -200) return { status: 'over', diff, text: `You're ${Math.abs(diff)} kcal over goal. Stay active!` }
  if (diff === 0) return { status: 'equal', diff, text: 'Daily calorie goal reached exactly — nice work.' }
  return { status: 'ontrack', diff, text: "Great job! You're on track with your calorie goal." }
}
