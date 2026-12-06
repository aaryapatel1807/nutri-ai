// Backend route tests for Google sign-in (POST /api/auth/google).
// Run with: node --test test/
//
// The endpoint verifies a Google ID token server-side (utils/googleAuth)
// and either links the Google-verified email to an existing account or
// creates a new verified account, then issues the app's normal JWT pair
// (same shape/expiry as password login, so logout + the RevokedToken
// denylist work unchanged).
//
// These tests boot the real auth router with a stubbed Prisma client
// (in-memory users) and a stubbed Google verifier (no network, no
// Google). No DB: DATABASE_URL is a dummy (Prisma only validates the
// format at construction; $connect fails and is caught+logged by
// prisma.config).

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')

process.env.JWT_SECRET = 'test-secret-that-is-long-enough'
process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb'
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com'

const { prisma } = require('../prisma.config')
const googleAuth = require('../utils/googleAuth')

// --- Google verifier stub (keyed by the idToken the test sends) ----------
const stubPayloads = {
  'valid-new-token': { sub: 'google-sub-new', email: 'newuser@example.com', name: 'New User', email_verified: true },
  'valid-link-token': { sub: 'google-sub-existing', email: 'existing@example.com', name: 'Existing User', email_verified: true },
  'valid-unverified-token': { sub: 'google-sub-unverified', email: 'unverified@example.com', name: 'Unverified', email_verified: false },
  'valid-uppercase-token': { sub: 'google-sub-mixed', email: 'MixedCase@Example.COM', name: 'Mixed Case', email_verified: true },
}
googleAuth.verifyGoogleIdToken = async (idToken) => {
  const payload = stubPayloads[idToken]
  if (!payload) throw new Error('invalid token')
  return payload
}

// --- In-memory users --------------------------------------------------------
let users
let userSeq

function resetStore() {
  users = []
  userSeq = 0
}

function stubPrisma() {
  resetStore()
  prisma.user = {
    findFirst: async ({ where }) => {
      const wanted = String(where?.email?.equals || '').toLowerCase()
      return users.find((u) => u.email.toLowerCase() === wanted) || null
    },
    findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null,
    create: async ({ data }) => {
      const row = { id: `u-${++userSeq}`, createdAt: new Date(), ...data }
      users.push(row)
      return row
    },
    update: async ({ where, data }) => {
      const row = users.find((u) => u.id === where.id)
      if (!row) { const e = new Error('not found'); e.code = 'P2025'; throw e }
      Object.assign(row, data)
      return row
    },
  }
  prisma.refreshToken = { create: async ({ data }) => ({ id: `rt-${Date.now()}`, ...data }) }
  // authMiddleware (GET /me) consults the denylist — nothing revoked here.
  prisma.revokedToken = { findUnique: async () => null }
}

let server
let base

before(async () => {
  stubPrisma()
  const app = express()
  app.use(express.json())
  app.use('/api/auth', require('../routes/auth'))
  server = app.listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((r) => server.close(r)))

async function postGoogle(idToken, extraHeaders = {}) {
  return fetch(`${base}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(idToken === undefined ? {} : { idToken }),
  })
}

describe('POST /api/auth/google validation', () => {
  it('400 when no ID token is sent', async () => {
    stubPrisma()
    const res = await postGoogle(undefined)
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /ID token required/)
  })

  it('400 when the ID token is not a string', async () => {
    stubPrisma()
    const res = await fetch(`${base}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 123 }),
    })
    assert.equal(res.status, 400)
  })

  it('503 when GOOGLE_CLIENT_ID is not configured (fail-closed)', async () => {
    stubPrisma()
    const saved = process.env.GOOGLE_CLIENT_ID
    delete process.env.GOOGLE_CLIENT_ID
    try {
      const res = await postGoogle('valid-new-token')
      assert.equal(res.status, 503)
      assert.match((await res.json()).error, /not configured/)
    } finally {
      process.env.GOOGLE_CLIENT_ID = saved
    }
  })

  it('401 when Google rejects the token', async () => {
    stubPrisma()
    const res = await postGoogle('bogus-token')
    assert.equal(res.status, 401)
    assert.equal(users.length, 0, 'no account must be created from a bad token')
  })

  it('401 when the Google account email is not verified', async () => {
    stubPrisma()
    const res = await postGoogle('valid-unverified-token')
    assert.equal(res.status, 401)
    assert.equal(users.length, 0, 'an unverified Google email must not mint an account')
  })
})

