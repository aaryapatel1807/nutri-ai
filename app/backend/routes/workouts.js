const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const { awardBadge, checkLegend } = require('../utils/badges')

// GET /api/workouts - get all workouts, including per-exercise detail
// (Turn 19: each exercise carries its per-set rows, so History can show
// "80 kg × 5 · 80 kg × 5" instead of one flat weight/reps).
router.get('/', authMiddleware, async (req, res) => {
  try {
    const workouts = await prisma.workout.findMany({
      where: { userId: req.userId },
      orderBy: { completedAt: 'desc' },
      include: { exercises: { include: { setRows: { orderBy: { setNumber: 'asc' } } } } },
    })
    res.json(workouts)
  } catch (err) {
    console.error('Failed to load workouts:', err.message)
    res.status(500).json({ error: 'Failed to load workouts' })
  }
})

// GET /api/workouts/stats - get workout statistics
router.get('/stats', authMiddleware, async (req, res) => {
  try {
    const total = await prisma.workout.count({ where: { userId: req.userId } })
    const thisWeek = await prisma.workout.count({
      where: {
        userId: req.userId,
        completedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
      }
    })
    const totalCalories = await prisma.workout.aggregate({
      where: { userId: req.userId },
      _sum: { calories: true }
    })
    res.json({
      totalWorkouts: total,
      thisWeek,
      totalCaloriesBurned: totalCalories._sum.calories || 0
    })
  } catch (err) {
    console.error('Failed to load workout stats:', err.message)
    res.status(500).json({ error: 'Failed to load workout stats' })
  }
})

// Validation: duration/calories must be non-negative numbers when supplied.
// A negative duration is objectively impossible — reject it with 400 rather
// than storing it silently (testing 2026-10-03: duration -30 was accepted).
// Returns { value } on success, { error } on invalid input, or undefined when
// the field was not provided at all (caller keeps its own default).
function parseWorkoutNumber(value, field) {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0)
    return { error: `${field} must be a non-negative number` }
  return { value: Math.floor(n) }
}

// Validate one exercise entry: name required; sets/reps non-negative ints;
// weight non-negative number. Returns { value } or { error }.
//
// Turn 19 (P0-4) — per-set form: `sets` may ALSO be an array of
// { weight, reps } rows (one per set actually lifted). Then the result
// carries a separate `setRows` array (never inside `value`, so the legacy
// deepEqual tests keep passing): the stored exercise row summarises it as
// sets = logged set count, weight = best set, reps = reps at the best set.
// The legacy flat form ({ sets: 4, reps: 8, weight: 80 }) is unchanged.
function parseWorkoutExercise(ex, i) {
  if (!ex || typeof ex !== 'object') return { error: `exercises[${i}] must be an object` }
  if (!ex.name || typeof ex.name !== 'string') return { error: `exercises[${i}].name is required` }
  const out = { name: ex.name.trim() }
  if (Array.isArray(ex.sets)) {
    if (ex.sets.length === 0) return { error: `exercises[${i}].sets must not be empty` }
    if (ex.sets.length > 20) return { error: `exercises[${i}].sets: at most 20 sets per exercise` }
    const setRows = []
    for (let s = 0; s < ex.sets.length; s++) {
      const row = ex.sets[s]
      if (!row || typeof row !== 'object') return { error: `exercises[${i}].sets[${s}] must be an object` }
      let weight = null
      let reps = null
      if (row.weight !== undefined && row.weight !== null && row.weight !== '') {
        const w = Number(row.weight)
        if (!Number.isFinite(w) || w < 0) return { error: `exercises[${i}].sets[${s}].weight must be a non-negative number` }
        weight = w
      }
      if (row.reps !== undefined && row.reps !== null && row.reps !== '') {
        const r = Number(row.reps)
        if (!Number.isFinite(r) || r < 0) return { error: `exercises[${i}].sets[${s}].reps must be a non-negative number` }
        reps = Math.floor(r)
      }
      if (weight == null && reps == null) return { error: `exercises[${i}].sets[${s}] needs a weight or reps` }
      setRows.push({ setNumber: s + 1, weight, reps })
    }
    out.sets = setRows.length
    const best = setRows.reduce((b, r) => ((r.weight ?? -1) > (b.weight ?? -1) ? r : b), setRows[0])
    if (best.weight != null) out.weight = best.weight
    if (best.reps != null) out.reps = best.reps
    return { value: out, setRows }
  }
  for (const [field, intOnly] of [['sets', true], ['reps', true], ['duration', true], ['calories', true]]) {
    if (ex[field] === undefined || ex[field] === null || ex[field] === '') continue
    const n = Number(ex[field])
    if (!Number.isFinite(n) || n < 0) return { error: `exercises[${i}].${field} must be a non-negative number` }
    out[field] = intOnly ? Math.floor(n) : n
  }
  if (ex.weight !== undefined && ex.weight !== null && ex.weight !== '') {
    const w = Number(ex.weight)
    if (!Number.isFinite(w) || w < 0) return { error: `exercises[${i}].weight must be a non-negative number` }
    out.weight = w
  }
  return { value: out }
}

