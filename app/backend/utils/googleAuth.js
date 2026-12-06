// Google sign-in — server-side verification of Google ID tokens.
//
// The frontend uses Google Identity Services (GIS): the user picks their
// Google account in Google's own button flow and the browser hands us an
// ID token (a signed JWT). The token's claims are NEVER trusted from the
// client — this module verifies the signature against Google's keys,
// checks the audience is our OAuth client and the issuer is Google, and
// returns the verified payload (email, name, sub). Only then does
// routes/auth.js mint our own JWT.
//
// Config: GOOGLE_CLIENT_ID — the OAuth 2.0 client ID of a Web-application
// client from Google Cloud Console. No client secret is needed: the GIS
// button flow never exchanges an authorization code, so there is nothing
// to exchange. If it is unset, Google sign-in is fail-closed (503) — see
// POST /api/auth/google in routes/auth.js.
//
// Test seam: routes/auth.js calls verifyGoogleIdToken as a property of
// this module object, so tests can replace it with a stub the same way
// they stub prisma (no network, no Google).

const { OAuth2Client } = require('google-auth-library')

function getClientId() {
  return process.env.GOOGLE_CLIENT_ID || null
}

function isGoogleConfigured() {
  return Boolean(getClientId())
}

// Verify a Google ID token and return its payload. Throws on any failure
// (bad signature, wrong audience, expired token, wrong issuer).
async function verifyGoogleIdToken(idToken) {
  const client = new OAuth2Client(getClientId())
  const ticket = await client.verifyIdToken({
    idToken,
    audience: getClientId(),
  })
  return ticket.getPayload()
}

module.exports = { getClientId, isGoogleConfigured, verifyGoogleIdToken }