describe('POST /api/auth/google new account', () => {
  it('creates a verified account and returns the normal token pair', async () => {
    stubPrisma()
    const res = await postGoogle('valid-new-token')
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.isNewUser, true)
    assert.equal(users.length, 1)
    const user = users[0]
    assert.equal(user.email, 'newuser@example.com')
    assert.equal(user.name, 'New User')
    assert.equal(user.emailVerified, true, 'Google verified the email — no verification email needed')
    // The stored password must be an unusable random bcrypt hash, never
    // empty and never derived from the email.
    assert.match(user.password, /^\$2[ab]\$/, 'password must be a bcrypt hash')
    assert.ok(user.password.length >= 50)
    assert.notEqual(user.password, 'newuser@example.com')
    // Same token shape as password login: 1h access JWT + refresh token.
    assert.ok(data.token, 'access token present')
    assert.ok(data.refreshToken, 'refresh token present')
    assert.equal(data.user.id, user.id)
    assert.equal(data.user.email, 'newuser@example.com')
    assert.equal(data.user.password, undefined, 'hashed password must never leak in the response')
    const decoded = jwt.verify(data.token, process.env.JWT_SECRET)
    assert.equal(decoded.userId, user.id)
    assert.equal(decoded.exp - decoded.iat, 3600, 'access token lives 1h, like password login')
    assert.ok(decoded.jti, 'token carries a jti so logout can denylist it')
  })

  it('normalises a mixed-case Google email to lowercase', async () => {
    stubPrisma()
    const res = await postGoogle('valid-uppercase-token')
    assert.equal(res.status, 200)
    assert.equal(users[0].email, 'mixedcase@example.com')
  })

  it('the issued token works on a protected route (same JWT as login)', async () => {
    stubPrisma()
    const login = await postGoogle('valid-new-token')
    const { token } = await login.json()
    const me = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(me.status, 200)
    assert.equal((await me.json()).email, 'newuser@example.com')
  })
})

describe('POST /api/auth/google link to an existing account', () => {
  async function seedExisting() {
    stubPrisma()
    const password = await bcrypt.hash('Password123!', 10)
    const user = await prisma.user.create({
      data: { name: 'Existing User', email: 'existing@example.com', password, emailVerified: false },
    })
    return user
  }

  it('links by email: same user, no duplicate, email marked verified', async () => {
    const existing = await seedExisting()
    const res = await postGoogle('valid-link-token')
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.isNewUser, false)
    assert.equal(data.user.id, existing.id, 'must link the existing account, not create one')
    assert.equal(users.length, 1, 'no duplicate account')
    assert.equal(users[0].emailVerified, true, 'Google verified the email')
    assert.ok(data.token)
    const decoded = jwt.verify(data.token, process.env.JWT_SECRET)
    assert.equal(decoded.userId, existing.id)
  })

  it('signing in with Google twice returns the same account', async () => {
    await seedExisting()
    const first = await (await postGoogle('valid-link-token')).json()
    const second = await (await postGoogle('valid-link-token')).json()
    assert.equal(first.user.id, second.user.id)
    assert.equal(users.length, 1)
  })
})

describe('GET /api/auth/google/config', () => {
  it('reports enabled + the client ID when configured', async () => {
    const res = await fetch(`${base}/api/auth/google/config`)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), {
      enabled: true,
      clientId: 'test-client-id.apps.googleusercontent.com',
    })
  })

  it('reports disabled + null client ID when not configured', async () => {
    const saved = process.env.GOOGLE_CLIENT_ID
    delete process.env.GOOGLE_CLIENT_ID
    try {
      const res = await fetch(`${base}/api/auth/google/config`)
      assert.equal(res.status, 200)
      assert.deepEqual(await res.json(), { enabled: false, clientId: null })
    } finally {
      process.env.GOOGLE_CLIENT_ID = saved
    }
  })
})