// Validate an exercises array for POST/PUT. Returns { rows, setRowsByIndex }
// or { error }. `rows` are the WorkoutExercise create-data; `setRowsByIndex`
// maps the exercise index to its per-set rows (empty when the legacy flat
// form was sent).
function parseExerciseList(exercises) {
  if (exercises === undefined) return { rows: null, setRowsByIndex: {} }
  if (!Array.isArray(exercises)) return { error: 'exercises must be an array' }
  if (exercises.length > 100) return { error: 'At most 100 exercises per workout' }
  const rows = []
  const setRowsByIndex = {}
  for (let i = 0; i < exercises.length; i++) {
    const parsed = parseWorkoutExercise(exercises[i], i)
    if (parsed.error) return { error: parsed.error }
    rows.push(parsed.value)
    if (parsed.setRows) setRowsByIndex[i] = parsed.setRows
  }
  return { rows, setRowsByIndex }
}

// Turn 19 — build the nested `sets` create-data for an exercise row.
// Returns undefined on a client generated before the WorkoutSet model
// (stale local dev server): the exercise row still saves, the per-set
// detail is skipped and the gap is logged instead of 500ing. Production
// regenerates the client in vercel-build, so this only ever fires locally.
function nestedSetRows(setRows) {
  if (!setRows || !setRows.length) return undefined
  if (!prisma.workoutSet) {
    console.warn('WorkoutSet model missing from Prisma client — per-set rows skipped; regenerate the client')
    return undefined
  }
  return { create: setRows }
}

// POST /api/workouts - log completed workout, including per-exercise detail
// (sets/reps/weight) as WorkoutExercise rows so history survives device changes.
// Turn 20 — field aliases: older clients send `type` (not `category`) and
// `caloriesBurned` (not `calories`). Both used to be silently IGNORED —
// the workout saved with the default category and 0 kcal. They are now
// accepted as aliases (explicit `category`/`calories` still win).
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name, duration, calories, caloriesBurned, category, type, difficulty, exercises } = req.body

    const dur = parseWorkoutNumber(duration, 'duration')
    if (dur && dur.error) return res.status(400).json({ error: dur.error })
    const cal = parseWorkoutNumber(calories ?? caloriesBurned, 'calories')
    if (cal && cal.error) return res.status(400).json({ error: cal.error })

    let exerciseRows = []
    let setRowsByIndex = {}
    if (exercises !== undefined) {
      const parsed = parseExerciseList(exercises)
      if (parsed.error) return res.status(400).json({ error: parsed.error })
      exerciseRows = parsed.rows
      setRowsByIndex = parsed.setRowsByIndex
    }

    const workout = await prisma.workout.create({
      data: {
        userId:     req.userId,
        name:       name || 'Workout',
        duration:   dur ? dur.value : 0,
        calories:   cal ? cal.value : 0,
        category:   category || type || 'Strength',
        difficulty: difficulty || 'Intermediate',
        exercises: exerciseRows.length ? {
          create: exerciseRows.map((row, i) => {
            const nested = nestedSetRows(setRowsByIndex[i])
            return nested ? { ...row, setRows: nested } : row
          }),
        } : undefined,
      },
      include: { exercises: { include: { setRows: { orderBy: { setNumber: 'asc' } } } } },
    })

    // Real unlock triggers (previously only First Bite, on meals, had any).
    try {
      const count = await prisma.workout.count({ where: { userId: req.userId } })
      if (count >= 1) await awardBadge(req.userId, 'First Rep')
      if (count >= 100) await awardBadge(req.userId, 'Century Club')
      await checkLegend(req.userId)
    } catch (e) {
      console.error('Workout badge check error:', e.message)
    }

    res.status(201).json(workout)
  } catch (err) {
    console.error('Create workout error:', err.message)
    res.status(500).json({ error: 'Failed to log workout' })
  }
})

