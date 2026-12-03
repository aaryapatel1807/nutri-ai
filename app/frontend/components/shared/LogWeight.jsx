'use client'
import { useState } from 'react'
import { weight } from '../../lib/api'

// Shared "Log weight" form — used on Dashboard, Profile and Adaptive Coach.
// Posts to the existing POST /api/weight (which also updates the user's
// current weight, so the coach can learn a TDEE from the trend).
// Validation matches the backend (positive number, kg) and the onboarding
// range (30–300 kg); a failed save never pretends it worked.
export default function LogWeight({ defaultValue = '', onSaved, compact = false }) {
  const [value, setValue] = useState(defaultValue === null || defaultValue === undefined ? '' : String(defaultValue))
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)

  const save = async () => {
    const kg = Number(value)
    if (!Number.isFinite(kg) || kg < 30 || kg > 300) {
      setMsg({ ok: false, text: 'Enter a weight between 30 and 300 kg.' })
      return
    }
    setSaving(true)
    setMsg(null)
    try {
      await weight.log(kg)
      setMsg({ ok: true, text: `Saved — ${kg} kg logged for today.` })
      setValue('')
      if (onSaved) onSaved(kg)
    } catch (e) {
      setMsg({ ok: false, text: e.response?.data?.error || 'Could not save your weight — check your connection and try again.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="number"
          inputMode="decimal"
          step="0.1"
          min="30"
          max="300"
          placeholder="Weight (kg)"
          aria-label="Today's weight in kilograms"
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') save() }}
          disabled={saving}
          style={{
            flex: 1, minWidth: 0, padding: compact ? '9px 12px' : '11px 14px',
            background: 'var(--border)', border: '1px solid var(--border)',
            borderRadius: '12px', color: 'var(--text-primary)', fontSize: '0.9rem', outline: 'none',
          }}
        />
        <button
          onClick={save}
          disabled={saving}
          style={{
            border: 'none', borderRadius: '99px', padding: compact ? '9px 16px' : '11px 20px',
            background: 'linear-gradient(135deg,var(--accent),var(--accent-glow))', color: '#fff',
            fontSize: '0.85rem', fontWeight: 700, cursor: saving ? 'wait' : 'pointer',
            opacity: saving ? 0.6 : 1, whiteSpace: 'nowrap',
          }}
        >{saving ? 'Saving…' : 'Log weight'}</button>
      </div>
      {msg && (
        <div style={{ fontSize: '0.78rem', color: msg.ok ? 'var(--pop-lime-deep)' : 'var(--pop-coral)' }}>{msg.text}</div>
      )}
    </div>
  )
}
