import Link from 'next/link'

// Friendly 404 (Turn 11): the default Next.js 404 is a bare system page.
// This one keeps the NutriAI look and points the user back somewhere useful.
export default function NotFound() {
  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)',
      fontFamily: "'Satoshi',sans-serif", display: 'flex',
      alignItems: 'center', justifyContent: 'center', padding: '24px',
      boxSizing: 'border-box',
    }}>
      <div style={{ textAlign: 'center', maxWidth: 480 }}>
        <div style={{ fontFamily: "'Clash Display',sans-serif", fontSize: '5rem', fontWeight: 800, lineHeight: 1, color: '#FF8A3C' }}>404</div>
        <h1 style={{ fontFamily: "'Clash Display',sans-serif", fontSize: '1.6rem', fontWeight: 800, margin: '16px 0 8px' }}>
          This page doesn&apos;t exist
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.98rem', lineHeight: 1.6, margin: '0 0 28px' }}>
          The link may be mistyped, or the page may have moved. Your logged
          data is safe — head back and carry on.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/" style={{
            display: 'inline-flex', alignItems: 'center', padding: '13px 28px',
            borderRadius: 14, background: 'linear-gradient(135deg,var(--pop-coral),var(--pop-amber))',
            color: '#fff', fontWeight: 800, textDecoration: 'none', fontSize: '0.95rem',
          }}>
            Back to sign-in
          </Link>
          <Link href="/dashboard" style={{
            display: 'inline-flex', alignItems: 'center', padding: '13px 28px',
            borderRadius: 14, border: '1px solid var(--input-border)',
            color: 'var(--text-primary)', fontWeight: 700, textDecoration: 'none', fontSize: '0.95rem',
          }}>
            Go to dashboard
          </Link>
          <Link href="/help" style={{
            display: 'inline-flex', alignItems: 'center', padding: '13px 28px',
            borderRadius: 14, border: '1px solid var(--input-border)',
            color: 'var(--text-primary)', fontWeight: 700, textDecoration: 'none', fontSize: '0.95rem',
          }}>
            Help
          </Link>
        </div>
      </div>
    </div>
  )
}
