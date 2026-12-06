const express = require('express')
const router = express.Router()
const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { authMiddleware, rateLimitMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const { hashToken } = require('../utils/tokenCrypto')
const { sendPasswordResetEmail, sendVerificationEmail, isEmailConfigured } = require('../utils/mailer')
const { computeTargets, calorieFloorKcal } = require('../utils/nutrition')
const googleAuth = require('../utils/googleAuth')
const { validateWeight, WATER_GOAL_MIN_L, WATER_GOAL_MAX_L } = require('../utils/limits')

// Stricter limits on the credential endpoints (brute-force protection)
const authLimiter = rateLimitMiddleware(20, 15 * 60 * 1000)
// Password-reset request endpoint — abused for email spam, so limit harder
const resetRequestLimiter = rateLimitMiddleware(5, 60 * 60 * 1000)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LEN = 10

// Turn 14 — email verification tokens live 24h (inboxes are slower than
// reset flows). issueVerificationEmail is best-effort by design: signup
// must never fail because verification setup did — but it is FAIL-CLOSED,
// so a user is only ever marked verified by GET /verify-email presenting
// a valid token, never because an email "would have" been sent.
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000
async function issueVerificationEmail(user) {
  try {
    if (!isEmailConfigured()) return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' }
    // Invalidate older pending tokens — only the newest link works.
    await prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    })
    const raw = crypto.randomBytes(32).toString('hex')
    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
      },
    })
    try {
      await sendVerificationEmail(user.email, raw)
    } catch (e) {
      // Token stays valid for a resend retry — but the user is NOT verified.
      console.error('Verification email failed:', e.code || e.message)
      return { sent: false, reason: 'SEND_FAILED' }
    }
    return { sent: true }
  } catch (err) {
    console.error('Verification issue error:', err.message)
    return { sent: false, reason: 'ERROR' }
  }
}

// Access tokens are short-lived (1h). Long sessions use rotating refresh
// tokens (see POST /refresh) which can be revoked server-side.
const ACCESS_TOKEN_TTL = '1h'
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

function signAccessToken(userId) {
  // Turn 20 — every access token carries a jti so logout can revoke it
  // (see RevokedToken). Tokens issued before this deploy have no jti and
  // cannot be individually revoked — they simply expire within 1h.
  return jwt.sign({ userId, jti: crypto.randomUUID() }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TOKEN_TTL,
  })
}

// Issue a refresh token: store only the SHA-256 hash, return the raw value
// once. Logins create independent chains per device — only a password reset
// or refresh-token reuse (theft signal) revokes every chain.
async function issueRefreshToken(userId) {
  const raw = crypto.randomBytes(48).toString('hex')
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  })
  return raw
}

function tokenPair(userId, refreshToken) {
  return { token: signAccessToken(userId), refreshToken }
}

