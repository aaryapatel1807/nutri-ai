// Backend route tests for Turn 21 — duplicate meal logging + automatic
// deletion rollback. Run with: node --test test/
//
// The two bugs shared one root: mutations with no identity and no
// in-flight coordination. The frontend fired one POST per click (no lock,
// no key) and the backend created a row per POST; the delete handler
// treated ANY error — including 404 "already deleted" — as a failure and
// silently restored the entry.
//
// These tests boot the real meals router with a stubbed Prisma client
// (in-memory arrays, snapshot/rollback transactions like the real thing)
// and real signed JWTs, and hit the routes over HTTP. No DB, no network:
// DATABASE_URL is a dummy (Prisma only validates the format at
// construction; $connect fails and is caught+logged by prisma.config).

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')
const crypto = require('crypto')

process.env.JWT_SECRET = 'test-secret-that-is-long-enough'
process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb'

const { prisma } = require('../prisma.config')

const USER_A = 'u-alice'
const USER_B = 'u-bob'
const MEAL = { name: 'Dal Makhani', calories: 320, protein: 12, carbs: 22, fat: 18, mealType: 'Breakfast' }

// --- In-memory store (reset per test) ---------------------------------------
let meals
let keys
let failNextCreate // simulate a transient DB failure on the next meal.create
let failNextKeyCreate // simulate losing the idempotency race (P2002)
let createDelayMs // simulate a slow network / slow DB write

function resetStore() {
  meals = []
  keys = new Map() // `${userId}|${key}` -> mealId
  failNextCreate = false
  failNextKeyCreate = false
  createDelayMs = 0
}

let mealSeq = 0
function matchWhere(m, where = {}) {
  if (where.userId !== undefined && m.userId !== where.userId) return false
  if (where.id !== undefined && m.id !== where.id) return false
  if (where.date) {
    const t = new Date(m.date).getTime()
    if (where.date.gte && t < new Date(where.date.gte).getTime()) return false
    if (where.date.lt && t >= new Date(where.date.lt).getTime()) return false
  }
  return true
}

function stubPrisma() {
  resetStore()
  const mealApi = (store) => ({
    create: async ({ data }) => {
      if (failNextCreate) { failNextCreate = false; throw new Error('transient db failure') }
      if (createDelayMs) await new Promise((r) => setTimeout(r, createDelayMs))
      const row = { id: `m${++mealSeq}`, date: data.date || new Date(), ...data }
      store.push(row)
      return row
    },
    findFirst: async ({ where }) => meals.find((m) => matchWhere(m, where)) || null,
    findMany: async ({ where } = {}) => meals.filter((m) => matchWhere(m, where || {})),
    count: async ({ where } = {}) => meals.filter((m) => matchWhere(m, where || {})).length,
    delete: async ({ where }) => {
      const i = meals.findIndex((m) => m.id === where.id)
      if (i === -1) { const e = new Error('not found'); e.code = 'P2025'; throw e }
      return meals.splice(i, 1)[0]
    },
  })
  const keyApi = () => ({
    findUnique: async ({ where }) => {
      const mealId = keys.get(`${where.userId_key.userId}|${where.userId_key.key}`)
      if (!mealId) return null
      const meal = meals.find((m) => m.id === mealId)
      return meal ? { mealId, meal } : null
    },
    create: async ({ data }) => {
      const k = `${data.userId}|${data.key}`
      if (failNextKeyCreate) { failNextKeyCreate = false; const e = new Error('unique'); e.code = 'P2002'; throw e }
      if (keys.has(k)) { const e = new Error('unique'); e.code = 'P2002'; throw e }
      keys.set(k, data.mealId)
      return data
    },
  })
  prisma.meal = mealApi(meals)
  prisma.mealIdempotency = keyApi()
  // Transaction with rollback of ONLY this transaction's own writes, like
  // the real thing: a failed callback (e.g. P2002 on the key row) rolls
  // back the meal row it just created — but never a row another concurrent
  // transaction committed in the meantime. (A naive whole-array snapshot
  // restore would wipe the winner's row and break the race path.)
  prisma.$transaction = async (fn) => {
    const createdMealIds = []
    const createdKeys = []
    const txMeal = mealApi(meals)
    const txKey = keyApi()
    const origMealCreate = txMeal.create
    const origKeyCreate = txKey.create
    txMeal.create = async (args) => {
      const row = await origMealCreate(args)
      createdMealIds.push(row.id)
      return row
    }
    txKey.create = async (args) => {
      const row = await origKeyCreate(args)
      createdKeys.push(`${args.data.userId}|${args.data.key}`)
      return row
    }
    try {
      return await fn({ meal: txMeal, mealIdempotency: txKey })
    } catch (e) {
      for (const id of createdMealIds) {
        const i = meals.findIndex((m) => m.id === id)
        if (i !== -1) meals.splice(i, 1)
      }
      for (const k of createdKeys) keys.delete(k)
      throw e
    }
  }
  prisma.user = { findUnique: async () => ({ calorieGoal: 2000 }) }
  prisma.badge = { findFirst: async () => null, count: async () => 0 }
  prisma.userBadge = { count: async () => 0, upsert: async () => ({}) }
  prisma.revokedToken = { findUnique: async () => null, upsert: async () => ({}) }
}

