// Backend route tests for Turn 19 (P0-4) — run with: node --test test/
//
// The workout log was not a log: no History view, a hardcoded Weekly Plan
// (Mon–Wed 'done' for everyone), two disagreeing streaks (dashboard counted
// meal dates only, the workout page counted workouts), one flat weight/reps
// per exercise instead of per-set logging, and no auth guard. These tests
// boot the real workouts + stats routers with a stubbed Prisma client and
// real signed JWTs, and hit the routes over HTTP.
//
// No DB, no network: DATABASE_URL is a dummy (Prisma only validates the
// format at construction; $connect fails and is caught+logged by
// prisma.config). Every Prisma call the handlers make is stubbed below.

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-please-change'
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/testdb'

const { prisma } = require('../prisma.config')

const USER_ID = 'u-demo'
const OTHER_ID = 'u-other'

// The generated client on this VM predates the WorkoutSet model, so the
// route's `prisma.workoutSet` presence check would skip set writes. Give
// the stub a workoutSet object — production regenerates the client in
// vercel-build, where the model exists.
prisma.workoutSet = prisma.workoutSet || {}

let capturedCreate
let capturedUpdate

function stubPrisma({
  workouts = [],
  mealDates = [],
  workoutDates = [],
  existing = null,
  workoutCount = 1,
} = {}) {
  capturedCreate = null
  capturedUpdate = null
  prisma.user.findUnique = async () => ({ id: USER_ID, createdAt: new Date(), calorieGoal: 2000, proteinGoal: 150, carbGoal: 220, fatGoal: 65 })
  prisma.meal.count = async () => mealDates.length
  prisma.meal.findMany = async () => mealDates.map((d) => ({ date: d }))
  prisma.workout.count = async () => workoutCount
  // One stub serves two routes: GET /api/workouts wants the session list,
  // GET /api/stats wants { completedAt } rows. The stats tests pass
  // workoutDates; the history test passes workouts.
  prisma.workout.findMany = async () => (workoutDates.length
    ? workoutDates.map((d) => ({ completedAt: d }))
    : workouts)
  prisma.workout.findFirst = async () => existing
  prisma.workout.create = async ({ data }) => {
    capturedCreate = data
    return { id: 'w-new', ...data, completedAt: new Date(), createdAt: new Date(), exercises: [] }
  }
  prisma.workout.update = async ({ data }) => {
    capturedUpdate = data
    return { id: 'w-1', ...data, exercises: [] }
  }
  prisma.workout.delete = async () => ({})
  prisma.userBadge.count = async () => 0
  prisma.badge = prisma.badge || {}
  prisma.badge.findFirst = async () => null
  prisma.badge.count = async () => 0
  prisma.userBadge.upsert = async () => ({})
}

let server
let base

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/workouts', require('../routes/workouts'))
  app.use('/api/stats', require('../routes/stats'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

function authed(userId = USER_ID) {
  const token = jwt.sign({ userId }, process.env.JWT_SECRET, { algorithm: 'HS256' })
  return { Authorization: `Bearer ${token}` }
}

const day = (n) => new Date(Date.now() - n * 86400000)

describe('POST /api/workouts (Turn 19: per-set logging)', () => {
  it('stores per-set rows and summarises the exercise from the best set', async () => {
    stubPrisma({})
    const res = await fetch(`${base}/api/workouts`, {
      method: 'POST', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Upper Body Strength', duration: 45, calories: 300, category: 'Strength',
        exercises: [{ name: 'Bench Press', sets: [{ weight: 80, reps: 5 }, { weight: 80, reps: 5 }, { weight: 75, reps: 6 }] }],
      }),
    })
    if (res.status !== 201) assert.fail(`expected 201, got ${res.status}: ${await res.text()}`)
    const ex = capturedCreate.exercises.create[0]
    assert.equal(ex.name, 'Bench Press')
    assert.equal(ex.sets, 3)
    assert.equal(ex.weight, 80)
    assert.equal(ex.reps, 5)
    assert.deepEqual(ex.setRows.create.map((r) => [r.setNumber, r.weight, r.reps]), [[1, 80, 5], [2, 80, 5], [3, 75, 6]])
  })

  it('still accepts the legacy flat form (no set rows)', async () => {
    stubPrisma({})
    const res = await fetch(`${base}/api/workouts`, {
      method: 'POST', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Yoga Flow', duration: 30, calories: 120, category: 'Flexibility',
        exercises: [{ name: 'Plank', sets: 3, reps: 10 }],
      }),
    })
    if (res.status !== 201) assert.fail(`expected 201, got ${res.status}: ${await res.text()}`)
    const ex = capturedCreate.exercises.create[0]
    assert.deepEqual(ex, { name: 'Plank', sets: 3, reps: 10 })
    assert.equal(ex.setRows, undefined)
  })

  it('rejects a negative set weight with 400', async () => {
    stubPrisma({})
    const res = await fetch(`${base}/api/workouts`, {
      method: 'POST', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad', duration: 10, calories: 50,
        exercises: [{ name: 'Squat', sets: [{ weight: -5, reps: 5 }] }],
      }),
    })
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /weight/)
  })
})

