// ---------------------------------------------------------------------------
// Outgoing mail (password-reset emails). Turn 11: real provider, fail-closed.
//
// Provider selection — a FALLBACK CHAIN, not first-wins (Turn 17):
//   1. Gmail SMTP (free forever, any recipient): GMAIL_USER + GMAIL_APP_PASSWORD
//        smtp.gmail.com:465 (SSL) via nodemailer. The sender is the Gmail
//        account itself, so it always passes Gmail's checks.
//   2. Resend (free tier, no card):  RESEND_API_KEY
//        POST https://api.resend.com/emails
//   3. Brevo:                         BREVO_API_KEY
//        POST https://api.brevo.com/v3/smtp/email — FALLBACK ONLY. Brevo has
//        NO free plan any more (checked by the user, 5 Dec 2026): it is paid,
//        so no new Brevo setup should be started. The code path stays for
//        anyone who already holds a Brevo key, and for the chain order.
//   4. Legacy webhook relay:         MAILER_WEBHOOK_URL
//        POST { to, subject, text, html } — kept for the old Cloudflare
//        Worker relay; prefer Gmail/Resend for new setups.
//
//   5. Nothing configured: every send REJECTS with an EMAIL_NOT_CONFIGURED
//      error. The caller turns that into a clear "email not configured"
//      response. There is NO dev stub any more: the old stub console.logged
//      the full reset link (raw token) into server logs, which is exactly
//      how reset tokens leak.
//
// WHY GMAIL FIRST (Turn 22, 5 Dec 2026): Resend's free tier without a
// verified domain can ONLY email the Resend account owner's own address —
// anything else is refused with 403 "You can only send testing emails to
// your own email address" (Resend docs). The live backend proved it: a
// reset for aaryapatel1807@gmail.com (the Resend account owner) arrived in
// his Gmail, while every other user got 502. Brevo was the planned fix
// until the user found it has no free plan any more. Gmail SMTP is the
// replacement: the app sends from aaryapatel17051@gmail.com itself, free,
// no card, no domain to verify, and Gmail delivers to any recipient.
// Setup: enable 2-step verification on that Google account, create an App
// password (Google Account → Security → App passwords), set GMAIL_USER +
// GMAIL_APP_PASSWORD in Vercel, redeploy. The app password is a credential
// like any API key — never hardcoded, never logged.
//
// WHY A CHAIN: a provider rejection falls through to the next one, and the
// send only fails when EVERY configured provider has refused. Resend's key
// may stay set — the chain falls through it — but removing it avoids one
// wasted failing call per email.
//
// Sender: for Gmail the From address MUST be GMAIL_USER itself (Gmail
// rejects other senders), shown as "NutriAI <GMAIL_USER>". For Resend/Brevo
// the sender is EMAIL_FROM, e.g. "NutriAI <hello@nutriai.app>" — it MUST be
// a sender the provider that ends up sending will accept: a verified
// domain for Resend, a validated sender address for Brevo. No key is ever
// hardcoded here — set them in the environment (see .env.example).
//
// SECURITY: reset links/tokens are NEVER written to any log, error message
// or response. Errors name the provider and the HTTP status only.
// ---------------------------------------------------------------------------

const nodemailer = require('nodemailer')

const RESEND_URL = 'https://api.resend.com/emails'
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'
const DEFAULT_FROM = 'NutriAI <noreply@nutriai.app>'

// Turn 22 — Gmail SMTP is configured only when BOTH vars are set. A lone
// GMAIL_USER without the app password must not count as "configured".
function isGmailConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD)
}

function getMailerProvider() {
  return configuredProviders()[0] || null
}

// Every configured provider, in try order. Gmail first when configured —
// it is the verified sender and reaches any recipient. The send loop walks
// this list so one provider's rejection falls through to the next instead
// of failing the email.
function configuredProviders() {
  const list = []
  if (isGmailConfigured()) list.push('gmail')
  if (process.env.RESEND_API_KEY) list.push('resend')
  if (process.env.BREVO_API_KEY) list.push('brevo')
  if (process.env.MAILER_WEBHOOK_URL) list.push('webhook')
  return list
}

function isEmailConfigured() {
  return getMailerProvider() !== null
}

function notConfiguredError() {
  const err = new Error('Email is not configured — set GMAIL_USER + GMAIL_APP_PASSWORD, RESEND_API_KEY or BREVO_API_KEY to send email')
  err.code = 'EMAIL_NOT_CONFIGURED'
  return err
}

function sender() {
  return process.env.EMAIL_FROM || DEFAULT_FROM
}

// Gmail requires the From address to be the authenticated account itself.
function gmailFrom() {
  return `NutriAI <${process.env.GMAIL_USER}>`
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

// Lazy, cached Gmail transport — one SMTP connection pool per process.
// Created only on first Gmail send, so requiring this module never touches
// the network and a missing key never breaks startup.
let gmailTransport = null
function getGmailTransport() {
  if (!gmailTransport) {
    gmailTransport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    })
  }
  return gmailTransport
}

async function sendVia(provider, { to, subject, text, html }) {
  if (provider === 'gmail') {
    try {
      await getGmailTransport().sendMail({
        from: gmailFrom(),
        to,
        subject,
        text,
        html: html || text.replace(/\n/g, '<br>'),
      })
    } catch (e) {
      // Sanitise: nodemailer errors can carry SMTP reply text. Name the
      // provider only — never the message, which must not reach a caller
      // that might log it next to the reset link.
      const err = new Error('Gmail SMTP send failed')
      err.code = e.code || 'GMAIL_SEND_FAILED'
      throw err
    }
    return
  }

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
