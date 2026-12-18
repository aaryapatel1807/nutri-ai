// Production-readiness fix pass (18 Dec 2026) — source-level pins, same
// pattern as the trial's slice tests. Run: npx vitest run lib/production-readiness.test.js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const FRONTEND = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (rel) => readFileSync(path.join(FRONTEND, rel), 'utf8')

describe('production readiness', () => {
  it('401 with no stored session does not bounce signed-out visitors home', () => {
    const src = read('lib/api.js')
    expect(src).toMatch(/hadSession = !!\(localStorage\.getItem\(TOKEN_KEY\) \|\| localStorage\.getItem\(REFRESH_KEY\)\)/)
    expect(src).toMatch(/if \(typeof window !== 'undefined' && hadSession\)/)
  })

  it('onboarding has a log-out escape that revokes via auth.logout', () => {
    const src = read('app/onboarding/page.jsx')
    expect(src).toMatch(/handleLogout/)
    expect(src).toMatch(/await auth\.logout\(\)/)
    expect(src).toMatch(/Log out/)
  })

  it('switching auth mode clears the stored auth error (no stale password message)', () => {
    const src = read('app/page.jsx')
    const toggle = src.slice(src.indexOf('const toggleMode'), src.indexOf('const toggleMode') + 600)
    expect(toggle).toMatch(/sessionStorage\.removeItem\('nutriai_auth_error'\)/)
  })

  it('baseline security headers are configured', () => {
    const src = read('next.config.js')
    expect(src).toMatch(/X-Content-Type-Options/)
    expect(src).toMatch(/X-Frame-Options/)
    expect(src).toMatch(/Referrer-Policy/)
    expect(src).toMatch(/camera=\(self\)/)
  })
})
