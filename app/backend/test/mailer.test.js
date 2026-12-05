// Turn 11 tests for the real mailer (utils/mailer.js) — no DB, no network.
// The HTTP call is mocked by stubbing global fetch; no real email is sent.
// Run: node --test test/mailer.test.js
const { describe, it, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert')

const TOKEN = 'test-raw-reset-token-0123456789abcdef'

let mailer
let fetchCalls
let logged

function stubFetch(ok = true, status = 200) {
  fetchCalls = []
  global.fetch = async (url, opts) => {
    fetchCalls.push({ url, opts })
    return { ok, status }
  }
}

function captureConsole() {
  logged = []
  const orig = { log: console.log, error: console.error, warn: console.warn }
  for (const k of Object.keys(orig)) {
    console[k] = (...args) => { logged.push(args.map(String).join(' ')) }
  }
  return () => { for (const k of Object.keys(orig)) console[k] = orig[k] }
}

beforeEach(() => {
  delete require.cache[require.resolve('../utils/mailer')]
  mailer = require('../utils/mailer')
  delete process.env.RESEND_API_KEY
  delete process.env.BREVO_API_KEY
  delete process.env.MAILER_WEBHOOK_URL
  delete process.env.EMAIL_FROM
  process.env.FRONTEND_URL = 'https://nutriai-frontend-three.vercel.app'
})

afterEach(() => {
  delete global.fetch
  delete process.env.FRONTEND_URL
})

describe('mailer provider selection', () => {
  it('reports no provider when nothing is configured', () => {
    assert.equal(mailer.getMailerProvider(), null)
    assert.equal(mailer.isEmailConfigured(), false)
  })

  it('prefers Resend when its key is set', () => {
    process.env.RESEND_API_KEY = 're_test'
    assert.equal(mailer.getMailerProvider(), 'resend')
    assert.equal(mailer.isEmailConfigured(), true)
  })

  it('falls back to Brevo when only its key is set', () => {
    process.env.BREVO_API_KEY = 'brevo_test'
    assert.equal(mailer.getMailerProvider(), 'brevo')
  })

  it('prefers Resend when both keys are set', () => {
    process.env.RESEND_API_KEY = 're_test'
    process.env.BREVO_API_KEY = 'brevo_test'
    assert.equal(mailer.getMailerProvider(), 'resend')
  })
})

describe('mailer fail-closed (no provider)', () => {
  it('rejects with EMAIL_NOT_CONFIGURED and never logs the token or link', async () => {
    stubFetch()
    const restore = captureConsole()
    try {
      await assert.rejects(
        mailer.sendPasswordResetEmail('a@example.com', TOKEN),
        (e) => e.code === 'EMAIL_NOT_CONFIGURED' && /not configured/i.test(e.message),
      )
    } finally { restore() }
    assert.equal(fetchCalls.length, 0)
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
    assert.ok(!logged.join('\n').includes('reset-password?token='), 'reset link leaked to console')
  })
})

describe('mailer with Resend configured', () => {
  it('POSTs to api.resend.com with the key and the reset link — and logs nothing', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    stubFetch()
    const restore = captureConsole()
    try {
      await mailer.sendPasswordResetEmail('a@example.com', TOKEN)
    } finally { restore() }
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails')
    assert.equal(fetchCalls[0].opts.headers.Authorization, 'Bearer re_test_key')
    const body = JSON.parse(fetchCalls[0].opts.body)
    assert.deepEqual(body.to, ['a@example.com'])
    assert.match(body.text, new RegExp(`reset-password\\?token=${TOKEN}`))
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })

  it('throws (without logging the token) when Resend rejects', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    stubFetch(false, 401)
    const restore = captureConsole()
    try {
      await assert.rejects(mailer.sendPasswordResetEmail('a@example.com', TOKEN), /401/)
    } finally { restore() }
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console on failure')
  })
})

