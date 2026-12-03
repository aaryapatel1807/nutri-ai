'use client'
import { useState, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { auth } from '../../lib/api'
import Wordmark from '../../components/shared/Wordmark'

// Reset password — reached from the emailed link:
// /reset-password?token=<single-use token, 1 hour expiry>
function ResetForm() {
  const params = useSearchParams()
  const token = params.get('token') || ''
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 10) { setError('Password must be at least 10 characters.'); return }
    if (pw !== pw2) { setError('The two passwords do not match.'); return }
    setLoading(true)
    setError('')
    try {
      await auth.resetPassword(token, pw)
      setDone(true)
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not reset the password — please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div>
        <p style={{ color: '#A8A29E', lineHeight: 1.6, fontSize: '0.95rem' }}>
          This page needs a reset link. Open the link from your reset email, or request a new one.
        </p>
        <Link href="/forgot-password" style={{ display: 'block', textAlign: 'center', marginTop: 20, color: '#FF7A45', fontWeight: 700 }}>Request a new reset link</Link>
      </div>
    )
  }

  if (done) {
    return (
      <div>
        <p style={{ color: '#A8A29E', lineHeight: 1.6, fontSize: '0.95rem' }}>
          Your password has been changed. For your safety, every session on every device was signed out — sign in again with your new password.
        </p>
        <Link href="/" style={{ display: 'block', textAlign: 'center', marginTop: 20, color: '#FF7A45', fontWeight: 700 }}>Sign in</Link>
      </div>
    )
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ color: '#A8A29E', lineHeight: 1.6, fontSize: '0.95rem', margin: '0 0 4px' }}>
        Choose a new password (at least 10 characters).
      </p>
      {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#F87171', padding: '12px 14px', borderRadius: 12, fontSize: '0.875rem', textAlign: 'center' }}>{error}</div>}
      <input type="password" placeholder="New password" autoComplete="new-password" required disabled={loading}
        value={pw} onChange={(e) => setPw(e.target.value)}
        style={{ width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: '13px 16px', color: '#FFF7ED', fontSize: '0.95rem', outline: 'none', boxSizing: 'border-box' }} />
      <input type="password" placeholder="Confirm new password" autoComplete="new-password" required disabled={loading}
        value={pw2} onChange={(e) => setPw2(e.target.value)}
        style={{ width: '100%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: '13px 16px', color: '#FFF7ED', fontSize: '0.95rem', outline: 'none', boxSizing: 'border-box' }} />
      <button type="submit" disabled={loading}
        style={{ height: 52, width: '100%', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: '1rem', fontWeight: 800, color: '#fff', background: 'linear-gradient(90deg,#FDB03C,#FF5F6D 55%,#8A63D2)', opacity: loading ? 0.6 : 1 }}>
        {loading ? 'Saving…' : 'Set new password'}
      </button>
    </form>
  )
}

export default function ResetPasswordPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#141210', color: '#F5EFE4', fontFamily: "'Satoshi',sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div style={{ width: '100%', maxWidth: 440, background: 'rgba(20,15,15,0.6)', border: '1px solid rgba(255,160,110,0.35)', borderRadius: 28, padding: '32px', boxSizing: 'border-box', boxShadow: '0 0 90px rgba(255,120,60,0.14), 0 24px 60px rgba(0,0,0,0.45)' }}>
        <div style={{ marginBottom: 12 }}><Wordmark size={40} color="#F5EFE4" /></div>
        <h1 style={{ margin: '0 0 8px', fontSize: '1.5rem', fontWeight: 800 }}>Set a new password</h1>
        <Suspense fallback={<p style={{ color: '#A8A29E' }}>Loading…</p>}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  )
}