let server
let base

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/meals', require('../routes/meals'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

function token(userId = USER_A) {
  return jwt.sign({ userId, jti: crypto.randomUUID() }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' })
}
const authed = (t) => ({ Authorization: `Bearer ${t}` })
const json = (t, extra = {}) => ({ ...authed(t), 'Content-Type': 'application/json', ...extra })

async function postMeal(user, body, key) {
  return fetch(`${base}/api/meals`, {
    method: 'POST',
    headers: json(token(user), key ? { 'Idempotency-Key': key } : {}),
    body: JSON.stringify(body),
  })
}

async function todayTotal(user) {
  const res = await fetch(`${base}/api/meals/today`, { headers: authed(token(user)) })
  assert.equal(res.status, 200, `today should be 200, got ${res.status}`)
  return res.json()
}

describe('POST /api/meals idempotency (Turn 21: Bug 1)', () => {
  it('one click creates exactly one entry', async () => {
    stubPrisma()
    const res = await postMeal(USER_A, MEAL, 'key-1')
    assert.equal(res.status, 201)
    assert.equal(meals.length, 1)
    assert.equal(meals[0].name, 'Dal Makhani')
  })

  it('ten rapid clicks with the same key create only one entry', async () => {
    stubPrisma()
    const results = await Promise.all(
      Array.from({ length: 10 }, () => postMeal(USER_A, MEAL, 'key-rapid'))
    )
    assert.equal(meals.length, 1, `expected 1 meal, got ${meals.length}`)
    const created = results.filter((r) => r.status === 201)
    const replayed = results.filter((r) => r.status === 200)
    assert.equal(created.length, 1)
    assert.equal(replayed.length, 9)
    const ids = new Set()
    for (const r of results) ids.add((await r.json()).id)
    assert.equal(ids.size, 1, 'every response must carry the same meal id')
  })

  it('a slow API does not duplicate: 5 concurrent same-key posts, 50ms writes', async () => {
    stubPrisma()
    createDelayMs = 50
    const results = await Promise.all(
      Array.from({ length: 5 }, () => postMeal(USER_A, MEAL, 'key-slow'))
    )
    assert.equal(meals.length, 1, `expected 1 meal after slow concurrent posts, got ${meals.length}`)
    assert.ok(results.every((r) => r.status === 200 || r.status === 201))
  })

  it('losing the idempotency race serves the winner instead of a duplicate', async () => {
    stubPrisma()
    // Seed the winner as if another delivery already stored it, then make
    // our key-create throw P2002 (the race path inside the transaction).
    const winner = { id: 'm-winner', userId: USER_A, ...MEAL, date: new Date() }
    meals.push(winner)
    keys.set(`${USER_A}|key-race`, winner.id)
    failNextKeyCreate = true
    const res = await postMeal(USER_A, MEAL, 'key-race')
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('x-idempotency-replayed'), 'true')
    assert.equal((await res.json()).id, 'm-winner')
    assert.equal(meals.length, 1, 'the rolled-back duplicate must not survive')
  })

  it('a failed submission can be retried safely with the same key', async () => {
    stubPrisma()
    failNextCreate = true // first attempt dies in the DB
    const failed = await postMeal(USER_A, MEAL, 'key-retry')
    assert.equal(failed.status, 500)
    assert.equal(meals.length, 0)
    const retried = await postMeal(USER_A, MEAL, 'key-retry')
    assert.equal(retried.status, 201)
    assert.equal(meals.length, 1)
  })

  it('intentionally logging the same food twice creates two entries', async () => {
    stubPrisma()
    const r1 = await postMeal(USER_A, MEAL, 'key-first')
    const r2 = await postMeal(USER_A, MEAL, 'key-second')
    assert.equal(r1.status, 201)
    assert.equal(r2.status, 201)
    assert.equal(meals.length, 2)
    assert.notEqual((await r1.json()).id, (await r2.json()).id)
  })

  it('the same key for a different user is a different submission', async () => {
    stubPrisma()
    await postMeal(USER_A, MEAL, 'key-shared')
    const res = await postMeal(USER_B, MEAL, 'key-shared')
    assert.equal(res.status, 201)
    assert.equal(meals.length, 2)
  })

  it('no key (old clients) still logs one row per POST', async () => {
    stubPrisma()
    await postMeal(USER_A, MEAL)
    await postMeal(USER_A, MEAL)
    assert.equal(meals.length, 2)
  })

  it('an overlong idempotency key is rejected with 400', async () => {
    stubPrisma()
    const res = await postMeal(USER_A, MEAL, 'x'.repeat(200))
    assert.equal(res.status, 400)
    assert.equal(meals.length, 0)
  })

  it('invalid meal input is rejected with 400 (Turn 20 validation, route level)', async () => {
    stubPrisma()
    for (const bad of [{ ...MEAL, calories: -5 }, { ...MEAL, calories: 999999 }]) {
      const res = await postMeal(USER_A, bad, `key-bad-${bad.calories}`)
      assert.equal(res.status, 400, `expected 400 for calories=${bad.calories}`)
    }
    assert.equal(meals.length, 0)
  })
})

