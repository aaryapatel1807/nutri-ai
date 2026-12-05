// Backend route tests for GET /api/coaching/targets — run with: node --test test/
//
// Turn 16 (P0-1) regression: /targets 500'd for EVERY user live while /tdee,
// /weight-forecast and /readiness all worked. Root cause was a single
// undeclared variable in routes/coaching.js — `macroTargets({ calorieGoal,
// ... })` where the variable is named `calorieTarget` — a ReferenceError the
// pure-function unit tests could never see, because no test ever called the
// route. These tests boot the real router with a stubbed Prisma client and a
// real signed JWT, and hit /targets over HTTP.
//
// No DB, no network: DATABASE_URL is a dummy (Prisma only validates the
// format at construction; $connect fails and is caught+logged by
// prisma.config). Every Prisma call the handler makes is stubbed below.

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')

process.env.JWT_SECRET = 'test-only-secret'
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test'

const { prisma } = require('../prisma.config')

const USER_ID = 'u-demo'

function demoUser(overrides = {}) {
  return {
    id: USER_ID, name: 'Demo Guest', email: 'demo+test@nutriai.app',
    phone: null, dob: null, gender: null, location: null,
    height: 175, weight: 70, targetWeight: 65, targetWeightPace: null,
    activeMealPlanId: null, emailVerified: true,
    bodyFat: null, muscleMass: null, bmi: null,
    fitnessGoal: 'general-health', dietType: 'balanced', activityLevel: 'moderate',
    calorieGoal: 2560, proteinGoal: 140, carbGoal: 340, fatGoal: 71,
    waterGoal: 2.5, sleepGoal: 8,
    isPregnant: false, hasDiabetes: false, hasEatingDisorder: false,
    ...overrides,
  }
}

// Stub every Prisma call the coaching handlers make. The router holds the
// same `prisma` object, so mutating its methods here stubs the route.
function stubPrisma({ user, weights = [], meals = [], latestWeight = null }) {
  prisma.user.findUnique = async () => user
  prisma.weightLog.findMany = async () => weights
  prisma.weightLog.findFirst = async () => latestWeight
  prisma.meal.findMany = async () => meals
  prisma.workout.findMany = async () => []
  prisma.sleepLog = prisma.sleepLog || {}
  prisma.sleepLog.findFirst = async () => null
}

let server
let base

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/coaching', require('../routes/coaching'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

function authed() {
  const token = jwt.sign({ userId: USER_ID }, process.env.JWT_SECRET, { algorithm: 'HS256' })
  return { Authorization: `Bearer ${token}` }
}

describe('GET /api/coaching/targets (Turn 16 regression)', () => {
  it('returns 200 with computed targets for the live demo user shape (gender/dob null, no history)', async () => {
    stubPrisma({ user: demoUser() })
    const res = await fetch(`${base}/api/coaching/targets`, { headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    const body = await res.json()
    assert.equal(body.calorieTarget, 2560)
    assert.equal(body.proteinG, 140)
    assert.equal(body.carbsG, 340)
    assert.equal(body.fatG, 71)
    assert.equal(body.goal, 'maintain')
    assert.equal(body.basedOn, 'estimate')
  })

  it('returns 200 on the learned-TDEE path and respects the calorie floor', async () => {
    // 14 weight readings over 20 days (80 -> 78.6 kg) + 10 days of meals.
    const day = (n) => new Date(Date.now() - n * 86400000)
    const weights = Array.from({ length: 14 }, (_, i) => ({
      weight: 80 - (i * 0.1), date: day(20 - i),
    }))
    const meals = Array.from({ length: 10 }, (_, i) => ({
      calories: 2000, date: day(9 - i),
    }))
    stubPrisma({
      user: demoUser({ weight: 78.6, fitnessGoal: 'lose-weight', gender: 'female', dob: '1996-05-01' }),
      weights, meals, latestWeight: { weight: 78.6 },
    })
    const res = await fetch(`${base}/api/coaching/targets`, { headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    const body = await res.json()
    assert.ok(Number.isFinite(body.calorieTarget))
    assert.ok(body.calorieTarget >= 1200, `floor violated: ${body.calorieTarget}`)
    assert.ok(body.proteinG > 0 && body.carbsG >= 0 && body.fatG > 0)
    assert.equal(body.goal, 'fat_loss')
  })

  it('returns 200 (maintenance, gated) for an under-18 user instead of a deficit', async () => {
    stubPrisma({ user: demoUser({ dob: '2010-03-01', fitnessGoal: 'lose-weight' }) })
    const res = await fetch(`${base}/api/coaching/targets`, { headers: authed() })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.goal, 'maintain')
    assert.equal(body.safetyGate.active, true)
    assert.ok(body.calorieTarget >= body.tdee)
  })
})