// REGISTER
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body

    if (!name || !email || !password)
      return res.status(400).json({ error: 'All fields required' })

    // Normalize: the mobile app lowercases+trims, the web sends raw input.
    // Storing normalized prevents case/whitespace login mismatches.
    const normEmail = String(email).trim().toLowerCase()

    if (!EMAIL_RE.test(normEmail))
      return res.status(400).json({ error: 'Invalid email address' })

    if (password.length < MIN_PASSWORD_LEN)
      return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LEN} characters` })

    // Turn 11: an existing address gets a clear 409 telling the user to
    // sign in instead of a bare tokenless 201 that looked like a broken
    // signup (no account created, no token issued either way). The message
    // names the remedy, not the account — registration is the one flow
    // where "account exists, sign in" is the actionable answer.
    const existing = await prisma.user.findFirst({
      where: { email: { equals: normEmail, mode: 'insensitive' } },
    })
    if (existing)
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in.',
        code: 'ACCOUNT_EXISTS',
      })

    // Hash password and store in `password` field (matches schema)
    const hashedPassword = await bcrypt.hash(password, 10)

    // Create user
    const user = await prisma.user.create({
      data: { name: String(name).trim(), email: normEmail, password: hashedPassword }
    })

    const refreshToken = await issueRefreshToken(user.id)

    // Turn 14 — send the verification email (same Resend/Brevo mailer as
    // password reset). Fail-closed: if no mailer is configured, no token
    // is created and the user stays unverified — emailVerification.sent
    // tells the client exactly that, instead of pretending it went out.
    const emailVerification = await issueVerificationEmail(user)

    res.status(201).json({
      ...tokenPair(user.id, refreshToken),
      user: { id: user.id, email: user.email, name: user.name },
      emailVerification,
    })
  } catch (err) {
    console.error('Register error:', err.message)
    res.status(500).json({ error: 'Registration failed' })
  }
})

// LOGIN
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password)
      return res.status(400).json({ error: 'Email and password required' })

    // Case-insensitive + trimmed lookup: the mobile app normalizes the email
    // but the web historically sent raw input, so stored values may differ
    // in case or surrounding whitespace.
    const user = await prisma.user.findFirst({
      where: { email: { equals: String(email).trim(), mode: 'insensitive' } },
    })

    // Generic error either way — no user enumeration via login
    if (!user)
      return res.status(401).json({ error: 'Invalid email or password' })

    // Compare against `password` field (fixed from passwordHash)
    const valid = await bcrypt.compare(password, user.password)
    if (!valid)
      return res.status(401).json({ error: 'Invalid email or password' })

    const refreshToken = await issueRefreshToken(user.id)

    // Don't expose the hashed password
    const { password: _pw, ...safeUser } = user
    res.json({ ...tokenPair(user.id, refreshToken), user: safeUser })
  } catch (err) {
    console.error('Login error:', err.message)
    res.status(500).json({ error: 'Login failed' })
  }
})

// GOOGLE SIGN-IN — POST /api/auth/google
//
// Flow: the frontend renders Google's own "Continue with Google" button
// (Google Identity Services). Google returns an ID token; the frontend
// sends it here and this endpoint verifies it server-side against Google
// (signature, audience = our GOOGLE_CLIENT_ID, issuer, expiry — see
// utils/googleAuth.js). The email in a verified token is Google-verified,
// so:
//  * an existing account with that email is LINKED (no new account, no
//    password needed) and marked emailVerified;
//  * otherwise a new account is created with emailVerified already true
//    and an unusable random password — password login stays impossible
//    for it, because the password is a 48-byte secret nobody knows.
// The response is the SAME token-pair shape as POST /login (1h access JWT
// with jti — so logout and the RevokedToken denylist work exactly the
// same — plus a 30-day rotating refresh token), plus isNewUser so the
// frontend knows whether to send the user to onboarding.
// Fail-closed: without GOOGLE_CLIENT_ID the endpoint is 503, never a
// fake success. Rate-limited like login (authLimiter).
router.post('/google', authLimiter, async (req, res) => {
  try {
    const { idToken } = req.body || {}
    if (!idToken || typeof idToken !== 'string')
      return res.status(400).json({ error: 'Google ID token required' })

    if (!googleAuth.isGoogleConfigured())
      return res.status(503).json({ error: 'Google sign-in is not configured yet — please sign in with email and password.' })

    let payload
    try {
      payload = await googleAuth.verifyGoogleIdToken(idToken)
    } catch (e) {
      console.error('Google token verification failed:', e.message)
      return res.status(401).json({ error: 'Google sign-in failed — please try again' })
    }

    const email = String(payload.email || '').trim().toLowerCase()
    if (!email || !EMAIL_RE.test(email) || payload.email_verified !== true)
      return res.status(401).json({ error: 'Google sign-in failed — your Google account email is not verified' })

    const displayName = String(payload.name || '').trim() || email.split('@')[0]

    let user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    })
    let isNewUser = false
    if (user) {
      // Link: Google proved ownership of this email. Mark verified —
      // Google verified it — so the user never sees a verification nudge
      // for an address Google already confirmed.
      if (!user.emailVerified) {
        user = await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } })
      }
    } else {
      const randomPassword = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), 10)
      user = await prisma.user.create({
        data: { name: displayName, email, password: randomPassword, emailVerified: true },
      })
      isNewUser = true
    }

    const refreshToken = await issueRefreshToken(user.id)
    const { password: _pw, ...safeUser } = user
    res.json({ ...tokenPair(user.id, refreshToken), user: safeUser, isNewUser })
  } catch (err) {
    console.error('Google sign-in error:', err.message)
    res.status(500).json({ error: 'Google sign-in failed' })
  }
})

// GOOGLE SIGN-IN CONFIG — GET /api/auth/google/config
// Lets the frontend know whether Google sign-in is available and which
// client ID to initialise Google Identity Services with. The client ID
// is a public identifier (it ships in the page source of every site
// using GIS), so returning it is safe. No client secret exists for this
// flow and nothing secret is ever returned here.
router.get('/google/config', (req, res) => {
  const clientId = googleAuth.getClientId()
  res.json({ enabled: Boolean(clientId), clientId: clientId || null })
})

// DEMO LOGIN — one-tap guest access, no name/email/password required.
//
// Each tap mints a FRESH, private demo account (demo+<random>@nutriai.app)
// instead of sharing one account between all guests. The old shared account
// (demo@nutriai.app) leaked one guest's meals/workouts into the next guest's
// dashboard — that is fixed by isolation: a guest only ever sees their own
// logs. Stale demo accounts (> 7 days old) are deleted on login, so
// throwaway accounts do not pile up in the database.
//
// Turn 18 — the demo starts EMPTY. It used to be seeded with a week of
// someone else's meals, workouts, weight and a 2-day streak, presented as
// the guest's own progress, and it silently assumed a 70 kg man (175 cm,
// 2,560 kcal maintenance). A demo that fakes progress teaches the guest
// nothing and makes the coach's "targets from your body" a lie. Now the
// account has no height, weight, goal or targets: the guest goes through
// onboarding like a real user and enters their own numbers, and the
// dashboard shows honest empty states until they log something. Sample
// data is opt-in via POST /demo/seed (Profile → Danger Zone → Load sample
// data), clearly labelled in the UI as sample data.
const DEMO_EMAIL = 'demo@nutriai.app' // legacy shared account — still recognised, never minted again
const DEMO_EMAIL_RE = /^demo(\+[^@]*)?@nutriai\.app$/i
const isDemoEmail = (email) => DEMO_EMAIL_RE.test(String(email || ''))
const DEMO_TTL_MS = 7 * 24 * 60 * 60 * 1000

// Sample data for a demo account that asks for it (POST /demo/seed).
// Macros match lib/foods-db.js so the demo never shows a different number
// for the same dish elsewhere in the app. This is ONLY loaded on demand
// and labelled "Sample data" in the UI — never presented as the guest's own.
async function seedDemoData(userId) {
  const now = new Date()
  const at = (daysAgo, hour) => {
    const d = new Date(now)
    d.setDate(d.getDate() - daysAgo)
    d.setHours(hour, 0, 0, 0)
    return d
  }
  await prisma.meal.createMany({
    data: [
      { userId, name: 'Dal Tadka (1 bowl)', calories: 180, protein: 9, carbs: 24, fat: 6, mealType: 'Lunch', date: at(0, 13) },
      { userId, name: 'Jeera Rice (1 bowl)', calories: 205, protein: 4, carbs: 44, fat: 1, mealType: 'Lunch', date: at(0, 13) },
      { userId, name: 'Roti (2 pieces)', calories: 180, protein: 5, carbs: 36, fat: 2, mealType: 'Dinner', date: at(0, 20) },
      { userId, name: 'Dal Rice (1 plate)', calories: 380, protein: 14, carbs: 72, fat: 4, mealType: 'Lunch', date: at(1, 13) },
    ],
  })
  await prisma.workout.create({
    data: {
      userId,
      name: 'Upper Body Strength',
      duration: 45,
      calories: 320,
      category: 'Strength',
      completedAt: at(1, 18),
      exercises: { create: [
        { name: 'Push Ups', sets: 4, reps: 12 },
        { name: 'Dumbbell Rows', sets: 3, reps: 10 },
        { name: 'Shoulder Press', sets: 3, reps: 10 },
      ] },
    },
  })
  await prisma.waterLog.createMany({
    data: [8, 11, 14, 17, 20].map(h => ({ userId, amountMl: 250, date: at(0, h) })),
  })
  await prisma.sleepLog.create({
    data: { userId, date: at(1, 0), hours: 7.5, quality: 4 },
  })
  await prisma.weightLog.createMany({
    data: [
      { userId, weight: 70.4, date: at(7, 8) },
      { userId, weight: 70.0, date: at(0, 8) },
    ],
  })
}

// Delete everything a demo user created (but NOT their refresh tokens —
// wiping must not log them out mid-session). Used by POST /demo/reset.
// Turn 18 — PersonalRecord is wiped too: a Bench PR used to survive a
// reset, so a "fresh" demo still showed strength the guest never logged.
async function wipeDemoData(userId) {
  await prisma.$transaction([
    prisma.meal.deleteMany({ where: { userId } }),
    prisma.workout.deleteMany({ where: { userId } }),
    prisma.waterLog.deleteMany({ where: { userId } }),
    prisma.weightLog.deleteMany({ where: { userId } }),
    prisma.sleepLog.deleteMany({ where: { userId } }),
    prisma.post.deleteMany({ where: { userId } }),
    prisma.recipe.deleteMany({ where: { userId } }),
    prisma.chatMessage.deleteMany({ where: { userId } }),
    prisma.userBadge.deleteMany({ where: { userId } }),
    prisma.personalRecord.deleteMany({ where: { userId } }),
    prisma.connectedAccount.deleteMany({ where: { userId } }),
    prisma.aiUsage.deleteMany({ where: { userId } }),
  ])
}

router.post('/demo', authLimiter, async (req, res) => {
  try {
    // Best-effort cleanup of demo accounts older than 7 days (cascade
    // deletes all their rows). Never fails the login if it errors.
    prisma.user.deleteMany({
      where: { email: { startsWith: 'demo+' }, createdAt: { lt: new Date(Date.now() - DEMO_TTL_MS) } },
    }).catch(() => {})

    const randomPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
    // Turn 18 — no assumed body, no assumed targets: a fresh demo has no
    // height, weight, goal or calorie target. The guest enters their own
    // numbers in onboarding (like a real signup) and the server computes
    // their targets from those. Demo accounts are ephemeral tours with no
    // real inbox, so they count as verified.
    const user = await prisma.user.create({
      data: {
        name: 'Demo Guest',
        email: `demo+${crypto.randomBytes(6).toString('hex')}@nutriai.app`,
        password: randomPassword,
        height: null,
        weight: null,
        targetWeight: null,
        fitnessGoal: null,
        dietType: null,
        activityLevel: null,
        emailVerified: true,
        calorieGoal: null,
        proteinGoal: null,
        carbGoal: null,
        fatGoal: null,
      },
    })

    const refreshToken = await issueRefreshToken(user.id)
    const { password: _pw, ...safeUser } = user
    res.json({ ...tokenPair(user.id, refreshToken), user: { ...safeUser, isDemo: true } })
  } catch (err) {
    console.error('Demo login error:', err.message)
    res.status(500).json({ error: 'Demo login failed' })
  }
})

// DEMO SEED — load the sample week into a demo account, on demand only.
// Only demo accounts may call this; real users get 403. The frontend
// labels this data "Sample data" and offers Reset to clear it again.
router.post('/demo/seed', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user || !isDemoEmail(user.email)) {
      return res.status(403).json({ error: 'Only demo accounts can load sample data' })
    }
    await wipeDemoData(user.id)
    await seedDemoData(user.id)
    res.json({ ok: true, sampleData: true, message: 'Sample data loaded — this is sample data, not your own logs.' })
  } catch (err) {
    console.error('Demo seed error:', err.message)
    res.status(500).json({ error: 'Loading sample data failed' })
  }
})

// DEMO RESET — wipe a demo account back to EMPTY. Only demo accounts may
// call this; real users get 403. Turn 18: reset used to re-seed the sample
// week, so a guest could never get a clean demo; now it clears everything
// (including PRs — see wipeDemoData) and leaves the account empty.
router.post('/demo/reset', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user || !isDemoEmail(user.email)) {
      return res.status(403).json({ error: 'Only demo accounts can be reset' })
    }
    await wipeDemoData(user.id)
    res.json({ ok: true, sampleData: false, message: 'Demo cleared — your demo is empty now.' })
  } catch (err) {
    console.error('Demo reset error:', err.message)
    res.status(500).json({ error: 'Demo reset failed' })
  }
})

// REFRESH — rotate the refresh token and issue a new access token.
// If a revoked/unknown token is presented, the whole chain is revoked
// (reuse detection: a stolen refresh token being replayed kills the session).
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body
    if (!refreshToken || typeof refreshToken !== 'string')
      return res.status(400).json({ error: 'Refresh token required' })

    const record = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    })

    if (!record || record.revokedAt || record.expiresAt < new Date()) {
      // Reuse of a dead token → possible theft: revoke the user's chains
      if (record) {
        await prisma.refreshToken.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }
      return res.status(401).json({ error: 'Session expired — please sign in again' })
    }

    // Rotate: revoke the presented token, issue a fresh pair
    await prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    })
    const raw = crypto.randomBytes(48).toString('hex')
    await prisma.refreshToken.create({
      data: {
        userId: record.userId,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    })

    res.json(tokenPair(record.userId, raw))
  } catch (err) {
    console.error('Refresh error:', err.message)
    res.status(500).json({ error: 'Session refresh failed' })
  }
})

// LOGOUT — revoke the refresh token AND denylist this access token's jti
// (Turn 20), so the access token stops working immediately instead of
// staying valid for its full 1h. Also clears nothing client-side; the
// frontend removes its stored tokens itself. Limitation: `all` revokes
// every refresh token but only THIS access token — other devices' access
// tokens (issued, never presented at logout) are not denylisted, because
// issued jtis are not stored; they expire within 1h on their own.
router.post('/logout', async (req, res) => {
  try {
    const { refreshToken, all } = req.body || {}
    // Turn 20 — revoke the ACCESS token too, not just the refresh token.
    // Logout used to leave the access JWT valid for its full 1h. The jti
    // from the Authorization header is denylisted (hashed, expiring with
    // the token); authMiddleware rejects it on every later request. A
    // missing/expired/invalid header still revokes the refresh token.
    if (req.headers.authorization) {
      try {
        const token = req.headers.authorization.split(' ')[1]
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
        if (decoded.jti && prisma.revokedToken) {
          await prisma.revokedToken.upsert({
            where: { jtiHash: crypto.createHash('sha256').update(decoded.jti).digest('hex') },
            update: {},
            create: {
              jtiHash: crypto.createHash('sha256').update(decoded.jti).digest('hex'),
              userId: decoded.userId,
              expiresAt: new Date(decoded.exp * 1000),
            },
          })
        }
      } catch { /* expired/invalid access token — nothing to denylist */ }
    }
    if (all && req.headers.authorization) {
      // Revoke every session: needs the access token to identify the user.
      // (Verified manually here because this route is intentionally public —
      // the access token may already be expired.)
      try {
        const token = req.headers.authorization.split(' ')[1]
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
        await prisma.refreshToken.updateMany({
          where: { userId: decoded.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      } catch { /* expired/invalid access token — nothing to revoke by user */ }
    } else if (refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }
    res.json({ success: true })
  } catch (err) {
    console.error('Logout error:', err.message)
    res.status(500).json({ error: 'Logout failed' })
  }
})

// FORGOT PASSWORD — always returns the same generic response so the endpoint
// cannot be used to enumerate accounts. If the address exists, a single-use
// 1h token is created (old pending tokens for the user are invalidated) and
// emailed via the pluggable mailer.
router.post('/forgot-password', resetRequestLimiter, async (req, res) => {
  const generic = { message: 'If that email is registered, a reset link is on its way.' }
  try {
    const { email } = req.body
    if (!email || !EMAIL_RE.test(String(email))) return res.json(generic)

    const user = await prisma.user.findUnique({ where: { email: String(email) } })
    if (!user) return res.json(generic)

    // Fail closed when no mail provider is configured: no token is created
    // and no link is logged anywhere — the user gets a clear error instead
    // of a reset link that can never arrive. (Unknown addresses still get
    // the generic response above.)
    if (!isEmailConfigured())
      return res.status(503).json({ error: 'Password reset email is not configured yet — please try again later or contact support.' })

    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() }, // invalidate older pending tokens
    })

    const raw = crypto.randomBytes(32).toString('hex')
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(raw),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      },
    })

    // A send failure is surfaced (the token stays valid for retry) — but
    // never with the token/link in the log or the response.
    try { await sendPasswordResetEmail(user.email, raw) }
    catch (e) {
      console.error('Reset email failed:', e.code || e.message)
      return res.status(502).json({ error: 'Could not send the reset email — please try again later.' })
    }

    return res.json(generic)
  } catch (err) {
    console.error('Forgot-password error:', err.message)
    return res.json(generic)
  }
})

// RESET PASSWORD — consumes the single-use token, sets the new password,
// and revokes all refresh tokens (a password change kills every session).
router.post('/reset-password', resetRequestLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body
    if (!token || typeof token !== 'string')
      return res.status(400).json({ error: 'Reset token required' })
    if (!newPassword || newPassword.length < MIN_PASSWORD_LEN)
      return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LEN} characters` })

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
    })
    if (!record || record.usedAt || record.expiresAt < new Date())
      return res.status(400).json({ error: 'This reset link is invalid or has expired' })

    // Single-use: mark consumed first so a concurrent replay fails
    await prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    })

    const hashedPassword = await bcrypt.hash(newPassword, 10)
    await prisma.user.update({
      where: { id: record.userId },
      data: { password: hashedPassword },
    })
    await prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    res.json({ message: 'Password updated — please sign in again.' })
  } catch (err) {
    console.error('Reset-password error:', err.message)
    res.status(500).json({ error: 'Password reset failed' })
  }
})

