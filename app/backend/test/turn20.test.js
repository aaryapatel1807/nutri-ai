// Backend route tests for Turn 20 (P0-5) — run with: node --test test/
//
// The numbers-that-lie turn: strength calories at 6.0 MET × total timer
// minutes (rest included), AI entries logged as fact, meal input clamped
// instead of rejected, learned TDEE counting a 900 kcal day as a full
// intake day, logout leaving the access token valid for 1h, and workouts
// silently dropping `type`/`caloriesBurned`. These tests boot the real
// routers with a stubbed Prisma client and real signed JWTs, and hit the
// routes over HTTP. (Session METs + meal rejection are unit-tested in
// coach-safety.test.js / nutrition.test.js; the protein warning is covered
// by the PUT /profile test here.)
//
// No DB, no network: DATABASE_URL is a dummy (Prisma only validates the
// format at construction; $connect fails and is caught+logged by
// prisma.config). Every Prisma call the handlers make is stubbed below.

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')
const crypto = require('crypto')

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-please-change'
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/testdb'

const { prisma } = require('../prisma.config')

const USER_ID = 'u-demo'
const day = (n) => new Date(Date.now() - n * 86400000)

function demoUser(overrides = {}) {
  return {
    id: USER_ID, name: 'Test', email: 'test@example.com',
    phone: null, dob: '1996-01-01', gender: 'Female', location: null,
    height: 165, weight: 55, targetWeight: 52, targetWeightPace: 0.5,
    activeMealPlanId: null, emailVerified: true,
    bodyFat: null, muscleMass: null, bmi: null,
    fitnessGoal: 'fat-loss', dietType: 'balanced', activityLevel: 'moderate',
    calorieGoal: 1608, proteinGoal: 163, carbGoal: 95, fatGoal: 69,
    waterGoal: 2.5, sleepGoal: 8,
    isPregnant: false, hasDiabetes: false, hasEatingDisorder: false,
    ...overrides,
  }
}

// Denylist backing store for the logout test.
const revoked = new Set()
let capturedWorkout
let capturedUpdate

function stubPrisma({ user = demoUser(), weights = [], meals = [] } = {}) {
  capturedWorkout = null
  capturedUpdate = null
  prisma.user.findUnique = async () => user
  prisma.user.findMany = async () => []
  prisma.user.update = async ({ data }) => {
    capturedUpdate = data
    return { ...user, ...data }
  }
  prisma.weightLog.findMany = async () => weights
  prisma.weightLog.findFirst = async () => (weights.length ? weights[weights.length - 1] : null)
  prisma.meal.findMany = async () => meals
  prisma.meal.count = async () => meals.length
  prisma.workout.count = async () => 1
  prisma.workout.create = async ({ data }) => {
    capturedWorkout = data
    return { id: 'w-new', ...data, completedAt: new Date(), createdAt: new Date() }
  }
  prisma.workout.findFirst = async () => null
  prisma.badge = prisma.badge || {}
  prisma.badge.findFirst = async () => null
  prisma.badge.count = async () => 0
  prisma.userBadge.count = async () => 0
  prisma.userBadge.upsert = async () => ({})
  prisma.refreshToken = prisma.refreshToken || {}
  prisma.refreshToken.updateMany = async () => ({ count: 0 })
  prisma.refreshToken.create = async () => ({})
  prisma.revokedToken = {
    upsert: async ({ create }) => { revoked.add(create.jtiHash); return create },
    findUnique: async ({ where }) => (revoked.has(where.jtiHash) ? { jtiHash: where.jtiHash } : null),
  }
}

let server
let base

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/auth', require('../routes/auth'))
  app.use('/api/coaching', require('../routes/coaching'))
  app.use('/api/workouts', require('../routes/workouts'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

// Fresh jti per token by default: the logout test denylists its own jti,
// and a reused jti would make every later test's token read as revoked.
function token(userId = USER_ID, jti = crypto.randomUUID()) {
  return jwt.sign({ userId, jti }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' })
}
function authed(t) {
  return { Authorization: `Bearer ${t}` }
}

describe('GET /api/coaching/tdee (Turn 20: <1000 kcal days excluded)', () => {
  it('averages intake over full days only', async () => {
    // 15 weight readings, flat 55 kg, spanning 14 days; 10 full days at
    // 2000 kcal + 3 partial days at 500 kcal. Old code averaged all 13
    // (1685); the learned TDEE must be 2000 from the full days only.
    const weights = Array.from({ length: 15 }, (_, i) => ({ weight: 55, date: day(14 - i) }))
    const meals = [
      ...Array.from({ length: 10 }, (_, i) => ({ calories: 2000, date: day(13 - i) })),
      ...[500, 500, 500].map((c, i) => ({ calories: c, date: day(i) })),
    ]
    stubPrisma({ weights, meals })
    const res = await fetch(`${base}/api/coaching/tdee`, { headers: authed(token()) })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.avgIntake, 2000)
    assert.equal(body.intakeDays, 10)
    assert.equal(body.lowIntakeDaysExcluded, 3)
    assert.equal(body.learnedTDEE, 2000)
  })
})

describe('POST /api/workouts (Turn 20: type/caloriesBurned aliases)', () => {
  it('accepts type and caloriesBurned instead of silently dropping them', async () => {
    stubPrisma({})
    const res = await fetch(`${base}/api/workouts`, {
      method: 'POST', headers: { ...authed(token()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Morning Run', duration: 30, type: 'Cardio', caloriesBurned: 250 }),
    })
    if (res.status !== 201) assert.fail(`expected 201, got ${res.status}: ${await res.text()}`)
    assert.equal(capturedWorkout.category, 'Cardio')
    assert.equal(capturedWorkout.calories, 250)
  })

  it('explicit category/calories still win over the aliases', async () => {
    stubPrisma({})
    const res = await fetch(`${base}/api/workouts`, {
      method: 'POST', headers: { ...authed(token()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lift', duration: 45, category: 'Strength', type: 'Cardio', calories: 300, caloriesBurned: 999 }),
    })
    if (res.status !== 201) assert.fail(`expected 201, got ${res.status}: ${await res.text()}`)
    assert.equal(capturedWorkout.category, 'Strength')
    assert.equal(capturedWorkout.calories, 300)
  })
})

describe('POST /api/auth/logout (Turn 20: access token actually revoked)', () => {
  it('the same access token 401s after logout', async () => {
    stubPrisma({})
    const t = token()
    const before = await fetch(`${base}/api/auth/me`, { headers: authed(t) })
    assert.equal(before.status, 200)
    const logout = await fetch(`${base}/api/auth/logout`, {
      method: 'POST', headers: { ...authed(t), 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    assert.equal(logout.status, 200)
    assert.equal(revoked.size, 1, 'the jti must be denylisted')
    const afterLogout = await fetch(`${base}/api/auth/me`, { headers: authed(t) })
    assert.equal(afterLogout.status, 401)
  })
})

describe('PUT /api/auth/profile (Turn 20: plan protein flag)', () => {
  it('warns when Fat Loss Shred protein is ~3.0 g/kg for a 55 kg user', async () => {
    stubPrisma({ user: demoUser() })
    const res = await fetch(`${base}/api/auth/profile`, {
      method: 'PUT', headers: { ...authed(token()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeMealPlanId: 2, calorieGoal: 1608, proteinGoal: 163, carbGoal: 95, fatGoal: 69 }),
    })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    const body = await res.json()
    assert.equal(body.calorieGoal, 1608)
    assert.ok(Array.isArray(body.warnings) && body.warnings.some((w) => w.includes('3.0 g/kg')), 'protein warning returned')
  })
})
