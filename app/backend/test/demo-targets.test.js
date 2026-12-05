// Backend route tests for Turn 18 (P0-3) — run with: node --test test/
//
// The demo faked progress (seeded 565 kcal, streak 2, readiness 84, a 70 kg
// man's targets) and targets were never enforced server-side: PUT
// /api/auth/profile stored whatever the client sent (800 kcal/day was
// saveable) and returned calorieGoal: null when the client did not send
// goals. These tests boot the real auth router with a stubbed Prisma
// client and real signed JWTs, and hit the routes over HTTP.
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
const DEMO_EMAIL = 'demo+test@nutriai.app'

function user(overrides = {}) {
  return {
    id: USER_ID, name: 'Demo Guest', email: DEMO_EMAIL,
    phone: null, dob: null, gender: 'Male', location: null,
    height: 175, weight: 82, targetWeight: 75, targetWeightPace: 0.5,
    activeMealPlanId: null, emailVerified: true,
    bodyFat: null, muscleMass: null, bmi: null,
    fitnessGoal: 'fat-loss', dietType: 'balanced', activityLevel: 'moderate',
    calorieGoal: 2060, proteinGoal: 164, carbGoal: 232, fatGoal: 69,
    waterGoal: 2.5, sleepGoal: 8,
    isPregnant: false, hasDiabetes: false, hasEatingDisorder: false,
    ...overrides,
  }
}

// Call log: every stubbed Prisma write records its model + method here.
let calls
let createdUserData
let updatedUserData

function stubPrisma({ current = user(), findMany = [] } = {}) {
  calls = []
  createdUserData = null
  updatedUserData = null
  prisma.user.findUnique = async () => current
  prisma.user.findMany = async () => findMany
  prisma.user.create = async ({ data }) => {
    createdUserData = data
    return { ...data, id: USER_ID, createdAt: new Date() }
  }
  prisma.user.update = async ({ data }) => {
    updatedUserData = data
    return { ...current, ...data }
  }
  prisma.refreshToken = prisma.refreshToken || {}
  prisma.refreshToken.create = async () => ({})
  prisma.$transaction = async (ops) => Promise.all(ops)
  for (const model of ['meal', 'workout', 'waterLog', 'weightLog', 'sleepLog', 'post', 'recipe', 'chatMessage', 'userBadge', 'personalRecord', 'connectedAccount', 'aiUsage']) {
    prisma[model] = prisma[model] || {}
    prisma[model].deleteMany = async () => { calls.push(`${model}.deleteMany`); return { count: 0 } }
    prisma[model].createMany = async () => { calls.push(`${model}.createMany`); return { count: 0 } }
    prisma[model].create = async () => { calls.push(`${model}.create`); return {} }
  }
}

let server
let base

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/auth', require('../routes/auth'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

function authed() {
  const token = jwt.sign({ userId: USER_ID }, process.env.JWT_SECRET, { algorithm: 'HS256' })
  return { Authorization: `Bearer ${token}` }
}