describe('PUT /api/workouts/:id (Turn 19: History edit)', () => {
  it('replaces the exercise detail, including per-set rows', async () => {
    stubPrisma({ existing: { id: 'w-1', userId: USER_ID, name: 'Old' } })
    const res = await fetch(`${base}/api/workouts/w-1`, {
      method: 'PUT', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Upper Body Strength',
        exercises: [{ name: 'Bench Press', sets: [{ weight: 82.5, reps: 5 }, { weight: 82.5, reps: 4 }] }],
      }),
    })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.equal(capturedUpdate.name, 'Upper Body Strength')
    assert.deepEqual(Object.keys(capturedUpdate.exercises.deleteMany), [])
    assert.equal(capturedUpdate.exercises.create[0].setRows.create.length, 2)
    assert.equal(capturedUpdate.exercises.create[0].weight, 82.5)
  })

  it('header-only updates leave the exercises untouched', async () => {
    stubPrisma({ existing: { id: 'w-1', userId: USER_ID, name: 'Old' } })
    const res = await fetch(`${base}/api/workouts/w-1`, {
      method: 'PUT', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ duration: 50 }),
    })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.equal(capturedUpdate.duration, 50)
    assert.equal(capturedUpdate.exercises, undefined)
  })

  it('returns 404 for another user’s workout', async () => {
    stubPrisma({ existing: null })
    const res = await fetch(`${base}/api/workouts/w-1`, {
      method: 'PUT', headers: { ...authed(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Nope' }),
    })
    assert.equal(res.status, 404)
  })
})

describe('GET /api/workouts (Turn 19: History reads per-set rows)', () => {
  it('returns sessions with exercises and their set rows', async () => {
    stubPrisma({
      workouts: [{
        id: 'w-1', name: 'Upper Body Strength', duration: 45, calories: 300,
        completedAt: day(0), exercises: [
          { id: 'e-1', name: 'Bench Press', sets: 3, reps: 5, weight: 80, setRows: [
            { setNumber: 1, weight: 80, reps: 5 }, { setNumber: 2, weight: 80, reps: 5 },
          ] },
        ],
      }],
    })
    const res = await fetch(`${base}/api/workouts`, { headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    const body = await res.json()
    assert.equal(body[0].exercises[0].setRows.length, 2)
  })
})

describe('GET /api/stats (Turn 19: one streak — meals OR workouts)', () => {
  it('counts a workout-only day toward the streak', async () => {
    // Meals today + yesterday, workout-only days 2 and 3 days ago:
    // the old meal-only streak was 2; the union streak is 4.
    stubPrisma({ mealDates: [day(0), day(1)], workoutDates: [day(2), day(3)] })
    const res = await fetch(`${base}/api/stats`, { headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.equal((await res.json()).streak, 4)
  })

  it('breaks the streak on a day with neither a meal nor a workout', async () => {
    stubPrisma({ mealDates: [day(0)], workoutDates: [day(5)] })
    const res = await fetch(`${base}/api/stats`, { headers: authed() })
    assert.equal((await res.json()).streak, 1)
  })
})
