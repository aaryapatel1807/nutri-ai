// ---------------------------------------------------------------------------
// Shared sane bounds for user-supplied health/community inputs (Turn 11).
//
// These are the server-side source of truth. Frontend forms mirror them for
// instant feedback, but the backend is what stops a bad value poisoning
// TDEE / readiness / forecast (e.g. a 999999 kg weigh-in) or bloating the
// community feed (e.g. a 1 MB post). Keep the numbers here and import them
// from the routes — never re-type a bound in a route handler.
// ---------------------------------------------------------------------------

const WEIGHT_MIN_KG = 30
const WEIGHT_MAX_KG = 300

// One water log entry: a glass (250 ml) up to a large bottle (5 L).
const WATER_ENTRY_MIN_ML = 10
const WATER_ENTRY_MAX_ML = 5000
// …and no more than 20 L in a single day, however many entries are logged.
const WATER_DAILY_MAX_ML = 20000

// Community posts: 280 chars, matching the composer UI.
const POST_MAX_LENGTH = 280
// No per-user like tracking exists in the schema (no Like table), so the
// same user can kudos repeatedly — the total cap at least bounds the count.
const POST_MAX_LIKES = 10000

// Profile targets (PUT /api/auth/profile)
const WATER_GOAL_MIN_L = 0.1
const WATER_GOAL_MAX_L = 10

function _num(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

// Returns { value } on success or { error } on failure.
function validateWeight(weight) {
  const kg = _num(weight)
  if (kg === null)
    return { error: 'weight must be a number (kg)' }
  if (kg < WEIGHT_MIN_KG || kg > WEIGHT_MAX_KG)
    return { error: `weight must be between ${WEIGHT_MIN_KG} and ${WEIGHT_MAX_KG} kg` }
  return { value: kg }
}

function validateWaterAmountMl(amountMl) {
  const ml = _num(amountMl)
  if (ml === null)
    return { error: 'amountMl must be a number' }
  if (!Number.isInteger(Math.round(ml)) || ml <= 0)
    return { error: 'amountMl must be a positive number' }
  if (ml < WATER_ENTRY_MIN_ML || ml > WATER_ENTRY_MAX_ML)
    return { error: `amountMl must be between ${WATER_ENTRY_MIN_ML} and ${WATER_ENTRY_MAX_ML} ml per entry` }
  return { value: Math.round(ml) }
}

function validatePostContent(content) {
  if (typeof content !== 'string' || !content.trim())
    return { error: 'Content is required' }
  const text = content.trim()
  if (text.length > POST_MAX_LENGTH)
    return { error: `Post must be ${POST_MAX_LENGTH} characters or fewer` }
  return { value: text }
}

module.exports = {
  WEIGHT_MIN_KG,
  WEIGHT_MAX_KG,
  WATER_ENTRY_MIN_ML,
  WATER_ENTRY_MAX_ML,
  WATER_DAILY_MAX_ML,
  POST_MAX_LENGTH,
  POST_MAX_LIKES,
  WATER_GOAL_MIN_L,
  WATER_GOAL_MAX_L,
  validateWeight,
  validateWaterAmountMl,
  validatePostContent,
}