// PUT /api/workouts/:id - update a workout. Header fields (name/duration/
// calories/category/difficulty) update in place; when `exercises` is
// supplied, the per-exercise detail is REPLACED wholesale (old rows are
// deleted — cascade takes their set rows — and the new list is created).
// This is what the History view's Edit wires to. Validation is the same
// as POST, including the per-set form.
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const { name, duration, calories, category, difficulty, exercises } = req.body
    const existing = await prisma.workout.findFirst({
      where: { id: req.params.id, userId: req.userId }
    })
    if (!existing) return res.status(404).json({ error: 'Workout not found' })

    const data = {}
    if (name) data.name = name
    if (category) data.category = category
    if (difficulty) data.difficulty = difficulty
    const dur = parseWorkoutNumber(duration, 'duration')
    if (dur && dur.error) return res.status(400).json({ error: dur.error })
    if (dur) data.duration = dur.value
    const cal = parseWorkoutNumber(calories, 'calories')
    if (cal && cal.error) return res.status(400).json({ error: cal.error })
    if (cal) data.calories = cal.value

    let exerciseRows = null
    let setRowsByIndex = {}
    if (exercises !== undefined) {
      const parsed = parseExerciseList(exercises)
      if (parsed.error) return res.status(400).json({ error: parsed.error })
      exerciseRows = parsed.rows
      setRowsByIndex = parsed.setRowsByIndex
    }

    // One nested update is atomic by itself: deleteMany + create runs in a
    // single transaction, so a failed exercise list can never leave the
    // workout half-replaced.
    const updateData = { ...data }
    if (exerciseRows !== null) {
      updateData.exercises = {
        deleteMany: {},
        create: exerciseRows.map((row, i) => {
          const nested = nestedSetRows(setRowsByIndex[i])
          return nested ? { ...row, setRows: nested } : row
        }),
      }
    }

    const workout = await prisma.workout.update({
      where: { id: req.params.id },
      data: updateData,
      include: { exercises: { include: { setRows: { orderBy: { setNumber: 'asc' } } } } },
    })
    res.json(workout)
  } catch (err) {
    console.error('Failed to update workout:', err.message)
    res.status(500).json({ error: 'Failed to update workout' })
  }
})

// DELETE /api/workouts/:id - delete a workout
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await prisma.workout.findFirst({
      where: { id: req.params.id, userId: req.userId }
    })
    if (!existing) return res.status(404).json({ error: 'Workout not found' })

    await prisma.workout.delete({ where: { id: req.params.id } })
    res.json({ success: true })
  } catch (err) {
    console.error('Failed to delete workout:', err.message)
    res.status(500).json({ error: 'Failed to delete workout' })
  }
})

// POST /api/workouts/:id/complete - mark as complete (no-op, already saved as completed)
router.post('/:id/complete', authMiddleware, async (req, res) => {
  try {
    const workout = await prisma.workout.findFirst({
      where: { id: req.params.id, userId: req.userId }
    })
    if (!workout) return res.status(404).json({ error: 'Workout not found' })
    res.json({ success: true, workout })
  } catch (err) {
    console.error('Failed to complete workout:', err.message)
    res.status(500).json({ error: 'Failed to complete workout' })
  }
})

// ─── Personal records — server-side, so PRs agree across devices ──────────
// Turn 13: PRs used to live ONLY in localStorage (nutriai_prs_v1), so a
// phone and a laptop disagreed. These endpoints store the best Epley 1RM
// per exercise in PersonalRecord (one row per user+exercise, upserted).
// The client still keeps localStorage as an offline fallback and merges
// on load (server wins on conflict — it is the shared copy).
// Epley 1RM = weight × (1 + reps/30), rounded to the nearest 0.5 kg.

// GET /api/workouts/prs — all of the user's PRs, best first
router.get('/prs', authMiddleware, async (req, res) => {
  try {
    if (!prisma.personalRecord) return res.json([])
    const prs = await prisma.personalRecord.findMany({
      where: { userId: req.userId },
      orderBy: { oneRM: 'desc' },
    })
    res.json(prs)
  } catch (err) {
    console.error('Failed to load PRs:', err.message)
    res.status(500).json({ error: 'Failed to load personal records' })
  }
})

// POST /api/workouts/prs — record a PR (upsert: only keeps the best 1RM)
router.post('/prs', authMiddleware, async (req, res) => {
  try {
    const { exercise, weight, reps } = req.body || {}
    if (!exercise || typeof exercise !== 'string' || !exercise.trim())
      return res.status(400).json({ error: 'exercise is required' })
    const w = Number(weight)
    const r = Number(reps)
    if (!Number.isFinite(w) || w <= 0 || w > 1000)
      return res.status(400).json({ error: 'weight must be a positive number (kg, max 1000)' })
    if (!Number.isInteger(r) || r < 1 || r > 100)
      return res.status(400).json({ error: 'reps must be an integer between 1 and 100' })
    if (!prisma.personalRecord)
      return res.status(503).json({ error: 'Personal records are not available yet — please try again after the next deploy' })
    const oneRM = Math.round(w * (1 + r / 30) * 2) / 2
    const name = exercise.trim()
    const existing = await prisma.personalRecord.findUnique({
      where: { userId_exercise: { userId: req.userId, exercise: name } },
    })
    if (existing && existing.oneRM >= oneRM) {
      return res.status(200).json({ ...existing, improved: false })
    }
    const pr = await prisma.personalRecord.upsert({
      where: { userId_exercise: { userId: req.userId, exercise: name } },
      update: { weight: w, reps: r, oneRM, date: new Date() },
      create: { userId: req.userId, exercise: name, weight: w, reps: r, oneRM },
    })
    res.status(201).json({ ...pr, improved: true })
  } catch (err) {
    console.error('Failed to save PR:', err.message)
    res.status(500).json({ error: 'Failed to save personal record' })
  }
})

module.exports = router
// Test hooks (do not affect use as Express middleware).
module.exports.parseWorkoutExercise = parseWorkoutExercise
module.exports.parseWorkoutNumber = parseWorkoutNumber
