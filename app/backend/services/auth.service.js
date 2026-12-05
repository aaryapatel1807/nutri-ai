const jwt = require('jsonwebtoken')
const crypto = require('crypto')

// NOTE (2026-10-01 security fix): the register()/login() methods that used to
// live here were dead code — routes/auth.js implements auth inline and no
// route ever mounted AuthController. They were removed to avoid two competing
// auth policies. Only token verification (used by authMiddleware) remains.
class AuthService {
  async verifyToken(token) {
    try {
      // Pin the algorithm: the client must not be able to downgrade or swap
      // it (e.g. none/RS256 confusion attacks).
      const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] })
      // Turn 20 — logout invalidation: a token whose jti is denylisted
      // (see RevokedToken) is rejected even before its expiry. The guard
      // skips the check on a client generated before the model existed
      // (stale local dev server) instead of breaking every request.
      const { prisma } = require('../prisma.config')
      if (decoded.jti && prisma.revokedToken) {
        const revoked = await prisma.revokedToken.findUnique({
          where: { jtiHash: crypto.createHash('sha256').update(decoded.jti).digest('hex') },
        })
        if (revoked) throw new Error('Token revoked')
      }
      return decoded
    } catch (error) {
      throw new Error('Invalid token')
    }
  }

  async getUserById(userId) {
    const { prisma } = require('../prisma.config')
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      throw new Error('User not found')
    }
    const { password: _pw, ...safeUser } = user
    return safeUser
  }
}

module.exports = AuthService