async function putProfile(body, current) {
  stubPrisma({ current })
  const res = await fetch(`${base}/api/auth/profile`, {
    method: 'PUT', headers: { ...authed(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { res, body: await res.json() }
}

describe('POST /api/auth/demo (Turn 18: empty start)', () => {
  it('creates a demo account with no assumed body and no targets, and seeds nothing', async () => {
    stubPrisma({ current: null })
    const res = await fetch(`${base}/api/auth/demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.equal(createdUserData.height, null)
    assert.equal(createdUserData.weight, null)
    assert.equal(createdUserData.fitnessGoal, null)
    assert.equal(createdUserData.calorieGoal, null)
    assert.equal(createdUserData.proteinGoal, null)
    // No seed rows were written: a fresh demo is empty.
    assert.deepEqual(calls.filter((c) => c.endsWith('.createMany') || c.endsWith('.create')), [])
  })
})

describe('POST /api/auth/demo/reset + /demo/seed (Turn 18)', () => {
  it('reset wipes everything including PersonalRecord and re-seeds nothing', async () => {
    stubPrisma({ current: user() })
    const res = await fetch(`${base}/api/auth/demo/reset`, { method: 'POST', headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.ok(calls.includes('personalRecord.deleteMany'), 'wipe must clear PRs (a Bench PR survived reset before)')
    assert.equal((await res.json()).sampleData, false)
    assert.ok(!calls.some((c) => c.endsWith('.createMany')), 'reset must not re-seed')
  })

  it('seed loads the sample week (createMany calls) and is demo-only', async () => {
    stubPrisma({ current: user() })
    const res = await fetch(`${base}/api/auth/demo/seed`, { method: 'POST', headers: authed() })
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${await res.text()}`)
    assert.ok(calls.includes('meal.createMany'), 'seed writes sample meals')
    assert.equal((await res.json()).sampleData, true)
  })

  it('seed and reset reject non-demo accounts with 403', async () => {
    stubPrisma({ current: user({ email: 'real@example.com' }) })
    for (const path of ['/demo/seed', '/demo/reset']) {
      const res = await fetch(`${base}/api/auth${path}`, { method: 'POST', headers: authed() })
      assert.equal(res.status, 403, `${path} for a real user`)
    }
  })
})

describe('PUT /api/auth/profile (Turn 18: server-side target enforcement)', () => {
  it('computes and persists targets when profile inputs change (no null goals)', async () => {
    // The exact reviewer repro: onboarding data sent WITHOUT client goals.
    const current = user({ calorieGoal: null, proteinGoal: null, carbGoal: null, fatGoal: null, dob: '1996-01-01' })
    const { res, body } = await putProfile({
      gender: 'Male', height: 175, weight: 82, fitnessGoal: 'fat-loss',
      dietType: 'balanced', activityLevel: 'moderate',
      dob: '1996-01-01', targetWeight: 75, targetWeightPace: 0.5,
    }, current)
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${JSON.stringify(body)}`)
    assert.ok(typeof body.calorieGoal === 'number' && body.calorieGoal > 0, 'server must persist a computed calorieGoal')
    assert.equal(updatedUserData.calorieGoal, body.calorieGoal)
    assert.ok(updatedUserData.proteinGoal > 0 && updatedUserData.carbGoal > 0 && updatedUserData.fatGoal > 0)
  })

  it('raises an 800 kcal goal to the 1500 floor (male) and warns', async () => {
    const { res, body } = await putProfile({ calorieGoal: 800 }, user())
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${JSON.stringify(body)}`)
    assert.equal(body.calorieGoal, 1500)
    assert.equal(updatedUserData.calorieGoal, 1500)
    assert.ok(Array.isArray(body.warnings) && body.warnings.some((w) => w.includes('minimum')), 'floor warning returned')
  })

  it('raises an 800 kcal goal to the 1200 floor (female) and warns', async () => {
    const { res, body } = await putProfile({ calorieGoal: 800 }, user({ gender: 'Female' }))
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${JSON.stringify(body)}`)
    assert.equal(body.calorieGoal, 1200)
  })

  it('keeps a gated 16-year-old at maintenance when a plan tries 1608 kcal', async () => {
    // Fat Loss Shred (1608 kcal) tapped by a 16-year-old: the gate must
    // hold the target at maintenance, not store a deficit for a minor.
    const teen = user({ dob: '2010-01-01', weight: 70, height: 175, targetWeight: 65, calorieGoal: 2461 })
    const { res, body } = await putProfile({ activeMealPlanId: 3, calorieGoal: 1608, proteinGoal: 120, carbGoal: 180, fatGoal: 50 }, teen)
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${JSON.stringify(body)}`)
    assert.ok(body.calorieGoal >= 2400, `expected maintenance (~2461), got ${body.calorieGoal}`)
    assert.ok(Array.isArray(body.warnings) && body.warnings.some((w) => w.includes('maintenance')), 'gate warning returned')
  })

  it('leaves a safe plan goal alone (no warning, no change)', async () => {
    const { res, body } = await putProfile({ activeMealPlanId: 1, calorieGoal: 2100, proteinGoal: 150, carbGoal: 240, fatGoal: 65 }, user())
    if (res.status !== 200) assert.fail(`expected 200, got ${res.status}: ${JSON.stringify(body)}`)
    assert.equal(body.calorieGoal, 2100)
    assert.deepEqual(body.warnings, [])
  })
})