describe('DELETE /api/meals/:id idempotency (Turn 21: Bug 2)', () => {
  async function seedMeal() {
    stubPrisma()
    const res = await postMeal(USER_A, MEAL, 'key-seed')
    assert.equal(res.status, 201)
    return (await res.json()).id
  }

  it('deleting an entry removes it and it stays gone', async () => {
    const id = await seedMeal()
    const res = await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).success, true)
    assert.equal(meals.length, 0)
    const today = await todayTotal(USER_A)
    assert.equal(today.totalCalories, 0)
    assert.equal(today.meals.length, 0)
  })

  it('deleting the same entry twice is safe: second delete is alreadyDeleted, not a restore', async () => {
    const id = await seedMeal()
    const first = await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })
    assert.equal(first.status, 200)
    const second = await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })
    assert.equal(second.status, 200, 'repeat delete must not 404')
    assert.equal((await second.json()).alreadyDeleted, true)
    assert.equal(meals.length, 0, 'nothing must come back')
  })

  it('rapidly deleting several different entries works', async () => {
    stubPrisma()
    const ids = []
    for (let i = 0; i < 3; i++) {
      const r = await postMeal(USER_A, { ...MEAL, name: `Food ${i}` }, `key-multi-${i}`)
      ids.push((await r.json()).id)
    }
    const results = await Promise.all(ids.map((id) =>
      fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })))
    assert.ok(results.every((r) => r.status === 200))
    assert.equal(meals.length, 0)
  })

  it('deleting a non-existent id returns alreadyDeleted, not 404', async () => {
    stubPrisma()
    const res = await fetch(`${base}/api/meals/m-nope`, { method: 'DELETE', headers: authed(token()) })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).alreadyDeleted, true)
  })

  it("cannot delete another user's meal, and it stays deleted for nobody", async () => {
    stubPrisma()
    const res = await postMeal(USER_A, MEAL, 'key-owners')
    const id = (await res.json()).id
    const del = await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token(USER_B)) })
    assert.equal(del.status, 200)
    assert.equal((await del.json()).alreadyDeleted, true)
    assert.equal(meals.length, 1, "another user's meal must survive")
  })

  it('unauthenticated delete is still rejected', async () => {
    const id = await seedMeal()
    const res = await fetch(`${base}/api/meals/${id}`, { method: 'DELETE' })
    assert.equal(res.status, 401)
    assert.equal(meals.length, 1)
  })
})

