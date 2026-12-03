// NutriAI wordmark — the real logo. Replaces the 🥗 emoji that used to stand
// in for a logo on the landing, sign-in card, footer and auth pages.
// Gradient tile + "NUTRIAI" in Clash Display, driven by the shared brand
// tokens in globals.css so the mark is identical everywhere.
export default function Wordmark({ size = 40, showText = true, color = 'var(--text-primary)', gap = 10 }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap, lineHeight: 1 }}>
      <span
        aria-hidden="true"
        style={{
          width: size, height: size, borderRadius: Math.round(size * 0.28),
          background: 'var(--brand-gradient)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          color: '#FFFFFF', fontFamily: "'Clash Display',sans-serif", fontWeight: 800,
          fontSize: Math.round(size * 0.55), flexShrink: 0,
          boxShadow: '0 4px 16px rgba(255,107,94,0.35)',
        }}
      >
        N
      </span>
      {showText && (
        <span style={{
          fontFamily: "'Clash Display',sans-serif", fontWeight: 800,
          letterSpacing: '0.02em', fontSize: Math.round(size * 0.48),
          color, whiteSpace: 'nowrap',
        }}>
          NUTRIAI
        </span>
      )}
    </span>
  )
}