describe('mailer with Brevo configured', () => {
  it('POSTs to api.brevo.com with the api-key header when Resend is absent', async () => {
    process.env.BREVO_API_KEY = 'brevo_test_key'
    stubFetch()
    await mailer.sendPasswordResetEmail('a@example.com', TOKEN)
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://api.brevo.com/v3/smtp/email')
    assert.equal(fetchCalls[0].opts.headers['api-key'], 'brevo_test_key')
    const body = JSON.parse(fetchCalls[0].opts.body)
    assert.equal(body.to[0].email, 'a@example.com')
    assert.match(body.textContent, new RegExp(`reset-password\\?token=${TOKEN}`))
  })
})

describe('mailer provider fallback (Turn 17)', () => {
  // Fetch stub that answers each call from a sequence, so the first call can
  // fail (e.g. Resend's sandbox 403) and the second succeed.
  function stubFetchSeq(responses) {
    fetchCalls = []
    let i = 0
    global.fetch = async (url, opts) => {
      fetchCalls.push({ url, opts })
      const r = responses[Math.min(i++, responses.length - 1)]
      return { ok: r.ok, status: r.status }
    }
  }

  it('falls through a Resend 403 to Brevo when both keys are set', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    process.env.BREVO_API_KEY = 'brevo_test_key'
    stubFetchSeq([{ ok: false, status: 403 }, { ok: true, status: 200 }])
    const restore = captureConsole()
    try {
      await mailer.sendPasswordResetEmail('someone-else@example.com', TOKEN)
    } finally { restore() }
    assert.equal(fetchCalls.length, 2)
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails')
    assert.equal(fetchCalls[1].url, 'https://api.brevo.com/v3/smtp/email')
    const body = JSON.parse(fetchCalls[1].opts.body)
    assert.equal(body.to[0].email, 'someone-else@example.com')
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })

  it('rejects with EMAIL_SEND_FAILED only when every provider refuses', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    process.env.BREVO_API_KEY = 'brevo_test_key'
    stubFetchSeq([{ ok: false, status: 403 }, { ok: false, status: 500 }])
    const restore = captureConsole()
    try {
      await assert.rejects(
        mailer.sendPasswordResetEmail('a@example.com', TOKEN),
        (e) => e.code === 'EMAIL_SEND_FAILED' && /resend.*403/.test(e.message) && /brevo.*500/.test(e.message),
      )
    } finally { restore() }
    assert.equal(fetchCalls.length, 2)
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console on failure')
  })
})

describe('Turn 14 — verification email (same provider, same fail-closed rules)', () => {
  it('rejects with EMAIL_NOT_CONFIGURED and sends nothing when no provider is set', async () => {
    stubFetch()
    await assert.rejects(
      mailer.sendVerificationEmail('a@example.com', TOKEN),
      (e) => e.code === 'EMAIL_NOT_CONFIGURED',
    )
    assert.equal(fetchCalls.length, 0)
  })

  it('POSTs to api.resend.com with a verify-email link — and logs nothing', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    stubFetch()
    const restore = captureConsole()
    try {
      await mailer.sendVerificationEmail('a@example.com', TOKEN)
    } finally { restore() }
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails')
    const body = JSON.parse(fetchCalls[0].opts.body)
    assert.deepEqual(body.to, ['a@example.com'])
    assert.match(body.subject, /verify/i)
    assert.match(body.text, new RegExp(`verify-email\\?token=${TOKEN}`))
    assert.match(body.text, /24 hours/)
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })

  it('falls back to Brevo when only its key is set', async () => {
    process.env.BREVO_API_KEY = 'brevo_test_key'
    stubFetch()
    await mailer.sendVerificationEmail('a@example.com', TOKEN)
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://api.brevo.com/v3/smtp/email')
    const body = JSON.parse(fetchCalls[0].opts.body)
    assert.match(body.textContent, new RegExp(`verify-email\\?token=${TOKEN}`))
  })
})