describe('Nutrition totals (Turn 21: one authoritative source)', () => {
  it('logging one 320 kcal meal adds exactly 320; deleting it removes exactly 320', async () => {
    stubPrisma()
    const res = await postMeal(USER_A, MEAL, 'key-math')
    const id = (await res.json()).id
    let today = await todayTotal(USER_A)
    assert.equal(today.totalCalories, 320)
    assert.equal(today.protein, 12)
    assert.equal(today.carbs, 22)
    assert.equal(today.fat, 18)
    await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })
    today = await todayTotal(USER_A)
    assert.deepEqual(
      [today.totalCalories, today.protein, today.carbs, today.fat],
      [0, 0, 0, 0],
      'deleting the only meal must return every total to zero'
    )
  })

  it('0.5x / 1x / 1.5x / 2x servings of a 320 kcal food sum exactly', async () => {
    stubPrisma()
    // scaleFood (frontend) produces these numbers; the backend must sum
    // them exactly, with no rounding drift in the totals.
    const scaled = [
      { calories: 160, protein: 6, carbs: 11, fat: 9 },
      { calories: 320, protein: 12, carbs: 22, fat: 18 },
      { calories: 480, protein: 18, carbs: 33, fat: 27 },
      { calories: 640, protein: 24, carbs: 44, fat: 36 },
    ]
    for (let i = 0; i < scaled.length; i++) {
      const r = await postMeal(USER_A, { name: 'Dal Makhani', ...scaled[i], mealType: 'Lunch' }, `key-scale-${i}`)
      assert.equal(r.status, 201)
    }
    const today = await todayTotal(USER_A)
    assert.equal(today.totalCalories, 160 + 320 + 480 + 640)
    assert.equal(today.protein, 6 + 12 + 18 + 24)
    assert.equal(today.carbs, 11 + 22 + 33 + 44)
    assert.equal(today.fat, 9 + 18 + 27 + 36)
  })

  it('deleting all entries returns every total to zero', async () => {
    stubPrisma()
    const ids = []
    for (let i = 0; i < 3; i++) {
      const r = await postMeal(USER_A, { ...MEAL, name: `Food ${i}` }, `key-zero-${i}`)
      ids.push((await r.json()).id)
    }
    assert.equal((await todayTotal(USER_A)).totalCalories, 960)
    for (const id of ids) {
      await fetch(`${base}/api/meals/${id}`, { method: 'DELETE', headers: authed(token()) })
    }
    const today = await todayTotal(USER_A)
    assert.deepEqual(
      [today.totalCalories, today.protein, today.carbs, today.fat],
      [0, 0, 0, 0]
    )
    assert.equal(today.meals.length, 0)
  })

  it('meal subtotals agree with the daily total (grouped Breakfast/Lunch)', async () => {
    stubPrisma()
    await postMeal(USER_A, MEAL, 'key-sub-1')
    await postMeal(USER_A, { ...MEAL, name: 'Rice', calories: 200, protein: 4, carbs: 44, fat: 1, mealType: 'Lunch' }, 'key-sub-2')
    const today = await todayTotal(USER_A)
    assert.equal(today.totalCalories, 520)
    assert.equal(today.grouped.Breakfast.reduce((a, m) => a + m.calories, 0), 320)
    assert.equal(today.grouped.Lunch.reduce((a, m) => a + m.calories, 0), 200)
    assert.equal(
      Object.values(today.grouped).flat().reduce((a, m) => a + m.calories, 0),
      today.totalCalories,
      'grouped subtotals must sum to the daily total'
    )
  })
})
