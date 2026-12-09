'use client'
import { useState } from 'react'
import Link from 'next/link'
import { auth } from '../../lib/api'
import Wordmark from '../../components/shared/Wordmark'

// Forgot password — the backend endpoint already existed; the sign-in page
// never linked to it. The backend always returns the same generic message
// so the page cannot be used to probe which emails are registered.
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (!email.trim()) { setError('Enter the email you signed up with.'); return }
    setLoading(true)
    setError('')
    try {
      await auth.forgotPassword(email.trim())
      setDone(true)
    } catch {
      // Same generic outcome even on failure — never leak account existence.
      setDone(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontFamily: "'Satoshi',sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div style={{ width: '100%', maxWidth: 440, background: 'var(--bg-card)', border: '1px solid var(--card-border)', borderRadius: 28, padding: '32px', boxSizing: 'border-box', boxShadow: 'var(--shadow)' }}>
        <div style={{ marginBottom: 12 }}><Wordmark size={40} /></div>
        <h1 style={{ margin: '0 0 8px', fontSize: '1.5rem', fontWeight: 800 }}>Forgot your password?</h1>
        {done ? (
          <>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.6, fontSize: '0.95rem' }}>
              If that email is registered, a reset link is on its way. The link works for one hour and can only be used once. Check your spam folder if it does not arrive.
            </p>
            <Link href="/" style={{ display: 'block', textAlign: 'center', marginTop: 20, color: '#FF7A45', fontWeight: 700 }}>Back to sign in</Link>
          </>
        ) : (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.6, fontSize: '0.95rem', margin: '0 0 4px' }}>
              Enter your email and we will send you a link to set a new password.
            </p>
            {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#F87171', padding: '12px 14px', borderRadius: 12, fontSize: '0.875rem', textAlign: 'center' }}>{error}</div>}
            <input type="email" placeholder="Email" autoComplete="email" required disabled={loading}
              value={email} onChange={(e) => setEmail(e.target.value)}
              style={{ width: '100%', background: 'var(--input-bg)', border: '1px solid var(--input-border)', borderRadius: 12, padding: '13px 16px', color: 'var(--text-primary)', fontSize: '0.95rem', outline: 'none', boxSizing: 'border-box' }} />
            <button type="submit" disabled={loading}
              style={{ height: 52, width: '100%', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: '1rem', fontWeight: 800, color: '#fff', background: 'linear-gradient(90deg,#FDB03C,#FF5F6D 55%,#8A63D2)', opacity: loading ? 0.6 : 1 }}>
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
            <Link href="/" style={{ display: 'block', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: 4 }}>Back to sign in</Link>
          </form>
        )}
      </div>
    </div>
  )
}
