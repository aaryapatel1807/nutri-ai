'use client'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { motion } from 'framer-motion'
import { Bell, Menu, Sun, Moon, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { glowPulse } from '../../lib/animations'
import api, { localDayQuery } from '../../lib/api'
import { tipForGoal } from '../../lib/meal-sync'
import useIsMobile from '../../lib/useIsMobile'
import { useTheme } from './ThemeContext'

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good Morning'
  if (hour < 17) return 'Good Afternoon'
  return 'Good Evening'
}

export default function Navbar({ onMenuClick = () => {}, collapsed = false, onToggleCollapse = () => {} }) {
  const isMobile = useIsMobile()
  const { theme, toggleTheme } = useTheme()
  const pathname = usePathname()
  const [userName, setUserName]     = useState('User')
  const [userInitials, setUserInitials] = useState('U')
  const [streak, setStreak]         = useState(0)
  const [tip, setTip]               = useState(null)

  useEffect(() => {
    try {
      const user = localStorage.getItem('nutriai_user')
      if (user && user !== 'undefined') {
        const parsed = JSON.parse(user)
        const name = parsed.name || 'User'
        setUserName(name)
        setUserInitials(name.split(' ').map(n => n[0]).join('').toUpperCase())
      }
    } catch (e) {}

    // Load real streak from stats API
    api.get('/api/stats')
      .then(res => {
        if (res.data?.streak !== undefined) setStreak(res.data.streak)
      })
      .catch(() => {})
  }, [])

  // Turn 21 — the AI tip used to be fetched ONCE at mount and frozen: a
  // user who logged meals after the navbar mounted kept seeing the
  // at-mount numbers ("You're 2,000 kcal under goal") even after the day
  // total passed the goal. The comparison itself already used the real
  // goal (Turn 14); the bug was staleness. Now the tip re-fetches on
  // every navigation, on window focus, and whenever a meal is added or
  // deleted anywhere (meal-logger dispatches 'nutriai:meals-changed').
  // The comparison is the one shared helper in lib/meal-sync.js, fed by
  // the same /api/meals/today response the totals come from — one
  // authoritative source for calories and goal, with below / equal /
  // above distinguished.
  useEffect(() => {
    let cancelled = false
    const refreshTip = () => {
      api.get(`/api/meals/today?${localDayQuery()}`)
        .then(res => {
          if (cancelled) return
          const data = res.data || {}
          setTip(tipForGoal(data.totalCalories || 0, data.goalCalories ?? null).text)
        })
        .catch(() => {
          if (!cancelled) setTip('Track your meals to get personalized tips!')
        })
    }
    refreshTip()
    const onMealsChanged = () => refreshTip()
    window.addEventListener('nutriai:meals-changed', onMealsChanged)
    window.addEventListener('focus', refreshTip)
    return () => {
      cancelled = true
      window.removeEventListener('nutriai:meals-changed', onMealsChanged)
      window.removeEventListener('focus', refreshTip)
    }
  }, [pathname])

  return (
    <div className="app-chrome app-chrome--merged" style={{
      top: 0,
      left: isMobile ? 0 : (collapsed ? 0 : '260px'),
      right: 0,
      height: isMobile ? '64px' : '80px',
      zIndex: 40,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: isMobile ? '0 12px' : '0 32px',
      transition: 'left 0.3s ease'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
        {/* Left Side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          {isMobile && (
            <button
              onClick={onMenuClick}
              aria-label="Open menu"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-primary)',
                cursor: 'pointer',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0
              }}
            >
              <Menu size={22} />
            </button>
          )}
          {!isMobile && (
            <button
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Minimise sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Minimise sidebar'}
              aria-expanded={!collapsed}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
                borderRadius: '10px'
              }}
            >
              {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
          )}
          <div style={{ minWidth: 0 }}>
          <h1 style={{ fontFamily: "'Clash Display', sans-serif", fontSize: isMobile ? '0.95rem' : '1.2rem', color: 'var(--text-primary)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {getGreeting()}, {userName.split(' ')[0]} 👋
          </h1>
          {tip && !isMobile && (
            <div style={{ marginTop: '4px' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                background: 'var(--border)',
                backdropFilter: 'blur(10px)',
                border: '1px solid var(--border)',
                borderLeft: '2px solid var(--pop-violet)',
                borderRadius: '8px'
              }}>
                <span style={{ fontSize: '0.8rem' }}>🤖</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{tip}</span>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Right Side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* Streak */}
          {streak > 0 && (
            <div style={{
              padding: '4px 12px',
              borderRadius: '99px',
              background: 'rgba(255,107,53,0.1)',
              color: '#FF6B35',
              fontSize: '0.85rem',
              fontWeight: 600,
              border: '1px solid rgba(255,107,53,0.2)'
            }}>
              🔥 {streak}
            </div>
          )}

          {/* Theme toggle */}
          <button
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            title={theme === 'light' ? 'Dark theme' : 'Light theme'}
            style={{
              background: 'var(--track)',
              border: '1px solid var(--border)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              padding: '8px',
              display: 'flex',
              alignItems: 'center',
              borderRadius: '12px'
            }}
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>

          {/* Bell Icon */}
          <button style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            padding: '8px',
            display: 'flex',
            alignItems: 'center'
          }}>
            <Bell size={20} />
          </button>

          {/* Avatar */}
          <motion.div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #F97316, var(--pop-violet))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid rgba(249,115,22,0.5)',
              color: 'var(--text-primary)',
              fontSize: '0.85rem',
              fontWeight: 600
            }}
            animate={glowPulse.animate}
            transition={glowPulse.transition}
          >
            {userInitials}
          </motion.div>
        </div>
      </div>
    </div>
  )
}
