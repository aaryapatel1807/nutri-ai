// ---------------------------------------------------------------------------
// Outgoing mail (password-reset emails). Turn 11: real provider, fail-closed.
//
// Provider selection — a FALLBACK CHAIN, not first-wins (Turn 17):
//   1. Resend (free tier, no card):  RESEND_API_KEY
//        POST https://api.resend.com/emails
//   2. Brevo (free tier, no card):   BREVO_API_KEY
//        POST https://api.brevo.com/v3/smtp/email
//   3. Legacy webhook relay:         MAILER_WEBHOOK_URL
//        POST { to, subject, text, html } — kept for the old Cloudflare
//        Worker relay; prefer Resend/Brevo for new setups.
//
//   4. Nothing configured: every send REJECTS with an EMAIL_NOT_CONFIGURED
//      error. The caller turns that into a clear "email not configured"
//      response. There is NO dev stub any more: the old stub console.logged
//      the full reset link (raw token) into server logs, which is exactly
//      how reset tokens leak.
//
// WHY A CHAIN (verified live 5 Dec 2026): Resend's free tier without a
// verified domain can ONLY email the Resend account owner's own address —
// anything else is refused with 403 "You can only send testing emails to
// your own email address" (Resend docs). The live backend proved it: a
// reset for aaryapatel1807@gmail.com (the Resend account owner) arrived in
// his Gmail, while every other user got 502. The old code tried Resend
// first and stopped, so a Brevo key sitting in the env would never even be
// attempted. Now a provider rejection falls through to the next one, and
// the send only fails when EVERY configured provider has refused.
// The fix for real users is a Brevo sender: validate aaryapatel1807@gmail.com
// as a sender in Brevo (free, 300/day, no card — Brevo emails a confirmation
// link to that Gmail), set BREVO_API_KEY + EMAIL_FROM="NutriAI
// <aaryapatel1807@gmail.com>" in Vercel, and redeploy. Resend's key may stay
// set — the chain falls through it — but removing it avoids one wasted
// failing call per email.
//
// Sender: EMAIL_FROM, e.g. "NutriAI <hello@nutriai.app>". It MUST be a sender
// the provider that ends up sending will accept: a verified domain for
// Resend, a validated sender address for Brevo. No key is ever hardcoded
// here — set them in the environment (see .env.example).
//
// SECURITY: reset links/tokens are NEVER written to any log, error message
// or response. Errors name the provider and the HTTP status only.
// ---------------------------------------------------------------------------

const RESEND_URL = 'https://api.resend.com/emails'
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'
const DEFAULT_FROM = 'NutriAI <noreply@nutriai.app>'

function getMailerProvider() {
  if (process.env.RESEND_API_KEY) return 'resend'
  if (process.env.BREVO_API_KEY) return 'brevo'
  if (process.env.MAILER_WEBHOOK_URL) return 'webhook'
  return null
}

// Every configured provider, in try order. The send loop walks this list so
// one provider's rejection (e.g. Resend's sandbox 403 for a non-owner
// recipient) falls through to the next instead of failing the email.
function configuredProviders() {
  const list = []
  if (process.env.RESEND_API_KEY) list.push('resend')
  if (process.env.BREVO_API_KEY) list.push('brevo')
  if (process.env.MAILER_WEBHOOK_URL) list.push('webhook')
  return list
}

function isEmailConfigured() {
  return getMailerProvider() !== null
}

function notConfiguredError() {
  const err = new Error('Email is not configured — set RESEND_API_KEY or BREVO_API_KEY to send email')
  err.code = 'EMAIL_NOT_CONFIGURED'
  return err
}

function sender() {
  return process.env.EMAIL_FROM || DEFAULT_FROM
}

// "NutriAI <hello@nutriai.app>" -> { name: 'NutriAI', email: 'hello@nutriai.app' }
function splitSender(from) {
  const m = /^\s*(.*?)\s*<\s*([^<>@\s]+@[^<>@\s]+)\s*>\s*$/.exec(from || '')
  if (m) return { name: m[1].trim() || 'NutriAI', email: m[2] }
  return { name: 'NutriAI', email: String(from || '').trim() || 'noreply@nutriai.app' }
}

async function _postJson(url, headers, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  if (!r.ok) {
    // Never include the response body: providers echo the payload back in
    // error responses, and the payload contains the reset link.
    throw new Error(`Email provider request failed (${r.status})`)
  }
}

async function sendVia(provider, { to, subject, text, html }) {
  if (provider === 'resend') {
    await _postJson(RESEND_URL,
      { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      { from: sender(), to: [to], subject, text, html: html || text })
    return
  }

  if (provider === 'brevo') {
    const from = splitSender(sender())
    await _postJson(BREVO_URL,
      { 'api-key': process.env.BREVO_API_KEY },
      {
        sender: from,
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html || text.replace(/\n/g, '<br>'),
      })
    return
  }

  // Legacy webhook relay.
  await _postJson(process.env.MAILER_WEBHOOK_URL, {}, { to, subject, text, html: html || text })
}

async function sendEmail({ to, subject, text, html }) {
  if (!to || !subject || !text) throw new Error('sendEmail requires to, subject and text')
  const providers = configuredProviders()
  if (providers.length === 0) throw notConfiguredError()

  // Turn 17 — fallback chain: try each configured provider in order. A
  // rejection from one (Resend's sandbox 403, a bad key, a provider outage)
  // falls through to the next; the email only fails when every provider
  // has refused. Failures name provider + HTTP status only — never the
  // response body, which echoes the payload containing the reset link.
  const failures = []
  for (const provider of providers) {
    try {
      await sendVia(provider, { to, subject, text, html })
      return
    } catch (e) {
      failures.push(`${provider}: ${e.code || e.message}`)
    }
  }
  const err = new Error(`Email send failed (${failures.join('; ')})`)
  err.code = 'EMAIL_SEND_FAILED'
  throw err
}

function frontendUrl() {
  return (process.env.FRONTEND_URL || 'https://nutriai-frontend-three.vercel.app').replace(/\/$/, '')
}

async function sendPasswordResetEmail(email, rawToken) {
  const link = `${frontendUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`
  await sendEmail({
    to: email,
    subject: 'Reset your NutriAI password',
    text:
      `You asked to reset your NutriAI password.\n\n` +
      `Use this link within 1 hour (single use):\n${link}\n\n` +
      `If you didn't ask for this, just ignore this email — your password won't change.`,
  })
}

// Turn 14 — email verification, same provider/fail-closed rules as the
// reset mailer above: no provider configured → EMAIL_NOT_CONFIGURED, the
// caller must NOT mark the user verified. The link is single-use, 24h;
// the token itself is never logged (see mailer header).
async function sendVerificationEmail(email, rawToken) {
  const link = `${frontendUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`
  await sendEmail({
    to: email,
    subject: 'Verify your NutriAI email',
    text:
      `Welcome to NutriAI — please confirm this is your email address.\n\n` +
      `Use this link within 24 hours (single use):\n${link}\n\n` +
      `If you didn't create a NutriAI account, just ignore this email.`,
  })
}

module.exports = { sendEmail, sendPasswordResetEmail, sendVerificationEmail, getMailerProvider, isEmailConfigured }