// EMAIL VERIFICATION — resend a link (auth) and consume one (public; the
// token itself is the credential, 64 hex chars of entropy, single-use,
// 24h expiry). A user is marked verified ONLY here, on presenting a valid
// token — never by signup, never by resend, never when no email was sent.
router.post('/verify-email', authMiddleware, resetRequestLimiter, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user) return res.status(404).json({ error: 'User not found' })
    if (user.emailVerified) return res.json({ verified: true, already: true })
    if (isDemoEmail(user.email)) {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } })
      return res.json({ verified: true })
    }
    // Fail closed when no mail provider is configured: no token, no
    // verification — the client gets a clear 503, not a fake success.
    if (!isEmailConfigured())
      return res.status(503).json({ error: 'Email verification is not configured yet — set RESEND_API_KEY or BREVO_API_KEY to send verification emails.' })
    const result = await issueVerificationEmail(user)
    if (!result.sent)
      return res.status(502).json({ error: 'Could not send the verification email — please try again later.' })
    res.json({ sent: true, message: 'Verification email sent — check your inbox.' })
  } catch (err) {
    console.error('Verify-email resend error:', err.message)
    res.status(500).json({ error: 'Could not send the verification email.' })
  }
})

router.get('/verify-email', authLimiter, async (req, res) => {
  try {
    const { token } = req.query
    if (!token || typeof token !== 'string')
      return res.status(400).json({ error: 'Verification token required' })
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(token) },
    })
    if (!record || record.usedAt || record.expiresAt < new Date())
      return res.status(400).json({ error: 'This verification link is invalid or has expired — request a new one from your dashboard.' })
    // Single-use: mark consumed first so a concurrent replay fails.
    await prisma.emailVerificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    })
    await prisma.user.update({
      where: { id: record.userId },
      data: { emailVerified: true },
    })
    res.json({ verified: true, message: 'Email verified — welcome to NutriAI.' })
  } catch (err) {
    console.error('Verify-email error:', err.message)
    res.status(500).json({ error: 'Email verification failed' })
  }
})

