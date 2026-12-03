'use client'
// Route-level error boundary: a render error on this page must never leave
// the user on a dead "Application error" screen with no navigation.
export default function RouteError({ error, reset }) {
  return (
    <div style={{ width:'100%', minHeight:'60vh', display:'flex', alignItems:'center', justifyContent:'center', padding:'24px' }}>
      <div style={{ textAlign:'center', maxWidth:'420px' }}>
        <div style={{ fontSize:'2rem', marginBottom:'12px' }}>😕</div>
        <div style={{ color:'var(--text-primary)', fontWeight:700, fontSize:'1.1rem', marginBottom:'8px' }}>
          Something went wrong on this page
        </div>
        <div style={{ color:'var(--text-muted)', fontSize:'0.9rem', marginBottom:'20px' }}>
          Your data is safe. Try loading the page again, or go back to the dashboard.
        </div>
        <div style={{ display:'flex', gap:'12px', justifyContent:'center', flexWrap:'wrap' }}>
          <button
            onClick={() => reset()}
            style={{ padding:'12px 28px', borderRadius:'99px', border:'none', cursor:'pointer',
              background:'linear-gradient(135deg,var(--pop-coral),var(--pop-amber))', color:'#fff', fontWeight:700, fontSize:'0.9rem' }}
          >Try Again</button>
          <button
            onClick={() => { window.location.href = '/dashboard' }}
            style={{ padding:'12px 28px', borderRadius:'99px', cursor:'pointer',
              background:'transparent', border:'1px solid var(--border)', color:'var(--text-primary)', fontWeight:700, fontSize:'0.9rem' }}
          >Back to Dashboard</button>
        </div>
        {error?.message ? (
          <div style={{ marginTop:'16px', color:'var(--text-muted)', fontSize:'0.75rem', wordBreak:'break-word' }}>
            {String(error.message)}
          </div>
        ) : null}
      </div>
    </div>
  )
}
