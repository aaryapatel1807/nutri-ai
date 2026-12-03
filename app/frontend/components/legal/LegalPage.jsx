'use client'
import Link from 'next/link'

// Shared shell for the static legal/help pages: dark landing theme, honest
// copy only — no invented addresses, emails or promises.
export default function LegalPage({ title, updated, children }) {
  return (
    <div style={{ minHeight: '100vh', background: '#141210', color: '#F5EFE4', fontFamily: "'Satoshi',sans-serif" }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '48px 24px 80px' }}>
        <Link href="/" style={{ color: '#FF7A45', fontWeight: 700, textDecoration: 'none', fontSize: '0.9rem' }}>← Back to NutriAI</Link>
        <h1 style={{ margin: '24px 0 4px', fontSize: '2rem', fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</h1>
        <p style={{ color: '#A8A29E', fontSize: '0.85rem', margin: '0 0 28px' }}>Last updated: {updated}</p>
        <div style={{ lineHeight: 1.75, fontSize: '0.95rem', color: '#D8D2CA' }}>
          {children}
        </div>
        <div style={{ marginTop: 40, paddingTop: 20, borderTop: '1px solid rgba(255,107,94,0.12)', display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: '0.85rem' }}>
          <Link href="/privacy" style={{ color: '#A8A29E' }}>Privacy</Link>
          <Link href="/terms" style={{ color: '#A8A29E' }}>Terms</Link>
          <Link href="/help" style={{ color: '#A8A29E' }}>Help</Link>
          <Link href="/" style={{ color: '#A8A29E' }}>Sign in</Link>
        </div>
      </div>
    </div>
  )
}

export function H({ children }) {
  return <h2 style={{ color: '#FFFFFF', fontSize: '1.15rem', fontWeight: 800, margin: '28px 0 8px' }}>{children}</h2>
}

export function P({ children }) {
  return <p style={{ margin: '0 0 12px' }}>{children}</p>
}