// DELETE ACCOUNT — permanently removes the account and everything it
// owns. Every user-owned relation in the Prisma schema is onDelete:
// Cascade (meals, workouts + exercises, badges, posts, water, weight,
// sleep, recipes, chat messages, connected accounts, refresh + reset
// tokens, OAuth states, AI usage), so deleting the user row deletes it
// all in one transaction. Body must be { confirmation: 'DELETE' } —
// a guard against an accidental/automated call.
router.delete('/account', authMiddleware, async (req, res) => {
  try {
    if (req.body?.confirmation !== 'DELETE')
      return res.status(400).json({ error: "To delete your account, send { confirmation: 'DELETE' }" })
    const user = await prisma.user.findUnique({ where: { id: req.userId } })
    if (!user) return res.status(404).json({ error: 'User not found' })
    await prisma.user.delete({ where: { id: req.userId } })
    res.json({ message: 'Account and all your data have been permanently deleted.' })
  } catch (err) {
    console.error('Delete account error:', err.message)
    res.status(500).json({ error: 'Account deletion failed' })
  }
})

// RESET ALL DATA — wipes everything the user logged (same row set as the
// demo wipe) but KEEPS the account and profile, so the user can start
// over without re-registering.
router.delete('/account/data', authMiddleware, async (req, res) => {
  try {
    const userId = req.userId
    const deleted = await prisma.$transaction([
      prisma.meal.deleteMany({ where: { userId } }),
      prisma.workout.deleteMany({ where: { userId } }),
      prisma.waterLog.deleteMany({ where: { userId } }),
      prisma.weightLog.deleteMany({ where: { userId } }),
      prisma.sleepLog.deleteMany({ where: { userId } }),
      prisma.post.deleteMany({ where: { userId } }),
      prisma.recipe.deleteMany({ where: { userId } }),
      prisma.chatMessage.deleteMany({ where: { userId } }),
      prisma.userBadge.deleteMany({ where: { userId } }),
      prisma.personalRecord.deleteMany({ where: { userId } }),
      prisma.connectedAccount.deleteMany({ where: { userId } }),
      prisma.aiUsage.deleteMany({ where: { userId } }),
    ])
    const keys = ['meals', 'workouts', 'waterLogs', 'weightLogs', 'sleepLogs', 'posts', 'recipes', 'chatMessages', 'badges', 'personalRecords', 'connectedAccounts', 'aiUsage']
    const counts = {}
    deleted.forEach((r, i) => { counts[keys[i]] = r.count })
    res.json({ ok: true, message: 'All your logged data has been deleted.', deleted: counts })
  } catch (err) {
    console.error('Reset data error:', err.message)
    res.status(500).json({ error: 'Resetting your data failed' })
  }
})

