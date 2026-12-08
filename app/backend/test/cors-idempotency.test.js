// Backend test for Turn 24 — CORS preflight must allow Idempotency-Key.
// Run with: node --test test/cors-idempotency.test.js
//
// Root cause of the 6 Dec 2026 live failure: Turn 21 made the meal logger
// send an `Idempotency-Key` header on every POST /api/meals, but the
// server's CORS allow-list only had Content-Type + Authorization. A
// cross-origin browser POST with a non-safelisted custom header triggers
// a CORS preflight, and the preflight answer did not list the header —
// so the browser refused to send the request at all. The UI showed its
// generic "Could not save that meal — check your connection" banner, and
// no meal ever reached the server. Direct API calls (curl, server-side)
// never preflight, which is why the same morning's 10/10 API probe
// passed while every UI save failed.
//
// This test boots the REAL server.js app (not a stub router) on an
// ephemeral port and issues a real preflight, so a future allow-list
// regression fails loudly here instead of silently in production.

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-cors-preflight'
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/testdb'
// The origin the production frontend serves from — the preflight under
// test is exactly the one a real browser sends from that origin.
process.env.FRONTEND_URL = 'https://nutriai-frontend-three.vercel.app'

const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')

const app = require('../server')

let server
let port

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  port = server.address().port
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
})

function preflight(path, requestHeaders) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path, method: 'OPTIONS', headers: requestHeaders },
      (res) => {
        res.resume()
        res.on('end', () => resolve(res))
      }
    )
    req.on('error', reject)
    req.end()
  })
}

const MEAL_PREFLIGHT_HEADERS = {
  Origin: 'https://nutriai-frontend-three.vercel.app',
  'Access-Control-Request-Method': 'POST',
  'Access-Control-Request-Headers': 'content-type,authorization,idempotency-key',
}

describe('CORS preflight (Turn 24)', () => {
  it('allows the Idempotency-Key header the meal logger sends', async () => {
    const res = await preflight('/api/meals', MEAL_PREFLIGHT_HEADERS)
    assert.equal(res.statusCode, 204)
    const allowed = String(res.headers['access-control-allow-headers'] || '')
    const allowedList = allowed.toLowerCase().split(',').map((s) => s.trim())
    assert.ok(
      allowedList.includes('idempotency-key'),
      `Access-Control-Allow-Headers was "${allowed}" — Idempotency-Key missing, browsers will block POST /api/meals`
    )
  })

  it('still allows the previously working headers', async () => {
    const res = await preflight('/api/meals', MEAL_PREFLIGHT_HEADERS)
    const allowed = String(res.headers['access-control-allow-headers'] || '').toLowerCase()
    assert.ok(allowed.includes('content-type'))
    assert.ok(allowed.includes('authorization'))
  })

  it('still answers the frontend origin (not a wildcard regression)', async () => {
    const res = await preflight('/api/meals', MEAL_PREFLIGHT_HEADERS)
    assert.equal(res.headers['access-control-allow-origin'], 'https://nutriai-frontend-three.vercel.app')
  })
})
