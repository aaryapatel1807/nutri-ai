'use client'
import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { auth } from '@/lib/api'
import { needsOnboarding, isPublicPath } from '@/lib/onboarding'

// Turn 14 — onboarding enforced on EVERY app route, not just /dashboard
// (Turn 5 only guarded the dashboard, so a direct /meal-logger or
// /workout link skipped onboarding entirely and rendered flat defaults).
// Mounted once in LayoutContent, so it covers all routes without touching
// each page. Public routes (landing, auth, legal, onboarding itself) are
// never redirected; anonymous visitors (no token) are left alone — the
// page itself handles auth. Demo accounts are exempt. A failed /me call
// fails OPEN (no redirect) so a backend blip can never lock a user out
// of the app; the dashboard's own check still runs as a second layer.
export default function OnboardingGuard() {
  const pathname = usePathname()
  const router = useRouter()
  const checked = useRef(false)

  useEffect(() => {
    if (isPublicPath(pathname)) return
    if (checked.current) return
    let token = null
    try { token = localStorage.getItem('nutriai_token') } catch {}
    if (!token) return
    checked.current = true
    auth.getMe()
      .then(r => { if (needsOnboarding(r.data)) router.replace('/onboarding') })
      .catch(() => { /* fail open — see header */ })
  }, [pathname, router])

  return null
}