// GET ME
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } })

    if (!user) return res.status(404).json({ error: 'User not found' })
    const { password: _pw, ...safeUser } = user
    res.json(safeUser)
  } catch (err) {
    // Token was already verified by authMiddleware — a failure here is a server/DB issue, not auth
    console.error('Get me error:', err.message)
    res.status(500).json({ error: 'Failed to load profile' })
  }
})

// UPDATE PROFILE — whitelisted fields only, with type validation
const STRING_FIELDS = ['name', 'phone', 'dob', 'gender', 'location', 'fitnessGoal', 'dietType', 'activityLevel']
const FLOAT_FIELDS = ['height', 'weight', 'targetWeight', 'targetWeightPace', 'bodyFat', 'muscleMass', 'waterGoal', 'sleepGoal']
const INT_FIELDS = ['calorieGoal', 'proteinGoal', 'carbGoal', 'fatGoal', 'activeMealPlanId']
// Turn 13 — health flags for the coach safety gate. Booleans only; any
// non-boolean value is a 400. Stored on User (see schema + migration
// 20261203210000); the migration is applied by `prisma db push` in
// vercel-build before the new code serves traffic, so the columns exist
// by the time any profile save carrying them arrives.
const BOOL_FIELDS = ['isPregnant', 'hasDiabetes', 'hasEatingDisorder']

