'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { auth } from '@/lib/api'
import GlassCard from '@/components/shared/GlassCard'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'

// Turn 14 — email verification landing page. The link in the verification
// email lands here with ?token=…; the token is consumed by the backend
// (single-use, 24h) and only the backend marks the user verified. This
// page never claims success without the backend saying so.
function VerifyEmailInner() {
  const params = useSearchParams()
  const token = params.get('token')
  const [state, setState] = useState(token ? 'verifying' : 'missing')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    auth.verifyEmail(token)
      .then((r) => { if (!cancelled) { setState('done'); setMessage(r.data?.message || 'Email verified.') } })
      .catch((e) => { if (!cancelled) { setState('error'); setMessage(e.response?.data?.error || 'Verification failed — the link may be invalid or expired.') } })
    return () => { cancelled = true }
  }, [token])

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative" style={{ zIndex: 1 }}>
      <ScenicBackdrop />
      <div className="max-w-[520px] w-full">
        <GlassCard className="w-full p-10 text-center">
          {state === 'verifying' && (
            <>
              <h2 className="font-display text-2xl text-[var(--text-primary)] mb-4">Verifying your email…</h2>
              <p className="text-[var(--text-muted)]">One moment — we&apos;re checking your link.</p>
            </>
          )}
          {state === 'done' && (
            <>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>✅</div>
              <h2 className="font-display text-2xl text-[var(--text-primary)] mb-4">Email verified</h2>
              <p className="text-[var(--text-muted)] mb-6">{message}</p>
              <a href="/dashboard" style={{ display: 'inline-block', padding: '12px 28px', borderRadius: 99, background: 'linear-gradient(135deg,var(--pop-violet),var(--pop-coral))', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Go to your dashboard →</a>
            </>
          )}
          {state === 'error' && (
            <>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>⚠️</div>
              <h2 className="font-display text-2xl text-[var(--text-primary)] mb-4">That link didn&apos;t work</h2>
              <p className="text-[var(--text-muted)] mb-6">{message}</p>
              <p className="text-[var(--text-muted)] text-sm mb-6">Verification links are single-use and expire after 24 hours. Sign in and request a new one from the banner on your dashboard.</p>
              <a href="/" style={{ display: 'inline-block', padding: '12px 28px', borderRadius: 99, background: 'linear-gradient(135deg,var(--pop-violet),var(--pop-coral))', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Back to sign in →</a>
            </>
          )}
          {state === 'missing' && (
            <>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>✉️</div>
              <h2 className="font-display text-2xl text-[var(--text-primary)] mb-4">No verification link</h2>
              <p className="text-[var(--text-muted)] mb-6">This page needs the link from your verification email. Sign in and request a new one from the banner on your dashboard.</p>
              <a href="/" style={{ display: 'inline-block', padding: '12px 28px', borderRadius: 99, background: 'linear-gradient(135deg,var(--pop-violet),var(--pop-coral))', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Back to sign in →</a>
            </>
          )}
        </GlassCard>
      </div>
    </div>
  )
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center p-4">Loading…</div>}>
      <VerifyEmailInner />
    </Suspense>
  )
}
