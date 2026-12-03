'use client'

export default function MacroBar({ label, current = 0, goal = 1, color = 'var(--accent)' }) {
  const safeGoal = goal > 0 ? goal : 1
  const percent = Math.min((current / safeGoal) * 100, 100)
  return (
    <div style={{ marginBottom: '16px' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: '6px'
      }}>
        <span style={{
          color: 'var(--text-primary)',
          fontSize: '0.85rem',
          fontFamily: "'Satoshi', sans-serif"
        }}>{label}</span>
        <span style={{
          color: color,
          fontSize: '0.85rem',
          fontWeight: 600
        }}>{current}g</span>
      </div>
      <div style={{
        height: '8px',
        background: 'var(--border)',
        borderRadius: '99px',
        overflow: 'hidden'
      }}>
        <div style={{
          height: '100%',
          width: `${percent}%`,
          background: color,
          borderRadius: '99px',
          transition: 'width 1s ease'
        }} />
      </div>
      <div style={{
        color: 'var(--text-muted)',
        fontSize: '0.75rem',
        marginTop: '3px'
      }}>{Math.round(percent)}% of {goal}g</div>
    </div>
  )
}