// Age (years) from a dob stored as 'YYYY-MM-DD'; null when missing or
// unparseable. Mirrors coaching.js estimateAge.
function ageFromDob(dob) {
  if (!dob) return null
  const m = String(dob).match(/(\d{4})/)
  if (!m) return null
  const age = new Date().getFullYear() - parseInt(m[1], 10)
  return age >= 10 && age <= 100 ? age : null
}

// Fields that change what the user's targets SHOULD be. When one of these
// is in the request, targets are recomputed server-side (below).
const TARGET_INPUT_FIELDS = ['height', 'weight', 'gender', 'dob', 'activityLevel', 'fitnessGoal', 'dietType', 'targetWeight', 'targetWeightPace', 'isPregnant', 'hasDiabetes', 'hasEatingDisorder']

router.put('/profile', authMiddleware, async (req, res) => {
  try {
    const userId = req.userId
    const updates = {}

    for (const f of STRING_FIELDS) {
      if (req.body[f] !== undefined) {
        if (typeof req.body[f] !== 'string')
          return res.status(400).json({ error: `Invalid value for ${f}` })
        updates[f] = req.body[f]
      }
    }
    for (const f of FLOAT_FIELDS) {
      if (req.body[f] !== undefined) {
        const n = Number(req.body[f])
        if (!Number.isFinite(n) || n < 0)
          return res.status(400).json({ error: `Invalid value for ${f}` })
        // Sane bounds (Turn 11): a 999999 kg weight used to pass here and
        // poison TDEE/readiness/forecast downstream. Frontend mirrors
        // 30–300 kg; the backend is what enforces it.
        if ((f === 'weight' || f === 'targetWeight')) {
          const { error } = validateWeight(n)
          if (error) return res.status(400).json({ error })
        }
        // Turn 14 — onboarding pace: 0 means "maintain / no pace"; a real
        // pace is 0.05–1.0 kg/week (the computeTargets cap is 1 loss / 0.5 gain).
        if (f === 'targetWeightPace' && n !== 0 && (n < 0.05 || n > 1))
          return res.status(400).json({ error: 'targetWeightPace must be 0 or between 0.05 and 1 kg/week' })
        if (f === 'waterGoal' && (n < WATER_GOAL_MIN_L || n > WATER_GOAL_MAX_L))
          return res.status(400).json({ error: `waterGoal must be between ${WATER_GOAL_MIN_L} and ${WATER_GOAL_MAX_L} L` })
        updates[f] = n
      }
    }
    for (const f of INT_FIELDS) {
      if (req.body[f] !== undefined) {
        const n = Number(req.body[f])
        if (!Number.isInteger(n) || n < 0)
          return res.status(400).json({ error: `Invalid value for ${f}` })
        updates[f] = n
      }
    }
    for (const f of BOOL_FIELDS) {
      if (req.body[f] !== undefined) {
        if (typeof req.body[f] !== 'boolean')
          return res.status(400).json({ error: `Invalid value for ${f}` })
        updates[f] = req.body[f]
      }
    }

    // Turn 18 (P0-3) — the server owns target math. Client-sent goals used
    // to be stored verbatim (800 kcal/day was saveable) and a plan tap
    // silently overwrote personalised targets, so the Turn 13 floor/gates
    // were display-only. Now:
    //  * When a target INPUT changes (height/weight/goal/diet/pace/health
    //    flags), targets are recomputed from the MERGED profile via the
    //    shared computeTargets and persisted — client-sent goals are
    //    ignored, so onboarding and coach can never disagree.
    //  * When only goals are sent (plan-select, manual goal edit), the
    //    supplied calorieGoal is checked against the floor + safety gate
    //    computed from the STORED profile: below-floor values are raised
    //    to the floor, and a gated user is kept at maintenance. Warnings
    //    are returned so the UI can say what happened instead of silently
    //    changing the number.
    const warnings = []
    const touchesTargets = TARGET_INPUT_FIELDS.some(f => updates[f] !== undefined)
    if (touchesTargets || updates.calorieGoal !== undefined) {
      const current = await prisma.user.findUnique({ where: { id: userId } })
      if (current) {
        const merged = { ...current, ...updates }
        const targetInputs = {
          gender: merged.gender, age: ageFromDob(merged.dob) ?? 30,
          heightCm: merged.height, weightKg: merged.weight,
          activityLevel: merged.activityLevel, fitnessGoal: merged.fitnessGoal,
          dietType: merged.dietType, isPregnant: merged.isPregnant,
          hasDiabetes: merged.hasDiabetes, hasEatingDisorder: merged.hasEatingDisorder,
          targetWeightKg: merged.targetWeight, paceKgPerWeek: merged.targetWeightPace,
        }
        if (touchesTargets) {
          const computed = computeTargets(targetInputs)
          if (computed) {
            updates.calorieGoal = computed.calorieGoal
            updates.proteinGoal = computed.proteinGoal
            updates.carbGoal = computed.carbGoal
            updates.fatGoal = computed.fatGoal
            // Target weight is only stored when the user actually chose one
            // (this request, or an earlier onboarding): never invent one
            // from a ratio just because they edited their weight.
            if (updates.targetWeight !== undefined || current.targetWeight != null) {
              updates.targetWeight = computed.targetWeight
            }
            warnings.push(...computed.warnings)
          }
          // computed null = not enough data (no height/weight yet): the
          // goals stay exactly as the caller sent them; nothing is invented.
        } else {
          const stored = computeTargets(targetInputs)
          const floor = stored?.floorKcal ?? calorieFloorKcal(merged.gender)
          if (stored?.safetyGate?.active) {
            const maintenance = Math.max(floor, stored.tdee)
            if (updates.calorieGoal < maintenance) {
              warnings.push(`This account has a health flag, so your target stays at maintenance (${maintenance.toLocaleString('en-GB')} kcal/day) — the ${updates.calorieGoal.toLocaleString('en-GB')} kcal value would be a deficit.`)
              updates.calorieGoal = maintenance
            }
          } else if (updates.calorieGoal < floor) {
            warnings.push(`${updates.calorieGoal.toLocaleString('en-GB')} kcal/day is below the ${floor.toLocaleString('en-GB')} kcal/day minimum — your target was raised to the floor.`)
            updates.calorieGoal = floor
          }
          // Turn 20 — fixed plans don't scale protein: Fat Loss Shred is
          // 163 g, which is ~3.0 g/kg for a 55 kg user. Flag it (don't
          // silently clamp — the user chose the plan and its meals deliver
          // that much), so the UI can say so instead of storing it quietly.
          if (updates.proteinGoal != null && merged.weight) {
            const perKg = updates.proteinGoal / merged.weight
            if (perKg > 2.2) {
              warnings.push(`This plan sets protein to ${updates.proteinGoal} g/day — ${perKg.toFixed(1)} g/kg for your ${merged.weight} kg, above the 2.2 g/kg upper range most guidelines use. The plan's meals deliver that much; check it suits you.`)
            }
          }
        }
      }
    }

    // Recompute BMI from merged existing + new height/weight (either may have been updated alone)
    if (updates.height !== undefined || updates.weight !== undefined) {
      const current = await prisma.user.findUnique({
        where: { id: userId },
        select: { height: true, weight: true }
      })
      const height = updates.height !== undefined ? updates.height : current?.height
      const weight = updates.weight !== undefined ? updates.weight : current?.weight
      if (height && weight) {
        const hMeters = height / 100
        updates.bmi = parseFloat((weight / (hMeters * hMeters)).toFixed(1))
      } else {
        updates.bmi = null
      }
    }

    // Always update updatedAt
    updates.updatedAt = new Date()

    const user = await prisma.user.update({
      where: { id: userId },
      data: updates,
    })

    const { password: _pw, ...safeUser } = user
    res.json({ ...safeUser, warnings })
  } catch (err) {
    console.error('Profile update error:', err.message)
    res.status(500).json({ error: 'Profile update failed' })
  }
})

module.exports = router
