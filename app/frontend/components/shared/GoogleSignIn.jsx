'use client'
import { useEffect, useRef, useState } from 'react'
import { auth } from '../../lib/api'

// "Continue with Google" — Google Identity Services (GIS) button.
//
// The button is Google's own rendered button (their branding rules
// require it): it opens Google's account picker, Google returns an ID
// token, and we send that token to POST /api/auth/google, which verifies
// it server-side before minting our JWT. No password, no redirect — the
// whole flow happens in the page.
//
// The backend is the source of truth for whether Google sign-in is
// available: GET /api/auth/google/config returns the public client ID
// (a public identifier — it ships in the page source of every site using
// GIS). Until GOOGLE_CLIENT_ID is set in Vercel, the endpoint reports
// enabled: false and this component renders nothing, so the login page
// never promises a sign-in method that cannot work.
//
// If the GIS script itself fails to load (offline, blocked), the button
// also stays hidden — the email/password form still works.

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

// One shared load promise: the component mounts once per page, but a
// remount (or StrictMode's double effect) must not inject the script twice.
let gisLoadPromise = null
function loadGisScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.google?.accounts?.id) return Promise.resolve()
  if (gisLoadPromise) return gisLoadPromise
  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', resolve, { once: true })
      existing.addEventListener('error', () => reject(new Error('Google script failed to load')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = resolve
    script.onerror = () => reject(new Error('Google script failed to load'))
    document.head.appendChild(script)
  })
  return gisLoadPromise
}

export default function GoogleSignIn({ isSignIn = true, disabled = false, onSuccess, onError }) {
  const btnRef = useRef(null)
  const [config, setConfig] = useState(null) // null = still loading
  const [ready, setReady] = useState(false)
  const callbacksRef = useRef({ onSuccess, onError })
  callbacksRef.current = { onSuccess, onError }

  // Ask the backend whether Google sign-in is configured.
  useEffect(() => {
    let cancelled = false
    auth.googleConfig()
      .then(({ data }) => { if (!cancelled) setConfig(data) })
      .catch(() => { if (!cancelled) setConfig({ enabled: false, clientId: null }) })
    return () => { cancelled = true }
  }, [])

  // Load GIS and render the official button once we have a client ID.
  useEffect(() => {
    if (!config?.enabled || !config.clientId || !btnRef.current) return
    let cancelled = false
    loadGisScript()
      .then(() => {
        if (cancelled || !btnRef.current) return
        const width = Math.min(400, Math.max(200, btnRef.current.clientWidth || 320))
        window.google.accounts.id.initialize({
          client_id: config.clientId,
          // No One Tap prompt — the button alone, on the user's tap.
          callback: async (response) => {
            try {
              const { data } = await auth.googleLogin(response.credential)
              callbacksRef.current.onSuccess?.(data)
            } catch (err) {
              callbacksRef.current.onError?.(err.response?.data?.error || 'Google sign-in failed')
            }
          },
        })
        window.google.accounts.id.renderButton(btnRef.current, {
          theme: 'outline',
          size: 'large',
          text: isSignIn ? 'signin_with' : 'signup_with',
          width,
        })
        setReady(true)
      })
      .catch(() => { /* GIS unavailable — stay hidden, password form works */ })
    return () => { cancelled = true }
    // Re-render when the mode flips so the button text follows
    // ("Sign in with Google" vs "Sign up with Google").
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, isSignIn])

  if (!config?.enabled) return null
  return (
    <div
      ref={btnRef}
      style={{
        display: 'flex', justifyContent: 'center', marginTop: 14,
        minHeight: ready ? undefined : 0,
        opacity: disabled ? 0.6 : 1, pointerEvents: disabled ? 'none' : 'auto',
      }}
    />
  )
}
