// Turn 22 tests for the Gmail SMTP provider (utils/mailer.js) — no DB, no
// network. The nodemailer transport is mocked by stubbing
// nodemailer.createTransport; the HTTP providers are mocked by stubbing
// global fetch. No real email is sent.
// Run: node --test test/mailer-gmail.test.js
const { describe, it, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert')

const TOKEN = 'test-raw-reset-token-0123456789abcdef'
const GMAIL_USER = 'aaryapatel17051@gmail.com'
const GMAIL_PASS = 'abcd efgh ijkl mnop'

const nodemailer = require('nodemailer')
const origCreateTransport = nodemailer.createTransport

let mailer
let fetchCalls
let transportCalls
let sendMailCalls
let sendMailImpl
let logged

function stubFetch(ok = true, status = 200) {
  fetchCalls = []
  global.fetch = async (url, opts) => {
    fetchCalls.push({ url, opts })
    return { ok, status }
  }
}

function stubTransport() {
  transportCalls = []
  sendMailCalls = []
  sendMailImpl = async (opts) => {
    sendMailCalls.push(opts)
    return { messageId: '<test-id@smtp.gmail.com>' }
  }
  nodemailer.createTransport = (config) => {
    transportCalls.push(config)
    return { sendMail: (...args) => sendMailImpl(...args) }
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
  delete process.env.GMAIL_USER
  delete process.env.GMAIL_APP_PASSWORD
  delete process.env.RESEND_API_KEY
  delete process.env.BREVO_API_KEY
  delete process.env.MAILER_WEBHOOK_URL
  delete process.env.EMAIL_FROM
  process.env.FRONTEND_URL = 'https://nutriai-frontend-three.vercel.app'
  stubFetch()
  stubTransport()
})

afterEach(() => {
  delete global.fetch
  delete process.env.FRONTEND_URL
  // Restore the real createTransport (never delete nodemailer from the
  // require cache: mailer.js holds the same module object, and a fresh
  // copy would silently un-stub the transport for later tests).
  nodemailer.createTransport = origCreateTransport
})

function setGmail() {
  process.env.GMAIL_USER = GMAIL_USER
  process.env.GMAIL_APP_PASSWORD = GMAIL_PASS
}

describe('mailer provider selection with Gmail (Turn 22)', () => {
  it('reports Gmail first when GMAIL_USER + GMAIL_APP_PASSWORD are set', () => {
    setGmail()
    assert.equal(mailer.getMailerProvider(), 'gmail')
    assert.equal(mailer.isEmailConfigured(), true)
  })

  it('prefers Gmail over Resend and Brevo when all keys are set', () => {
    setGmail()
    process.env.RESEND_API_KEY = 're_test'
    process.env.BREVO_API_KEY = 'brevo_test'
    assert.equal(mailer.getMailerProvider(), 'gmail')
  })

  it('falls back to Resend when Gmail is not configured', () => {
    process.env.RESEND_API_KEY = 're_test'
    assert.equal(mailer.getMailerProvider(), 'resend')
  })

  it('does NOT count a lone GMAIL_USER (no app password) as configured', () => {
    process.env.GMAIL_USER = GMAIL_USER
    assert.equal(mailer.getMailerProvider(), null)
    assert.equal(mailer.isEmailConfigured(), false)
    process.env.RESEND_API_KEY = 're_test'
    assert.equal(mailer.getMailerProvider(), 'resend')
  })

  it('does NOT count a lone GMAIL_APP_PASSWORD (no user) as configured', () => {
    process.env.GMAIL_APP_PASSWORD = GMAIL_PASS
    assert.equal(mailer.getMailerProvider(), null)
    assert.equal(mailer.isEmailConfigured(), false)
  })

  it('reports no provider when nothing is configured', () => {
    assert.equal(mailer.getMailerProvider(), null)
    assert.equal(mailer.isEmailConfigured(), false)
  })
})

describe('mailer sends via Gmail SMTP', () => {
  it('creates the transport for smtp.gmail.com:465 SSL with the Gmail credentials', async () => {
    setGmail()
    await mailer.sendPasswordResetEmail('someone-else@example.com', TOKEN)
    assert.equal(transportCalls.length, 1)
    assert.equal(transportCalls[0].host, 'smtp.gmail.com')
    assert.equal(transportCalls[0].port, 465)
    assert.equal(transportCalls[0].secure, true)
    assert.equal(transportCalls[0].auth.user, GMAIL_USER)
    assert.equal(transportCalls[0].auth.pass, GMAIL_PASS)
  })

  it('sends from "NutriAI <GMAIL_USER>" to the recipient — never EMAIL_FROM', async () => {
    setGmail()
    process.env.EMAIL_FROM = 'NutriAI <hello@some-other-domain.example>'
    const restore = captureConsole()
    try {
      await mailer.sendPasswordResetEmail('someone-else@example.com', TOKEN)
    } finally { restore() }
    assert.equal(sendMailCalls.length, 1)
    assert.equal(sendMailCalls[0].from, `NutriAI <${GMAIL_USER}>`)
    assert.equal(sendMailCalls[0].to, 'someone-else@example.com')
    assert.match(sendMailCalls[0].subject, /reset your NutriAI password/i)
    assert.match(sendMailCalls[0].text, new RegExp(`reset-password\\?token=${TOKEN}`))
    assert.equal(fetchCalls.length, 0, 'no HTTP provider should be attempted')
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })

  it('sends the verification email via Gmail with a verify-email link', async () => {
    setGmail()
    await mailer.sendVerificationEmail('new-user@example.com', TOKEN)
    assert.equal(sendMailCalls.length, 1)
    assert.equal(sendMailCalls[0].from, `NutriAI <${GMAIL_USER}>`)
    assert.equal(sendMailCalls[0].to, 'new-user@example.com')
    assert.match(sendMailCalls[0].subject, /verify/i)
    assert.match(sendMailCalls[0].text, new RegExp(`verify-email\\?token=${TOKEN}`))
  })
})

describe('mailer Gmail failure falls through (Turn 17 chain)', () => {
  it('falls through a Gmail SMTP failure to Resend when both are configured', async () => {
    setGmail()
    process.env.RESEND_API_KEY = 're_test_key'
    sendMailImpl = async () => { throw new Error('535-5.7.8 Username and Password not accepted') }
    const restore = captureConsole()
    try {
      await mailer.sendPasswordResetEmail('someone-else@example.com', TOKEN)
    } finally { restore() }
    assert.equal(transportCalls.length, 1, 'Gmail transport must have been attempted first')
    assert.equal(sendMailCalls.length, 0, 'stub counts only successful sendMail calls')
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails')
    const body = JSON.parse(fetchCalls[0].opts.body)
    assert.deepEqual(body.to, ['someone-else@example.com'])
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })

  it('rejects with EMAIL_SEND_FAILED naming gmail when Gmail is the only provider and refuses', async () => {
    setGmail()
    sendMailImpl = async () => { throw new Error('535-5.7.8 Username and Password not accepted') }
    const restore = captureConsole()
    try {
      await assert.rejects(
        mailer.sendPasswordResetEmail('a@example.com', TOKEN),
        (e) => e.code === 'EMAIL_SEND_FAILED' && /gmail/.test(e.message),
      )
    } finally { restore() }
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console on failure')
    // The SMTP reply text must not leak into the error message.
    await assert.rejects(
      mailer.sendPasswordResetEmail('a@example.com', TOKEN),
      (e) => !/535/.test(e.message) && !/Username and Password/.test(e.message),
    )
  })
})

describe('mailer fail-closed with Gmail absent (Turn 22)', () => {
  it('rejects with EMAIL_NOT_CONFIGURED, creates no transport and sends nothing', async () => {
    const restore = captureConsole()
    try {
      await assert.rejects(
        mailer.sendPasswordResetEmail('a@example.com', TOKEN),
        (e) => e.code === 'EMAIL_NOT_CONFIGURED',
      )
    } finally { restore() }
    assert.equal(transportCalls.length, 0)
    assert.equal(fetchCalls.length, 0)
    assert.ok(!logged.join('\n').includes(TOKEN), 'raw token leaked to console')
  })
})
