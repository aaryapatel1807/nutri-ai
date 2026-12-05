'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import useIsMobile from '../../lib/useIsMobile'
import { useTheme } from '../../components/shared/ThemeContext'
import api, { auth, isDemoUser, weight as weightApi } from '../../lib/api'
import { mifflinBmr, mifflinTdee, calorieFloorKcal, safetyGate, bmiOf } from '../../lib/nutrition'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'
import LogWeight from '@/components/shared/LogWeight'

/* ══════════ DATA ══════════ */
const AVATAR_STYLES = [
  { id:'warrior', emoji:'⚔️', label:'Warrior',  gradient:'linear-gradient(135deg,#1FA8C9,#FFD700)', ring:'#FFD700' },
  { id:'beast',   emoji:'🦁', label:'Beast',    gradient:'linear-gradient(135deg,#15B2CF,#EF4444)', ring:'#15B2CF' },
  { id:'ninja',   emoji:'🥷', label:'Ninja',    gradient:'linear-gradient(135deg,#1F2937,#7B61FF)', ring:'#7B61FF' },
  { id:'robot',   emoji:'🤖', label:'Robot',    gradient:'linear-gradient(135deg,#4FD3ED,#7B61FF)', ring:'#4FD3ED' },
  { id:'king',    emoji:'👑', label:'King',     gradient:'linear-gradient(135deg,#FFD700,#15B2CF)', ring:'#FFD700' },
  { id:'fire',    emoji:'🔥', label:'Fire',     gradient:'linear-gradient(135deg,#1FA8C9,#EF4444)', ring:'#1FA8C9' },
  { id:'crystal', emoji:'💎', label:'Crystal',  gradient:'linear-gradient(135deg,#7B61FF,#4FD3ED)', ring:'#A78BFA' },
  { id:'galaxy',  emoji:'🌌', label:'Galaxy',   gradient:'linear-gradient(135deg,var(--bg-primary),#A78BFA)', ring:'#A78BFA' },
  { id:'phoenix', emoji:'🦅', label:'Phoenix',  gradient:'linear-gradient(135deg,#1FA8C9,#FFD700)', ring:'#15B2CF' },
  { id:'alien',   emoji:'👽', label:'Alien',    gradient:'linear-gradient(135deg,#B5E5F2,#15B2CF)', ring:'#15B2CF' },
  { id:'demon',   emoji:'😈', label:'Demon',    gradient:'linear-gradient(135deg,#EF4444,#7B61FF)', ring:'#EF4444' },
  { id:'dragon',  emoji:'🐉', label:'Dragon',   gradient:'linear-gradient(135deg,#15B2CF,#7B61FF)', ring:'#15B2CF' },
]

const FRAME_STYLES = [
  { id:'none',    label:'None',     style:'' },
  { id:'gold',    label:'Gold',     style:'3px solid #FFD700' },
  { id:'neon',    label:'Volt',    style:'3px solid #15B2CF' },
  { id:'purple',  label:'Purple',   style:'3px solid #7B61FF' },
  { id:'fire',    label:'Fire',     style:'3px solid #1FA8C9' },
  { id:'rainbow', label:'Rainbow',  style:'3px solid transparent' },
]

const THEMES = [
  { id:'brand',  label:'Aurora Pop', primary:'#FF6B5E', secondary:'#FFB020', accent:'#7B61FF' },
  { id:'gold-rush',   label:'Gold Rush',    primary:'#FFD700', secondary:'#15B2CF', accent:'#1FA8C9' },
  { id:'purple-fire', label:'Purple Fire',  primary:'#7B61FF', secondary:'#A78BFA', accent:'#1FA8C9' },
  { id:'cyber-blue',  label:'Cyber Blue',   primary:'#4FD3ED', secondary:'#60A5FA', accent:'#7B61FF' },
  { id:'blood-orange',label:'Blood Orange', primary:'#1FA8C9', secondary:'#EF4444', accent:'#FFD700' },
  { id:'matrix',      label:'Matrix',       primary:'#B5E5F2', secondary:'#15B2CF', accent:'#4FD3ED' },
]

const FITNESS_GOALS  = ['Muscle Building','Fat Loss','Body Recomposition','Athletic Performance','Endurance','Powerlifting','Flexibility','Maintenance']
const DIET_TYPES     = ['No Restriction','High Protein','Vegetarian','Vegan','Keto','Paleo','Intermittent Fasting','Low Carb','Indian Vegetarian']
const ACTIVITY_OPTS  = [
  { id:'sedentary', emoji:'🛋️', label:'Sedentary',       desc:'Little or no exercise',            multi:1.2   },
  { id:'light',     emoji:'🚶', label:'Lightly Active',   desc:'1–3 days/week',                    multi:1.375 },
  { id:'moderate',  emoji:'🏃', label:'Moderately Active',desc:'3–5 days/week',                    multi:1.55  },
  { id:'very',      emoji:'💪', label:'Very Active',      desc:'6–7 days/week',                    multi:1.725 },
  { id:'extra',     emoji:'🏋️',label:'Athlete',          desc:'2× training/day',                  multi:1.9   },
]
const WORKOUT_DAYS   = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const NOTIF_OPTS     = [
  { id:'meal',    icon:'🍽️', label:'Meal Reminders',    desc:'Daily meal logging nudges'          },
  { id:'workout', icon:'💪', label:'Workout Reminders',  desc:'Time to train alerts'               },
  { id:'water',   icon:'💧', label:'Hydration Alerts',   desc:'Drink water every 2 hours'          },
  { id:'streak',  icon:'🔥', label:'Streak Alerts',      desc:'Keep your streak alive'             },
  { id:'badge',   icon:'🏅', label:'Badge Unlocks',      desc:'Achievement notifications'          },
  { id:'report',  icon:'📊', label:'Weekly Report',      desc:'Sunday progress summary'            },
  { id:'ai',      icon:'🤖', label:'AI Insights',        desc:'Personalized health tips'           },
  { id:'challenge',icon:'⚡',label:'Challenges',         desc:'Challenge progress updates'         },
]
const PRIVACY_OPTS   = [
  { id:'public',    icon:'👥', label:'Public Profile',      desc:'Anyone can view your profile'    },
  { id:'streak',    icon:'🔥', label:'Show Streak',          desc:'Display streak on leaderboard'  },
  { id:'weight',    icon:'⚖️', label:'Weight Progress',      desc:'Share body stats publicly'      },
  { id:'board',     icon:'🏆', label:'Leaderboard',          desc:'Appear in global rankings'      },
  { id:'ailearn',   icon:'🧠', label:'AI Learning',          desc:'Let AI learn from your habits'  },
]
const CONNECTED_APPS = [
  { name:'Apple Health',  icon:'🍎', connected:true,  color:'#FF3B30', desc:'Steps & heart rate syncing'    },
  { name:'Google Fit',    icon:'🏃', connected:false, color:'#4285F4', desc:'Real sync: workouts, sleep, steps, weight' },
  { name:'Fitbit',        icon:'⌚', connected:true,  color:'#00B0B9', desc:'Sleep & activity syncing'       },
  { name:'Strava',        icon:'🚴', connected:false, color:'#FC4C02', desc:'Connect for workout routes'     },
  { name:'MyFitnessPal',  icon:'📱', connected:false, color:'#00AEEF', desc:'Import food database'           },
  { name:'Garmin',        icon:'🗺️', connected:false, color:'#007CC3', desc:'GPS & HRV data'                },
]

/* ══════════ TOGGLE SWITCH ══════════ */
function Toggle({ on, onChange, color='#7B61FF', disabled=false }) {
  return (
    <motion.div
      onClick={disabled ? undefined : onChange}
      style={{
        width:'44px', height:'24px', borderRadius:'99px',
        background: on ? color : 'var(--border)',
        border:`1px solid ${on ? color+'60' : 'var(--track)'}`,
        cursor: disabled ? 'not-allowed' : 'pointer', position:'relative', flexShrink:0,
        boxShadow: on ? `0 0 12px ${color}50` : 'none',
        transition:'all 0.3s', opacity: disabled ? 0.45 : 1,
      }}
      whileTap={disabled ? {} : { scale:0.92 }}
    >
      <motion.div
        animate={{ x: on ? 22 : 2 }}
        transition={{ type:'spring', stiffness:400, damping:25 }}
        style={{
          width:'18px', height:'18px', borderRadius:'50%',
          background:'white', position:'absolute', top:'2px',
          boxShadow:'0 2px 6px var(--shadow-color)'
        }}
      />
    </motion.div>
  )
}

/* ══════════ STAT RING ══════════ */
function StatRing({ value, max, color, size=80, label, unit }) {
  const r     = (size-12)/2
  const circ  = 2*Math.PI*r
  const dash  = (value == null ? 0 : (value/max)*circ)
  return (
    <div style={{ textAlign:'center', position:'relative' }}>
      <svg width={size} height={size} style={{ display:'block', margin:'0 auto' }}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--border)" strokeWidth={10}/>
        <motion.circle
          cx={size/2} cy={size/2} r={r}
          fill="none" stroke={color} strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset:circ }}
          animate={{ strokeDashoffset:circ-dash }}
          transition={{ duration:1.4, ease:'easeOut', delay:0.3 }}
          transform={`rotate(-90 ${size/2} ${size/2})`}
          style={{ filter:`drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center' }}>
        <div style={{ color, fontWeight:800, fontSize:'1rem', fontFamily:"'Clash Display',sans-serif" }}>{value ?? '–'}</div>
        <div style={{ color:'var(--text-muted)', fontSize:'0.6rem' }}>{unit}</div>
      </div>
      <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', marginTop:'6px' }}>{label}</div>
    </div>
  )
}

/* ══════════ MAIN ══════════ */
export default function ProfilePage() {
  const isMobile = useIsMobile()
  const { theme: modeTheme, setTheme: setModeTheme } = useTheme()
  const [activeTab,      setActiveTab]       = useState('profile')
  // Neutral initial state: NO fake persona. Until the backend profile loads,
  // every field is empty and renders as '–' — a null backend value must never
  // display as invented numbers (the old defaults showed 175 cm / 74.8 kg /
  // 2800 kcal for every new user).
  const [profile, setProfile] = useState({
    name:'', username:'',
    email:'', phone:'',
    dob:'', gender:'', location:'',
    height:null, weight:null, targetWeight:null,
    bodyFat:null, muscle:null, bmi:null,
    goal:'', diet:'', activity:'',
    workoutDays:[],
    calorieGoal:null, proteinGoal:null,
    carbGoal:null, fatGoal:null,
    waterGoal:null, sleepGoal:null,
    // Turn 13 — health flags for the coach safety gate (stored on User).
    isPregnant:false, hasDiabetes:false, hasEatingDisorder:false,
  })
  // Avatar/frame are device-local appearance picks (no backend field): they
  // persist in localStorage like the theme, and the UI says so — they used
  // to reset silently on every refresh.
  const [selectedAvatar, setSelectedAvatar]  = useState(() => { try { return localStorage.getItem('nutriai_avatar') || 'warrior' } catch { return 'warrior' } })
  const [selectedFrame,  setSelectedFrame]   = useState(() => { try { return localStorage.getItem('nutriai_frame') || 'gold' } catch { return 'gold' } })
  useEffect(() => { try { localStorage.setItem('nutriai_avatar', selectedAvatar) } catch {} }, [selectedAvatar])
  useEffect(() => { try { localStorage.setItem('nutriai_frame', selectedFrame) } catch {} }, [selectedFrame])
  // Workout-days picks have no backend field either: persist device-locally
  // so they survive refresh (they used to reset silently).
  const workoutDaysLoaded = useRef(false)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('nutriai_workout_days')
      if (raw) { const days = JSON.parse(raw); if (Array.isArray(days)) setProfile(p => ({ ...p, workoutDays: days })) }
    } catch {}
    workoutDaysLoaded.current = true
  }, [])
  useEffect(() => {
    if (!workoutDaysLoaded.current) return
    try { localStorage.setItem('nutriai_workout_days', JSON.stringify(profile.workoutDays)) } catch {}
  }, [profile.workoutDays])
  const [showAvatarModal,setShowAvatarModal] = useState(false)
  const [selectedTheme,  setSelectedTheme]   = useState('brand')
  const [editMode,       setEditMode]        = useState(false)
  // Cancel must discard unsaved edits: snapshot on edit-start, restore on cancel.
  // (Edits used to mutate `profile` directly, so Cancel left them on screen.)
  const editSnapshot = useRef(null)
  const startEdit = () => { editSnapshot.current = { ...profile }; setEditMode(true) }
  const cancelEdit = () => {
    if (editSnapshot.current) setProfile(editSnapshot.current)
    editSnapshot.current = null
    setEditMode(false)
  }
  const [saved,          setSaved]           = useState(false)
  const [apps,           setApps]            = useState(CONNECTED_APPS)

  // ── Google Fit — real OAuth integration (backend: /api/integrations) ──
  const [gfit, setGfit] = useState({ connected:false, lastSyncAt:null, busy:false, msg:null })

  const refreshGfitStatus = async () => {
    try {
      const { data } = await api.get('/api/integrations/google-fit/status')
      if (data?.success) setGfit(g => ({ ...g, connected: !!data.connected, lastSyncAt: data.lastSyncAt || null }))
    } catch { /* backend unreachable / not configured — card stays local */ }
  }

  const connectGfit = async () => {
    setGfit(g => ({ ...g, busy:true, msg:null }))
    try {
      const { data } = await api.get('/api/integrations/google-fit/connect')
      if (data?.url) { window.location.href = data.url; return }
      throw new Error(data?.error || 'Could not start Google Fit connect')
    } catch (e) {
      setGfit(g => ({ ...g, busy:false, msg: `❌ ${e.response?.data?.error || e.message}` }))
    }
  }

  const syncGfit = async () => {
    setGfit(g => ({ ...g, busy:true, msg:null }))
    try {
      const { data } = await api.post('/api/integrations/google-fit/sync')
      const s = data?.summary || {}
      const bits = []
      if (s.workoutsAdded) bits.push(`${s.workoutsAdded} workout${s.workoutsAdded>1?'s':''}`)
      if (s.sleepNights)   bits.push(`${s.sleepNights} sleep night${s.sleepNights>1?'s':''}`)
      if (s.weightKg)      bits.push(`${s.weightKg} kg`)
      setGfit(g => ({ ...g, busy:false, lastSyncAt: data?.lastSyncAt || g.lastSyncAt,
        msg: bits.length
          ? `✅ Synced: ${bits.join(' · ')} · ${Number(s.steps||0).toLocaleString('en-IN')} steps / 7d`
          : '✅ Sync complete — nothing new' }))
    } catch (e) {
      setGfit(g => ({ ...g, busy:false, msg: `❌ ${e.response?.data?.error || e.message}` }))
    }
  }

  const disconnectGfit = async () => {
    setGfit(g => ({ ...g, busy:true, msg:null }))
    try {
      await api.delete('/api/integrations/google-fit/disconnect')
      setGfit(g => ({ ...g, connected:false, lastSyncAt:null, busy:false, msg:'Google Fit disconnected' }))
    } catch (e) {
      setGfit(g => ({ ...g, busy:false, msg: `❌ ${e.response?.data?.error || e.message}` }))
    }
  }

  // Handle the OAuth return: /profile?tab=apps&gfit=connected|error
  useEffect(() => {
    refreshGfitStatus()
    try {
      const q = new URLSearchParams(window.location.search)
      if (q.get('tab') === 'apps') setActiveTab('apps')
      const gf = q.get('gfit')
      if (gf === 'connected') {
        setGfit(g => ({ ...g, connected:true, msg:'✅ Google Fit connected — syncing now…' }))
        window.history.replaceState({}, '', `${window.location.pathname}?tab=apps`)
        syncGfit()
      } else if (gf === 'error') {
        setGfit(g => ({ ...g, msg:`❌ Connection failed: ${q.get('msg') || 'unknown error'}` }))
        window.history.replaceState({}, '', `${window.location.pathname}?tab=apps`)
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [notifs,         setNotifs]          = useState({ meal:true, workout:true, water:true, streak:true, badge:true, report:false, ai:true, challenge:false })
  const [privacyS,       setPrivacyS]        = useState({ public:true, streak:true, weight:false, board:true, ailearn:true })
  const [hovAvatar,      setHovAvatar]       = useState(null)
  const [xpStats, setXpStats] = useState(null)   // real XP/level from /api/badges/xp
  const [realStats, setRealStats] = useState(null) // real counts from /api/stats
  const [weightHistory, setWeightHistory] = useState(null) // null = loading, [] = no logs

  // Real weight history for the trend chart (last 10 logs, chronological).
  // Extracted so Log Weight can refresh it after a save.
  const loadWeightHistory = async () => {
    try {
      const r = await api.get('/api/weight/history')
      const logs = Array.isArray(r.data) ? r.data : []
      setWeightHistory(logs.slice(-10).map(l => ({
        id: l.id,
        date: new Date(l.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        w: l.weight,
      })))
    } catch { setWeightHistory([]) }
  }

  // Turn 14 — weight entries are editable + deletable (the DELETE endpoint
  // existed since Turn 4 but no button ever called it, and there was no
  // edit at all). Delete is two-tap; edit is inline. Both refresh the
  // trend; the backend re-points the profile weight at the newest log.
  const [editingWeightId, setEditingWeightId] = useState(null)
  const [editWeightValue, setEditWeightValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [weightActionMsg, setWeightActionMsg] = useState('')
  const [weightActionBusy, setWeightActionBusy] = useState(false)

  const saveWeightEdit = async (id) => {
    const kg = Number(editWeightValue)
    if (!Number.isFinite(kg) || kg < 30 || kg > 300) {
      setWeightActionMsg('Enter a weight between 30 and 300 kg.')
      return
    }
    setWeightActionBusy(true); setWeightActionMsg('')
    try {
      await weightApi.update(id, kg)
      setEditingWeightId(null); setConfirmDeleteId(null)
      setWeightActionMsg(`Updated — ${kg} kg saved.`)
      await loadWeightHistory()
    } catch (e) {
      setWeightActionMsg(e.response?.data?.error || 'Could not update that entry — try again.')
    } finally { setWeightActionBusy(false) }
  }

  const deleteWeightEntry = async (id) => {
    setWeightActionBusy(true); setWeightActionMsg('')
    try {
      await weightApi.remove(id)
      setConfirmDeleteId(null)
      setWeightActionMsg('Entry deleted.')
      await loadWeightHistory()
    } catch (e) {
      setWeightActionMsg(e.response?.data?.error || 'Could not delete that entry — try again.')
    } finally { setWeightActionBusy(false) }
  }

  const handleResetDemo = async () => {
    if (!resetDemoArmed) {
      setResetDemoArmed(true)
      setResetDemoMsg('Tap again to confirm — this wipes everything you logged in this demo and leaves it empty (sample data included).')
      setTimeout(() => setResetDemoArmed(false), 5000)
      return
    }
    setResettingDemo(true)
    setResetDemoMsg('')
    try {
      await auth.resetDemo()
      try { localStorage.removeItem('nutriai_demo_sample') } catch {}
      setResetDemoMsg('Demo cleared — your demo is empty now. Reloading…')
      setTimeout(() => window.location.reload(), 1200)
    } catch (e) {
      setResetDemoMsg(e?.response?.data?.error || 'Reset failed — please try again.')
      setResetDemoArmed(false)
    } finally {
      setResettingDemo(false)
    }
  }

  // Turn 18 — load the sample week into this demo, on demand. The
  // dashboard labels it "Sample data" so it is never mistaken for the
  // guest's own progress.
  const handleLoadSample = async () => {
    setSeedingDemo(true)
    setSampleMsg('')
    try {
      await auth.seedDemo()
      try { localStorage.setItem('nutriai_demo_sample', '1') } catch {}
      setSampleMsg('Sample data loaded — this is sample data, not your own logs. Reloading…')
      setTimeout(() => window.location.reload(), 1200)
    } catch (e) {
      setSampleMsg(e?.response?.data?.error || 'Could not load sample data — please try again.')
    } finally {
      setSeedingDemo(false)
    }
  }

  // Hydrate from the real backend profile (falls back to cached identity)
  useEffect(() => {
    const applyUser = (u) => {
      if (!u) return
      const name = u.name || ''
      const derivedUsername = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
      // Backend value or null — NEVER fall back to a previous persona value,
      // so an unset field renders as '–' instead of invented numbers.
      setProfile(p => ({
        ...p,
        name,
        username: derivedUsername,
        email: u.email || '',
        phone: u.phone ?? null,
        dob: u.dob || '',
        gender: u.gender || '',
        location: u.location || '',
        height: u.height ?? null,
        weight: u.weight ?? null,
        targetWeight: u.targetWeight ?? null,
        targetWeightPace: u.targetWeightPace ?? null,
        bodyFat: u.bodyFat ?? null,
        muscle: u.muscleMass ?? null,
        goal: u.fitnessGoal || '',
        diet: u.dietType || '',
        activity: u.activityLevel || '',
        calorieGoal: u.calorieGoal ?? null,
        proteinGoal: u.proteinGoal ?? null,
        carbGoal: u.carbGoal ?? null,
        fatGoal: u.fatGoal ?? null,
        waterGoal: u.waterGoal ?? null,
        sleepGoal: u.sleepGoal ?? null,
        isPregnant: !!u.isPregnant,
        hasDiabetes: !!u.hasDiabetes,
        hasEatingDisorder: !!u.hasEatingDisorder,
      }))
    }
    auth.getMe().then(res => applyUser(res.data)).catch(() => {
      try {
        const raw = localStorage.getItem('nutriai_user')
        if (raw && raw !== 'undefined') applyUser(JSON.parse(raw))
      } catch (e) {}
    })
    // Real hero stats: XP/level + counts from the backend, never literals.
    api.get('/api/badges/xp').then(r => setXpStats(r.data)).catch(() => {})
    api.get('/api/stats').then(r => setRealStats(r.data)).catch(() => {})
    loadWeightHistory()
  }, [])

  const theme  = THEMES.find(t=>t.id===selectedTheme) || THEMES[0]
  const avatar = AVATAR_STYLES.find(a=>a.id===selectedAvatar) || AVATAR_STYLES[0]
  const frame  = FRAME_STYLES.find(f=>f.id===selectedFrame)   || FRAME_STYLES[0]

  // TDEE only when all inputs are real; otherwise null → renders as '–'.
  // (Computing from placeholder numbers used to show a fake 2,000+ kcal TDEE
  // for users who never entered their stats.)
  // Turn 13: ONE formula — Mifflin-St Jeor, shared with the coach and
  // onboarding (lib/nutrition.js). Profile used to use Harris-Benedict
  // here, which gave a different number for the same person (70 kg man,
  // 30 y, 175 cm, moderate: Harris-Benedict 1,695 BMR / 2,628 TDEE vs
  // Mifflin 1,649 / 2,556). Cut respects the calorie floor (1,200 women /
  // 1,500 men) and a safety gate forces maintenance, never a deficit.
  const hasBodyStats = profile.weight != null && profile.height != null && profile.dob
  const profileAge = hasBodyStats ? (new Date().getFullYear() - new Date(profile.dob).getFullYear()) : null
  const profileBmi = hasBodyStats ? bmiOf(profile.weight, profile.height) : null
  const tdmr = hasBodyStats
    ? mifflinBmr({ gender: profile.gender, age: profileAge, heightCm: profile.height, weightKg: profile.weight })
    : null
  const tdee = hasBodyStats
    ? mifflinTdee({ gender: profile.gender, age: profileAge, heightCm: profile.height, weightKg: profile.weight, activityLevel: profile.activity })
    : null
  const floorKcal = calorieFloorKcal(profile.gender)
  const gate = safetyGate({ age: profileAge, bmi: profileBmi, isPregnant: profile.isPregnant, hasDiabetes: profile.hasDiabetes, hasEatingDisorder: profile.hasEatingDisorder })
  const cutKcal = tdee == null ? null : (gate.active ? tdee : Math.max(floorKcal, tdee - 300))
  const cutFloored = tdee != null && !gate.active && cutKcal === floorKcal && tdee - 300 < floorKcal

  const card = {
    background: 'var(--glass-bg)',
    backdropFilter: 'blur(26px) saturate(1.6)', WebkitBackdropFilter: 'blur(26px) saturate(1.6)',
    border: '1px solid var(--glass-border)',
    borderRadius: '26px', overflow:'hidden',
  }

  const inp = (key, type='text', placeholder='') => (
    editMode ? (
      <input
        type={type} value={profile[key] ?? ''} placeholder={placeholder}
        onChange={e=>setProfile(p=>({...p,[key]:e.target.value}))}
        style={{
          width:'100%', boxSizing:'border-box',
          background:'var(--border)',
          border:`1px solid ${theme.primary}35`,
          borderRadius:'10px', padding:'9px 13px',
          color:'var(--text-primary)', fontSize:'0.88rem', outline:'none',
          fontFamily:"'Satoshi',sans-serif",
        }}
        onFocus={e=>e.target.style.borderColor=`${theme.primary}70`}
        onBlur={e=>e.target.style.borderColor=`${theme.primary}35`}
      />
    ) : (
      <div style={{ color:'var(--text-faint)', fontSize:'0.88rem', padding:'9px 0' }}>
        {profile[key] || '—'}
      </div>
    )
  )

  const numInp = (key, min, max, step=1) => (
    editMode ? (
      <input
        type="number" value={profile[key] ?? ''} min={min} max={max} step={step}
        onChange={e=>setProfile(p=>({...p,[key]:e.target.value === '' ? null : parseFloat(e.target.value)}))}
        style={{
          width:'100%', boxSizing:'border-box',
          background:'var(--border)',
          border:`1px solid ${theme.primary}35`,
          borderRadius:'10px', padding:'9px 13px',
          color:theme.primary, fontSize:'1rem', outline:'none',
          fontWeight:800, fontFamily:"'Clash Display',sans-serif",
          textAlign:'center'
        }}
        onFocus={e=>e.target.style.borderColor=`${theme.primary}70`}
        onBlur={e=>e.target.style.borderColor=`${theme.primary}35`}
      />
    ) : (
      <div style={{ color:theme.primary, fontFamily:"'Clash Display',sans-serif", fontSize:'1.2rem', fontWeight:800, textAlign:'center' }}>
        {profile[key]}
      </div>
    )
  )

  const fieldLabel = (txt) => (
    <div style={{ color:'var(--text-muted)', fontSize:'0.7rem', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:'4px' }}>
      {txt}
    </div>
  )

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportMsg, setExportMsg] = useState('')
  const [resetDemoMsg, setResetDemoMsg] = useState('')
  const [resetDemoArmed, setResetDemoArmed] = useState(false)
  const [resettingDemo, setResettingDemo] = useState(false)
  // Turn 18 — sample data is opt-in for demos, not the default.
  const [sampleMsg, setSampleMsg] = useState('')
  const [seedingDemo, setSeedingDemo] = useState(false)
  const [resetDataMsg, setResetDataMsg] = useState('')
  const [resetDataArmed, setResetDataArmed] = useState(false)
  const [resettingData, setResettingData] = useState(false)
  const [deleteMsg, setDeleteMsg] = useState('')
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)

  // Turn 11 — Reset All Data: two-tap confirm, then DELETE
  // /api/auth/account/data (wipes meals, workouts, water, weight, sleep,
  // posts, recipes, chats and badges; the account itself stays).
  const handleResetAllData = async () => {
    if (!resetDataArmed) {
      setResetDataArmed(true)
      setResetDataMsg('Tap again to confirm — this permanently wipes everything you have logged.')
      setTimeout(() => setResetDataArmed(false), 5000)
      return
    }
    setResettingData(true)
    setResetDataMsg('')
    try {
      await auth.resetAllData()
      setResetDataMsg('All your logged data has been deleted — reloading…')
      setTimeout(() => window.location.reload(), 1200)
    } catch (e) {
      setResetDataMsg(e?.response?.data?.error || 'Reset failed — please try again.')
      setResetDataArmed(false)
    } finally {
      setResettingData(false)
    }
  }

  // Turn 11 — Delete Account: two-tap confirm, then DELETE
  // /api/auth/account (removes the account and every row it owns). On
  // success local auth state is cleared and the user lands on sign-in.
  const handleDeleteAccount = async () => {
    if (!deleteArmed) {
      setDeleteArmed(true)
      setDeleteMsg('This permanently deletes your account and ALL your data. Tap again to confirm.')
      setTimeout(() => setDeleteArmed(false), 5000)
      return
    }
    setDeletingAccount(true)
    setDeleteMsg('')
    try {
      await auth.deleteAccount()
      await auth.logout()
      window.location.href = '/'
    } catch (e) {
      setDeleteMsg(e?.response?.data?.error || 'Delete failed — please try again.')
      setDeleteArmed(false)
      setDeletingAccount(false)
    }
  }

  // Real data export: fetch the user's own records from existing endpoints
  // and download them as one JSON file. Nothing leaves the device except the
  // API calls the app already makes for these pages.
  const handleExportData = async () => {
    setExporting(true); setExportMsg('')
    try {
      const [me, meals, workouts, water, sleep, weight] = await Promise.all([
        api.get('/api/auth/me').then(r => r.data),
        api.get('/api/meals/today').then(r => r.data),
        api.get('/api/workouts').then(r => r.data),
        api.get('/api/water').then(r => r.data),
        api.get('/api/sleep?days=31').then(r => r.data),
        api.get('/api/weight').then(r => r.data).catch(() => null),
      ])
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), profile: me, mealsToday: meals, workouts, water, sleep, weight }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'nutriai-export.json'
      a.click()
      URL.revokeObjectURL(url)
      setExportMsg('Export downloaded.')
    } catch (e) {
      setExportMsg('Export failed — please try again.')
    } finally {
      setExporting(false)
    }
  }

  const handleSave = async () => {
    setSaving(true); setSaveError('')
    // Client-side mirror of the backend bounds (Turn 11): weight and
    // target weight must be 30–300 kg, water goal 0.1–10 L. The backend
    // enforces the same limits; this just fails fast with a clear message.
    const badWeight = (v) => v != null && v !== '' && (Number(v) < 30 || Number(v) > 300 || !Number.isFinite(Number(v)))
    if (badWeight(profile.weight) || badWeight(profile.targetWeight)) {
      setSaveError('Weight and target weight must be between 30 and 300 kg.')
      setSaving(false)
      return
    }
    if (profile.waterGoal != null && profile.waterGoal !== '' && (Number(profile.waterGoal) < 0.1 || Number(profile.waterGoal) > 10)) {
      setSaveError('Water goal must be between 0.1 and 10 L per day.')
      setSaving(false)
      return
    }
    try {
      // Omit null/undefined fields: the backend rejects null strings (400)
      // and would store null numbers as 0. Only send what the user set.
      const payload = {
        name: profile.name, phone: profile.phone, dob: profile.dob,
        gender: profile.gender, location: profile.location,
        height: profile.height, weight: profile.weight,
        targetWeight: profile.targetWeight, bodyFat: profile.bodyFat,
        muscleMass: profile.muscle,
        fitnessGoal: profile.goal, dietType: profile.diet, activityLevel: profile.activity,
        calorieGoal: profile.calorieGoal, proteinGoal: profile.proteinGoal,
        carbGoal: profile.carbGoal, fatGoal: profile.fatGoal,
        waterGoal: profile.waterGoal, sleepGoal: profile.sleepGoal,
        isPregnant: profile.isPregnant, hasDiabetes: profile.hasDiabetes,
        hasEatingDisorder: profile.hasEatingDisorder,
      }
      for (const k of Object.keys(payload)) {
        if (payload[k] === null || payload[k] === undefined) delete payload[k]
      }
      const res = await auth.updateProfile(payload)
      // keep the cached identity in sync so other pages show the new name
      try {
        const raw = localStorage.getItem('nutriai_user')
        const cached = raw && raw !== 'undefined' ? JSON.parse(raw) : {}
        localStorage.setItem('nutriai_user', JSON.stringify({ ...cached, name: res.data?.name || profile.name, email: res.data?.email || profile.email }))
      } catch {}
      setSaved(true); setEditMode(false)
      setTimeout(() => setSaved(false), 2500)
    } catch (e) {
      setSaveError(e.response?.data?.error || 'Could not save changes')
    } finally {
      setSaving(false)
    }
  }

  return (
      <div style={{ width:'100%', position:'relative', zIndex:1 }}>
        <ScenicBackdrop />

        <div style={{ position:'relative', zIndex:1 }}>

          {/* ═══════════════ HERO CARD ═══════════════ */}
          <motion.div
            initial={{ opacity:0, y:-24 }}
            animate={{ opacity:1, y:0 }}
            transition={{ type:'spring', stiffness:180 }}
            style={{
              ...card, marginBottom:'28px', position:'relative',
              border:`1px solid ${theme.primary}25`,
              boxShadow:`0 0 80px ${theme.primary}08`,
            }}
          >
            {/* BANNER */}
            <div style={{
              height:'130px', position:'relative', overflow:'hidden',
              background:`linear-gradient(135deg, ${theme.primary}18, ${theme.secondary}12, rgba(10,10,20,0.4))` 
            }}>
              {/* Animated banner streaks */}
              {[...Array(5)].map((_,i) => (
                <motion.div key={i}
                  animate={{ x:['-120%','120%'] }}
                  transition={{ duration:5+i*1.2, repeat:Infinity, delay:i*0.8, ease:'linear' }}
                  style={{
                    position:'absolute',
                    top:`${15+i*18}%`, left:0,
                    width:'40%', height:'1px',
                    background:`linear-gradient(90deg,transparent,${theme.primary}40,transparent)`,
                  }}
                />
              ))}
              {/* Floating orbs */}
              {[...Array(3)].map((_,i) => (
                <motion.div key={i}
                  animate={{ y:[0,-12,0], scale:[1,1.15,1], opacity:[0.3,0.6,0.3] }}
                  transition={{ duration:3+i, repeat:Infinity, delay:i*0.6 }}
                  style={{
                    position:'absolute',
                    top:`${20+i*25}%`, left:`${20+i*30}%`,
                    width:`${24+i*8}px`, height:`${24+i*8}px`,
                    borderRadius:'50%',
                    background:`radial-gradient(circle, ${[theme.primary,theme.secondary,theme.accent][i]}40 0%, transparent 70%)`,
                  }}
                />
              ))}

              {/* Theme editor button */}
              <motion.button
                whileHover={{ scale:1.08 }}
                whileTap={{ scale:0.95 }}
                onClick={() => setActiveTab('appearance')}
                style={{
                  position:'absolute', top:'14px', right:'14px',
                  background:'var(--shadow-color)', backdropFilter:'blur(12px)',
                  border:'1px solid var(--border)',
                  borderRadius:'10px', padding:'7px 14px',
                  color:'var(--text-faint)', cursor:'pointer', fontSize:'0.78rem',
                  display:'flex', alignItems:'center', gap:'6px'
                }}
              >🎨 Customize</motion.button>
            </div>

            {/* AVATAR + INFO ROW */}
            <div style={{ padding:'0 32px 28px', display:'flex', alignItems:'flex-end', gap:'24px', marginTop:'-52px', flexWrap:'wrap' }}>

              {/* AVATAR */}
              <div style={{ position:'relative', flexShrink:0 }}>
                <motion.div
                  whileHover={{ scale:1.06 }}
                  whileTap={{ scale:0.96 }}
                  onClick={() => setShowAvatarModal(true)}
                  style={{ cursor:'pointer', position:'relative' }}
                >
                  {/* Spinning ring */}
                  <motion.div
                    animate={{ rotate:360 }}
                    transition={{ duration:12, repeat:Infinity, ease:'linear' }}
                    style={{
                      position:'absolute', inset:'-5px',
                      borderRadius:'50%',
                      background:`conic-gradient(${avatar.ring}, transparent 40%, ${avatar.ring} 60%, transparent)`,
                      opacity:0.7,
                    }}
                  />
                  {/* Avatar circle */}
                  <div style={{
                    width:'100px', height:'100px', borderRadius:'50%',
                    background:avatar.gradient,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize:'3rem', position:'relative', zIndex:1,
                    border: frame.id==='rainbow'
                      ? `3px solid ${avatar.ring}` 
                      : frame.id!=='none'
                        ? frame.style
                        : `3px solid ${avatar.ring}`,
                    boxShadow:`0 0 30px ${avatar.ring}50, 0 8px 32px var(--shadow-color)`,
                  }}>
                    {avatar.emoji}
                  </div>

                  {/* Edit badge */}
                  <motion.div
                    animate={{ opacity:[0.6,1,0.6] }}
                    transition={{ duration:2, repeat:Infinity }}
                    style={{
                      position:'absolute', bottom:2, right:2, zIndex:2,
                      width:'26px', height:'26px', borderRadius:'50%',
                      background:`linear-gradient(135deg,${theme.primary},${theme.secondary})`,
                      display:'flex', alignItems:'center', justifyContent:'center',
                      fontSize:'0.7rem', border:'2px solid rgba(10,10,20,0.9)',
                      boxShadow:`0 0 10px ${theme.primary}60` 
                    }}
                  >✏️</motion.div>
                </motion.div>
              </div>

              {/* NAME & STATS */}
              <div style={{ flex:1, paddingTop:'56px' }}>
                <div style={{ display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap', marginBottom:'4px' }}>
                  <h1 style={{
                    fontFamily:"'Clash Display',sans-serif",
                    fontSize:'1.7rem', fontWeight:900, margin:0,
                    background:`linear-gradient(135deg,white,${theme.primary})`,
                    WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent'
                  }}>{profile.name}</h1>
                  {/* Level badge */}
                  <motion.div
                    animate={{ scale:[1,1.08,1] }}
                    transition={{ duration:2, repeat:Infinity }}
                    style={{
                      background:`${theme.primary}18`,
                      border:`1px solid ${theme.primary}40`,
                      borderRadius:'99px', padding:'4px 14px',
                      color:theme.primary, fontSize:'0.78rem', fontWeight:800,
                      boxShadow:`0 0 14px ${theme.primary}30` 
                    }}
                  >⚡ LV.{xpStats?.level ?? '–'} {xpStats?.levelName || ''}</motion.div>
                </div>
                <div style={{ color:'var(--text-muted)', fontSize:'0.82rem', marginBottom:'8px' }}>
                  @{profile.username || '—'}{profile.location ? ` · ${profile.location}` : ''}
                </div>
                {/* Tagline removed: it had no backend field, so edits were silently lost. */}
              </div>

              {/* QUICK STATS — real backend values, never literals */}
              <div style={{ display:'flex', gap:'12px', paddingTop:'56px', flexWrap:'wrap' }}>
                {[
                  { val:(xpStats?.totalXP ?? 0).toLocaleString('en-GB'), label:'XP',         color:theme.primary  },
                  { val:String(realStats?.streak ?? 0),     label:'Day Streak',  color:'#9DCE2C'      },
                  { val:String(realStats?.totalWorkouts ?? 0), label:'Workouts', color:theme.secondary},
                  { val:String(realStats?.totalBadges ?? 0),  label:'Badges',      color:'#FFD700'      },
                ].map(s => (
                  <div key={s.label} style={{
                    background:'var(--border)',
                    border:'1px solid var(--border)',
                    borderRadius:'14px', padding:'10px 16px', textAlign:'center',
                    minWidth:'64px'
                  }}>
                    <div style={{ color:s.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.2rem', fontWeight:900 }}>{s.val}</div>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginTop:'2px' }}>{s.label}</div>
                  </div>
                ))}
              </div>

              {/* EDIT / SAVE BUTTONS */}
              <div style={{ display:'flex', gap:'10px', paddingTop:'56px' }}>
                {editMode ? (
                  <>
                    <motion.button
                      whileHover={{ scale:1.04, boxShadow:`0 8px 24px ${theme.primary}40` }}
                      whileTap={{ scale:0.96 }}
                      onClick={handleSave}
                      style={{
                        background:`linear-gradient(135deg,${theme.primary},${theme.secondary})`,
                        border:'none', borderRadius:'12px', padding:'10px 22px',
                        color:'#000', fontWeight:800, cursor:'pointer', fontSize:'0.88rem',
                        fontFamily:"'Satoshi',sans-serif"
                      }}
                    >{saving ? '⏳ Saving...' : '💾 Save Changes'}</motion.button>
                    {saveError && (
                      <div style={{ color: '#FF6B6B', fontSize: '0.8rem', alignSelf: 'center' }}>{saveError}</div>
                    )}
                    <motion.button
                      whileHover={{ scale:1.04 }}
                      whileTap={{ scale:0.96 }}
                      onClick={cancelEdit}
                      style={{
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'12px', padding:'10px 18px',
                        color:'var(--text-muted)', cursor:'pointer', fontSize:'0.88rem'
                      }}
                    >Cancel</motion.button>
                  </>
                ) : (
                  <motion.button
                    whileHover={{ scale:1.04 }}
                    whileTap={{ scale:0.96 }}
                    onClick={startEdit}
                    style={{
                      background:'var(--border)',
                      border:`1px solid ${theme.primary}30`,
                      borderRadius:'12px', padding:'10px 20px',
                      color:theme.primary, cursor:'pointer', fontSize:'0.88rem',
                      fontWeight:600, display:'flex', alignItems:'center', gap:'7px'
                    }}
                  >✏️ Edit Profile</motion.button>
                )}
              </div>
            </div>

            {/* SAVE FLASH */}
            <AnimatePresence>
              {saved && (
                <motion.div
                  initial={{ opacity:0, y:20, scale:0.9 }}
                  animate={{ opacity:1, y:0, scale:1 }}
                  exit={{ opacity:0, y:-10 }}
                  style={{
                    position:'absolute', bottom:'20px', left:'50%',
                    transform:'translateX(-50%)',
                    background:'rgba(21, 178, 207,0.15)',
                    border:'1px solid rgba(255, 107, 94,0.4)',
                    borderRadius:'99px', padding:'8px 24px',
                    color:'#FF6B5E', fontWeight:700, fontSize:'0.88rem',
                    boxShadow:'0 0 20px rgba(255, 107, 94,0.3)',
                    display:'flex', alignItems:'center', gap:'8px', zIndex:10
                  }}
                >✅ Profile saved!</motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* ═══════════════ TABS ═══════════════ */}
          <div style={{ display:'flex', gap:'8px', marginBottom:'24px', flexWrap:'wrap' }}>
            {[
              { id:'profile',    label:'👤 Profile',        },
              { id:'body',       label:'💪 Body Stats',     },
              { id:'goals',      label:'🎯 Goals & Diet',   },
              { id:'appearance', label:'🎨 Appearance',     },
              { id:'notifs',     label:'🔔 Notifications',  },
              { id:'privacy',    label:'🔒 Privacy',        },
              { id:'apps',       label:'🔗 Connected Apps', },
            ].map(tab => (
              <motion.button key={tab.id}
                whileHover={{ scale:1.04 }}
                whileTap={{ scale:0.96 }}
                onClick={()=>setActiveTab(tab.id)}
                style={{
                  padding:'9px 20px', borderRadius:'12px', cursor:'pointer',
                  border: activeTab===tab.id ? 'none' : '1px solid var(--border)',
                  background: activeTab===tab.id
                    ? `linear-gradient(135deg,${theme.primary},${theme.secondary})` 
                    : 'var(--bg-card)',
                  color: activeTab===tab.id ? '#000' : 'var(--text-muted)',
                  fontWeight: activeTab===tab.id ? 800 : 400,
                  fontSize:'0.84rem', fontFamily:"'Satoshi',sans-serif"
                }}
              >{tab.label}</motion.button>
            ))}
          </div>

          <AnimatePresence mode="wait">

            {/* ═══════════════ PROFILE TAB ═══════════════ */}
            {activeTab==='profile' && (
              <motion.div key="profile"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'20px' }}>

                  {/* Personal Info */}
                  <div style={{ ...card, padding:'28px' }}>
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', margin:'0 0 20px', gap:'10px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:0 }}>
                        👤 Personal Information
                      </h3>
                      {editMode ? (
                        <div style={{ display:'flex', gap:'8px' }}>
                          <motion.button
                            whileHover={{ scale:1.04 }}
                            whileTap={{ scale:0.96 }}
                            onClick={handleSave}
                            style={{
                              background:`linear-gradient(135deg,${theme.primary},${theme.secondary})`,
                              border:'none', borderRadius:'10px', padding:'7px 14px',
                              color:'#000', fontWeight:800, cursor:'pointer', fontSize:'0.8rem',
                              fontFamily:"'Satoshi',sans-serif"
                            }}
                          >{saving ? '⏳ Saving...' : '💾 Save'}</motion.button>
                          <motion.button
                            whileHover={{ scale:1.04 }}
                            whileTap={{ scale:0.96 }}
                            onClick={cancelEdit}
                            style={{
                              background:'var(--border)',
                              border:'1px solid var(--border)',
                              borderRadius:'10px', padding:'7px 12px',
                              color:'var(--text-muted)', cursor:'pointer', fontSize:'0.8rem'
                            }}
                          >Cancel</motion.button>
                        </div>
                      ) : (
                        <motion.button
                          whileHover={{ scale:1.04 }}
                          whileTap={{ scale:0.96 }}
                          onClick={startEdit}
                          style={{
                            background:'var(--border)',
                            border:`1px solid ${theme.primary}30`,
                            borderRadius:'10px', padding:'7px 14px',
                            color:theme.primary, cursor:'pointer', fontSize:'0.8rem',
                            fontWeight:600, display:'flex', alignItems:'center', gap:'6px'
                          }}
                        >✏️ Edit</motion.button>
                      )}
                    </div>
                    {[
                      { label:'Full Name',       key:'name'     },
                      { label:'Username',        key:'username' },
                      { label:'Email Address',   key:'email',   type:'email' },
                      { label:'Phone Number',    key:'phone',   type:'tel'   },
                      { label:'Date of Birth',   key:'dob',     type:'date'  },
                      { label:'Location',        key:'location' },
                    ].map(f => (
                      <div key={f.key} style={{ marginBottom:'14px' }}>
                        {fieldLabel(f.label)}
                        {inp(f.key, f.type||'text')}
                      </div>
                    ))}
                    {/* Gender */}
                    <div>
                      {fieldLabel('Gender')}
                      {editMode ? (
                        <div style={{ display:'flex', gap:'8px', marginTop:'4px' }}>
                          {['Male','Female','Other'].map(g => (
                            <motion.button key={g}
                              whileHover={{ scale:1.05 }}
                              whileTap={{ scale:0.95 }}
                              onClick={()=>setProfile(p=>({...p,gender:g}))}
                              style={{
                                flex:1, padding:'8px',
                                background: profile.gender===g ? `${theme.primary}20` : 'var(--border)',
                                border:`1px solid ${profile.gender===g ? theme.primary+'50' : 'var(--border)'}`,
                                borderRadius:'10px', color: profile.gender===g ? theme.primary : 'var(--text-muted)',
                                fontWeight: profile.gender===g ? 700 : 400,
                                cursor:'pointer', fontSize:'0.82rem'
                              }}
                            >{g}</motion.button>
                          ))}
                        </div>
                      ) : (
                        <div style={{ color:'var(--text-faint)', fontSize:'0.88rem', padding:'9px 0' }}>{profile.gender}</div>
                      )}
                    </div>
                  </div>

                  {/* Right column */}
                  <div style={{ display:'flex', flexDirection:'column', gap:'20px' }}>

                    {/* Account Info */}
                    <div style={{ ...card, padding:'28px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 20px' }}>
                        🔐 Account
                      </h3>
                      {[
                        { label:'Member Since', val: realStats?.memberSince ? new Date(realStats.memberSince).toLocaleDateString('en-GB', { day:'numeric', month:'long', year:'numeric' }) : '—',  icon:'📅', color:theme.primary  },
                        { label:'Plan',          val:'Free',    icon:'⭐', color:'#FFD700'      },
                        { label:'Workouts',      val:`${realStats?.totalWorkouts ?? 0} completed`,     icon:'🏋️',color:theme.secondary},
                        { label:'Meals Logged',  val:`${realStats?.totalMeals ?? 0} meals`,         icon:'🍽️',color:'#B5E5F2'      },
                        { label:'Badges',        val:`${realStats?.totalBadges ?? 0} earned`,  icon:'🏅', color:'#A78BFA'     },
                      ].map(s => (
                        <div key={s.label} style={{
                          display:'flex', justifyContent:'space-between', alignItems:'center',
                          padding:'10px 0', borderBottom:'1px solid var(--border)'
                        }}>
                          <span style={{ color:'var(--text-muted)', fontSize:'0.82rem' }}>{s.icon} {s.label}</span>
                          <span style={{ color:s.color, fontWeight:700, fontSize:'0.82rem' }}>{s.val}</span>
                        </div>
                      ))}
                    </div>

                    {/* Danger zone — Export, Reset All Data and Delete
                        Account are all real (Turn 11): they call
                        DELETE /api/auth/account/data and /api/auth/account.
                        Both use the same two-tap confirm as Reset demo. */}
                    <div style={{ ...card, padding:'24px', border:'1px solid rgba(239,68,68,0.15)' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color:'#EF4444', fontSize:'0.95rem', fontWeight:700, margin:'0 0 14px', display:'flex', alignItems:'center', gap:'6px' }}>
                        ⚠️ Danger Zone
                      </h3>
                      <div style={{
                        display:'flex', justifyContent:'space-between', alignItems:'center',
                        padding:'10px 0', borderBottom:'1px solid var(--border)'
                      }}>
                        <div>
                          <div style={{ color:'var(--text-faint)', fontSize:'0.82rem', fontWeight:600 }}>Export Data</div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>Download your profile, meals, workouts, water & sleep as JSON</div>
                          {exportMsg && <div style={{ color: exportMsg.startsWith('Export failed') ? '#EF4444' : '#9DCE2C', fontSize:'0.72rem', marginTop:'4px' }}>{exportMsg}</div>}
                        </div>
                        <motion.button
                          whileHover={{ scale:1.05, background:'rgba(79,211,237,0.1)' }}
                          whileTap={{ scale:0.95 }}
                          disabled={exporting}
                          onClick={handleExportData}
                          style={{
                            background:'transparent',
                            border:'1px solid rgba(79,211,237,0.3)',
                            borderRadius:'8px', padding:'5px 14px',
                            color:'#4FD3ED', cursor: exporting ? 'wait' : 'pointer', fontSize:'0.75rem', fontWeight:600,
                            opacity: exporting ? 0.6 : 1,
                          }}
                        >{exporting ? '…' : 'Export'}</motion.button>
                      </div>
                      {isDemoUser(profile) && (
                        <div style={{
                          display:'flex', justifyContent:'space-between', alignItems:'center',
                          padding:'10px 0', borderBottom:'1px solid var(--border)',
                        }}>
                          <div>
                            <div style={{ color:'var(--text-faint)', fontSize:'0.82rem', fontWeight:600 }}>Load Sample Data</div>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>Fill this demo with a sample week of meals & workouts, clearly labelled as sample data — your own logs stay untouched</div>
                            {sampleMsg && <div style={{ color: sampleMsg.startsWith('Sample data loaded') ? '#9DCE2C' : '#FFB020', fontSize:'0.72rem', marginTop:'4px' }}>{sampleMsg}</div>}
                          </div>
                          <motion.button
                            whileHover={{ scale:1.05 }}
                            whileTap={{ scale:0.95 }}
                            disabled={seedingDemo}
                            onClick={handleLoadSample}
                            style={{
                              background:'transparent',
                              border:'1px solid rgba(79,211,237,0.3)',
                              borderRadius:'8px', padding:'5px 14px',
                              color:'#4FD3ED', cursor: seedingDemo ? 'wait' : 'pointer', fontSize:'0.75rem', fontWeight:600,
                              opacity: seedingDemo ? 0.6 : 1, whiteSpace:'nowrap',
                            }}
                          >{seedingDemo ? 'Loading…' : 'Load sample'}</motion.button>
                        </div>
                      )}
                      {isDemoUser(profile) && (
                        <div style={{
                          display:'flex', justifyContent:'space-between', alignItems:'center',
                          padding:'10px 0', borderBottom:'1px solid var(--border)',
                        }}>
                          <div>
                            <div style={{ color:'var(--text-faint)', fontSize:'0.82rem', fontWeight:600 }}>Reset Demo Data</div>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>Wipe everything you logged in this demo (sample data included) and leave it empty</div>
                            {resetDemoMsg && <div style={{ color: resetDemoMsg.startsWith('Demo cleared') ? '#9DCE2C' : '#FFB020', fontSize:'0.72rem', marginTop:'4px' }}>{resetDemoMsg}</div>}
                          </div>
                          <motion.button
                            whileHover={{ scale:1.05 }}
                            whileTap={{ scale:0.95 }}
                            disabled={resettingDemo}
                            onClick={handleResetDemo}
                            style={{
                              background: resetDemoArmed ? '#EF4444' : 'transparent',
                              border:'1px solid rgba(239,68,68,0.4)',
                              borderRadius:'8px', padding:'5px 14px',
                              color: resetDemoArmed ? '#fff' : '#EF4444', cursor: resettingDemo ? 'wait' : 'pointer', fontSize:'0.75rem', fontWeight:600,
                              opacity: resettingDemo ? 0.6 : 1, whiteSpace:'nowrap',
                            }}
                          >{resettingDemo ? 'Resetting…' : resetDemoArmed ? 'Tap to confirm' : 'Reset demo'}</motion.button>
                        </div>
                      )}
                      <div style={{
                        display:'flex', justifyContent:'space-between', alignItems:'center',
                        padding:'10px 0', borderBottom:'1px solid var(--border)',
                      }}>
                        <div>
                          <div style={{ color:'var(--text-faint)', fontSize:'0.82rem', fontWeight:600 }}>Reset All Data</div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>Permanently wipe your logged meals, workouts, water, sleep, weight & posts — your account stays</div>
                          {resetDataMsg && <div style={{ color: resetDataMsg.startsWith('All your logged data') ? '#9DCE2C' : '#FFB020', fontSize:'0.72rem', marginTop:'4px' }}>{resetDataMsg}</div>}
                        </div>
                        <motion.button
                          whileHover={{ scale:1.05 }}
                          whileTap={{ scale:0.95 }}
                          disabled={resettingData}
                          onClick={handleResetAllData}
                          style={{
                            background: resetDataArmed ? '#EF4444' : 'transparent',
                            border:'1px solid rgba(239,68,68,0.4)',
                            borderRadius:'8px', padding:'5px 14px',
                            color: resetDataArmed ? '#fff' : '#EF4444', cursor: resettingData ? 'wait' : 'pointer', fontSize:'0.75rem', fontWeight:600,
                            opacity: resettingData ? 0.6 : 1, whiteSpace:'nowrap',
                          }}
                        >{resettingData ? 'Resetting…' : resetDataArmed ? 'Tap to confirm' : 'Reset all data'}</motion.button>
                      </div>
                      <div style={{
                        display:'flex', justifyContent:'space-between', alignItems:'center',
                        padding:'10px 0',
                      }}>
                        <div>
                          <div style={{ color:'var(--text-faint)', fontSize:'0.82rem', fontWeight:600 }}>Delete Account</div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>Permanently remove your account and everything in it — this cannot be undone</div>
                          {deleteMsg && <div style={{ color:'#FFB020', fontSize:'0.72rem', marginTop:'4px' }}>{deleteMsg}</div>}
                        </div>
                        <motion.button
                          whileHover={{ scale:1.05 }}
                          whileTap={{ scale:0.95 }}
                          disabled={deletingAccount}
                          onClick={handleDeleteAccount}
                          style={{
                            background: deleteArmed ? '#EF4444' : 'transparent',
                            border:'1px solid rgba(239,68,68,0.4)',
                            borderRadius:'8px', padding:'5px 14px',
                            color: deleteArmed ? '#fff' : '#EF4444', cursor: deletingAccount ? 'wait' : 'pointer', fontSize:'0.75rem', fontWeight:600,
                            opacity: deletingAccount ? 0.6 : 1, whiteSpace:'nowrap',
                          }}
                        >{deletingAccount ? 'Deleting…' : deleteArmed ? 'Tap to confirm' : 'Delete account'}</motion.button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════ BODY STATS TAB ═══════════════ */}
            {activeTab==='body' && (
              <motion.div key="body"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                {/* Rings row */}
                <div style={{ ...card, padding:'32px', marginBottom:'20px', border:`1px solid ${theme.primary}15` }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', fontWeight:700, margin:'0 0 24px' }}>
                    📊 Body Composition
                  </h3>
                  <div style={{ display:'flex', justifyContent:'space-around', flexWrap:'wrap', gap:'20px', marginBottom:'28px' }}>
                    <StatRing value={profile.weight}       max={120}  color={theme.primary}   label='Weight'     unit='kg'  />
                    <StatRing value={profile.bodyFat}      max={40}   color='#7B61FF'          label='Body Fat'   unit='%'   />
                    <StatRing value={profile.muscle}       max={80}   color='#9DCE2C'          label='Muscle'     unit='kg'  />
                    <StatRing value={profile.bmi}          max={40}   color={theme.secondary}  label='BMI'        unit=''    />
                    <StatRing value={profile.waterGoal}    max={5}    color='#4FD3ED'          label='Water Goal' unit='L'   />
                    <StatRing value={profile.sleepGoal}    max={10}   color='#A78BFA'          label='Sleep Goal' unit='hrs' />
                  </div>

                  {/* Editable stat boxes */}
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(140px, 1fr))', gap:'14px' }}>
                    {[
                      { label:'Height (cm)',    key:'height',       color:theme.primary  },
                      { label:'Weight (kg)',    key:'weight',       color:theme.secondary },
                      { label:'Target (kg)',    key:'targetWeight', color:'#FFB020'      },
                      { label:'Body Fat (%)',   key:'bodyFat',      color:'#7B61FF'      },
                      { label:'Muscle (kg)',    key:'muscle',       color:'#9DCE2C'      },
                      { label:'BMI',            key:'bmi',          color:'#4FD3ED'      },
                      { label:'Water Goal (L)', key:'waterGoal',    color:'#60A5FA'      },
                      { label:'Sleep Goal (h)', key:'sleepGoal',    color:'#A78BFA'      },
                    ].map(f => (
                      <div key={f.key} style={{
                        background:`${f.color}06`,
                        border:`1px solid ${f.color}18`,
                        borderRadius:'16px', padding:'16px', textAlign:'center'
                      }}>
                        {fieldLabel(f.label)}
                        {numInp(f.key, 0, 999, 0.1)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* TDEE Calculator */}
                <div style={{ ...card, padding:'28px', marginBottom:'20px', background:`${theme.primary}05`, border:`1px solid ${theme.primary}20` }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>
                    🔥 Auto-Calculated TDEE
                  </h3>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:'14px' }}>
                    {[
                      { label:'BMR',            val:tdmr == null ? '–' : Math.round(tdmr), color:'var(--text-muted)',      unit:'kcal', icon:'💤' },
                      { label:'TDEE',           val:tdee ?? '–',             color:theme.primary,  unit:'kcal', icon:'🔥' },
                      { label:'Cut (-300)',      val:cutKcal ?? '–',         color:'#4FD3ED',      unit:'kcal', icon:'📉' },
                      { label:'Bulk (+300)',     val:tdee == null ? '–' : tdee+300,         color:'#FF6B5E',      unit:'kcal', icon:'📈' },
                    ].map(s => (
                      <motion.div key={s.label}
                        whileHover={{ y:-4, boxShadow:`0 8px 24px ${s.color}25` }}
                        style={{
                          background:`${s.color}08`,
                          border:`1px solid ${s.color}20`,
                          borderRadius:'16px', padding:'16px', textAlign:'center'
                        }}
                      >
                        <div style={{ fontSize:'1.4rem', marginBottom:'6px' }}>{s.icon}</div>
                        <div style={{ color:s.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.5rem', fontWeight:900 }}>{s.val.toLocaleString()}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.7rem', marginTop:'2px' }}>{s.label} · {s.unit}</div>
                      </motion.div>
                    ))}
                  </div>
                  <div style={{ marginTop:'12px', fontSize:'0.78rem', color:'var(--text-muted)', lineHeight:1.6 }}>
                    BMR &amp; TDEE use Mifflin-St Jeor — the same formula as the coach and onboarding.
                    {cutFloored && <> Cut is raised to the {floorKcal.toLocaleString('en-GB')} kcal/day minimum — a −300 deficit would go below it.</>}
                    {gate.active && <> ⚕️ Health flag set: the coach will not prescribe a deficit. Talk to a clinician before aiming for weight loss.</>}
                  </div>
                </div>

                {/* Health & safety — Turn 13. These flags drive the coach
                    safety gate (maintenance calories, clinician message).
                    Shown in view mode, editable in edit mode. */}
                <div style={{ ...card, padding:'28px', marginBottom:'20px', border: gate.active ? '1px solid rgba(255,176,32,0.45)' : undefined }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 8px' }}>
                    ⚕️ Health &amp; Safety
                  </h3>
                  <p style={{ margin:'0 0 14px', fontSize:'0.82rem', color:'var(--text-muted)', lineHeight:1.6 }}>
                    Only used to set safe calorie targets — never shared. If any applies, the coach sets maintenance calories and asks you to talk to a clinician before any deficit.
                  </p>
                  {[
                    { key:'isPregnant', label:'I am pregnant', show: profile.gender === 'Female' },
                    { key:'hasDiabetes', label:'I have diabetes', show: true },
                    { key:'hasEatingDisorder', label:'I have a history of an eating disorder', show: true },
                  ].filter(f => f.show).map(f => (
                    <label key={f.key} style={{ display:'flex', alignItems:'center', gap:'10px', padding:'8px 0', fontSize:'0.88rem', color:'var(--text-faint)', cursor: editMode ? 'pointer' : 'default' }}>
                      <input
                        type="checkbox"
                        checked={!!profile[f.key]}
                        disabled={!editMode}
                        onChange={e => setProfile(p => ({ ...p, [f.key]: e.target.checked }))}
                      />
                      {f.label}
                    </label>
                  ))}
                  {gate.active && gate.reasons.map(r => (
                    <div key={r.code} style={{ marginTop:'8px', fontSize:'0.82rem', color:'#FFB020', lineHeight:1.6 }}>⚕️ {r.text}</div>
                  ))}
                  {!gate.active && (
                    <div style={{ marginTop:'8px', fontSize:'0.82rem', color:'var(--text-muted)' }}>No health flags set — targets use the standard {floorKcal.toLocaleString('en-GB')} kcal/day minimum.</div>
                  )}
                </div>

                {/* Weight progress chart — real logs from /api/weight/history */}
                <div style={{ ...card, padding:'28px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>
                    📈 Weight Trend
                  </h3>
                  <div style={{ marginBottom:'20px' }}>
                    <LogWeight onSaved={loadWeightHistory} />
                  </div>
                  {weightHistory === null ? (
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', padding:'20px 0', textAlign:'center' }}>Loading…</div>
                  ) : weightHistory.length === 0 ? (
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', padding:'20px 0', textAlign:'center' }}>
                      No weight logs yet — log your weight to see your trend here.
                    </div>
                  ) : (
                  <>
                  <div style={{ display:'flex', alignItems:'flex-end', gap:'14px', height:'100px', marginBottom:'10px' }}>
                    {weightHistory.map((d,i) => {
                      const ws = weightHistory.map(x => x.w)
                      const minW = Math.min(...ws) - 1, maxW = Math.max(...ws) + 1
                      const pct = maxW === minW ? 0.5 : (d.w-minW)/(maxW-minW)
                      const h   = Math.max(20, pct*90+10)
                      return (
                        <div key={d.date + i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:'4px' }}>
                          <div style={{ color:theme.primary, fontSize:'0.68rem', fontWeight:600 }}>{d.w}</div>
                          <motion.div
                            initial={{ height:0 }}
                            animate={{ height:h }}
                            transition={{ delay:i*0.08, duration:0.6, type:'spring' }}
                            style={{
                              width:'100%', borderRadius:'6px 6px 0 0',
                              background: i===weightHistory.length-1
                                ? `linear-gradient(180deg,${theme.primary},${theme.primary}60)`
                                : `linear-gradient(180deg,${theme.secondary}80,${theme.secondary}30)`,
                              boxShadow: i===weightHistory.length-1 ? `0 0 12px ${theme.primary}50` : 'none'
                            }}
                          />
                        </div>
                      )
                    })}
                  </div>
                  <div style={{ display:'flex', justifyContent:'space-between' }}>
                    {weightHistory.map((d,i) => (
                      <div key={d.date + i} style={{ color:'var(--text-muted)', fontSize:'0.68rem', flex:1, textAlign:'center' }}>{d.date}</div>
                    ))}
                  </div>
                  {/* Turn 14 — edit / delete past entries. A typo'd weigh-in
                      used to be permanent: the delete endpoint existed but no
                      button called it, and there was no edit at all. */}
                  <div style={{ marginTop:'16px', borderTop:'1px solid var(--border)', paddingTop:'12px' }}>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', fontWeight:700, letterSpacing:'.08em', marginBottom:'8px' }}>ENTRIES — TAP TO CORRECT</div>
                    {[...weightHistory].reverse().map((d) => (
                      <div key={d.id || d.date} style={{ display:'flex', alignItems:'center', gap:'8px', padding:'6px 0', borderBottom:'1px solid var(--border)' }}>
                        <span style={{ color:'var(--text-primary)', fontSize:'0.85rem', fontWeight:600, minWidth:'70px' }}>{d.w} kg</span>
                        <span style={{ color:'var(--text-muted)', fontSize:'0.8rem', flex:1 }}>{d.date}</span>
                        {editingWeightId === d.id ? (
                          <>
                            <input
                              type="number" step="0.1" min="30" max="300" aria-label="Corrected weight in kilograms"
                              value={editWeightValue}
                              onChange={(e) => setEditWeightValue(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') saveWeightEdit(d.id) }}
                              disabled={weightActionBusy}
                              style={{ width:'80px', padding:'6px 8px', background:'var(--border)', border:'1px solid var(--border)', borderRadius:'8px', color:'var(--text-primary)', fontSize:'0.85rem', outline:'none' }}
                            />
                            <button onClick={() => saveWeightEdit(d.id)} disabled={weightActionBusy} style={{ border:'none', background:'none', color:'#7AA81E', fontSize:'0.8rem', fontWeight:700, cursor:'pointer' }}>Save</button>
                            <button onClick={() => { setEditingWeightId(null); setConfirmDeleteId(null) }} style={{ border:'none', background:'none', color:'var(--text-muted)', fontSize:'0.8rem', cursor:'pointer' }}>Cancel</button>
                          </>
                        ) : confirmDeleteId === d.id ? (
                          <>
                            <span style={{ color:'#FF6B5E', fontSize:'0.8rem' }}>Delete this entry?</span>
                            <button onClick={() => deleteWeightEntry(d.id)} disabled={weightActionBusy} style={{ border:'none', background:'none', color:'#FF6B5E', fontSize:'0.8rem', fontWeight:700, cursor:'pointer' }}>Delete</button>
                            <button onClick={() => setConfirmDeleteId(null)} style={{ border:'none', background:'none', color:'var(--text-muted)', fontSize:'0.8rem', cursor:'pointer' }}>Keep</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => { setEditingWeightId(d.id); setEditWeightValue(String(d.w)); setConfirmDeleteId(null); setWeightActionMsg('') }} style={{ border:'none', background:'none', color:'var(--text-muted)', fontSize:'0.8rem', cursor:'pointer' }}>✏️ Edit</button>
                            <button onClick={() => { setConfirmDeleteId(d.id); setEditingWeightId(null); setWeightActionMsg('') }} style={{ border:'none', background:'none', color:'var(--text-muted)', fontSize:'0.8rem', cursor:'pointer' }}>🗑️ Delete</button>
                          </>
                        )}
                      </div>
                    ))}
                    {weightActionMsg && (
                      <div style={{ fontSize:'0.78rem', marginTop:'8px', color: weightActionMsg.startsWith('Enter') || weightActionMsg.startsWith('Could') ? '#FF6B5E' : '#7AA81E' }}>{weightActionMsg}</div>
                    )}
                  </div>
                  </>
                  )}
                </div>
              </motion.div>
            )}

            {/* ═══════════════ GOALS & DIET TAB ═══════════════ */}
            {activeTab==='goals' && (
              <motion.div key="goals"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'20px' }}>

                  {/* Fitness Goal */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>🎯 Fitness Goal</h3>
                    {/* Turn 14 — the pace chosen in onboarding step 6, shown
                        next to the target it drives. Read-only here; re-run
                        onboarding (or edit target weight above) to change it. */}
                    {profile.targetWeightPace ? (
                      <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', marginBottom:'14px' }}>
                        Target {profile.targetWeight ?? '—'} kg at <b style={{ color:'var(--text-primary)' }}>{profile.targetWeightPace} kg/week</b>
                        {profile.targetWeight && profile.weight ? ` · ~${Math.max(1, Math.round(Math.abs(profile.targetWeight - profile.weight) / profile.targetWeightPace))} weeks to go` : ''}
                      </div>
                    ) : profile.targetWeight ? (
                      <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', marginBottom:'14px' }}>
                        Target {profile.targetWeight} kg · maintaining (no pace set)
                      </div>
                    ) : null}
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'8px' }}>
                      {FITNESS_GOALS.map(g => (
                        <motion.button key={g}
                          whileHover={{ scale:1.03 }}
                          whileTap={{ scale:0.97 }}
                          onClick={()=>setProfile(p=>({...p,goal:g}))}
                          style={{
                            padding:'10px 12px',
                            background: profile.goal===g ? `${theme.primary}18` : 'var(--border)',
                            border:`1px solid ${profile.goal===g ? theme.primary+'50' : 'var(--border)'}`,
                            borderRadius:'12px', color: profile.goal===g ? theme.primary : 'var(--text-muted)',
                            fontWeight: profile.goal===g ? 700 : 400,
                            cursor:'pointer', fontSize:'0.8rem',
                            boxShadow: profile.goal===g ? `0 0 12px ${theme.primary}25` : 'none',
                            transition:'all 0.2s'
                          }}
                        >
                          {profile.goal===g ? '● ' : '○ '}{g}
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Diet Type */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>🥗 Diet Type</h3>
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'8px' }}>
                      {DIET_TYPES.map(d => (
                        <motion.button key={d}
                          whileHover={{ scale:1.03 }}
                          whileTap={{ scale:0.97 }}
                          onClick={()=>setProfile(p=>({...p,diet:d}))}
                          style={{
                            padding:'10px 12px',
                            background: profile.diet===d ? 'rgba(79, 211, 237,0.12)' : 'var(--border)',
                            border:`1px solid ${profile.diet===d ? 'rgba(79, 211, 237,0.4)' : 'var(--border)'}`,
                            borderRadius:'12px', color: profile.diet===d ? '#7B61FF' : 'var(--text-muted)',
                            fontWeight: profile.diet===d ? 700 : 400,
                            cursor:'pointer', fontSize:'0.8rem', transition:'all 0.2s'
                          }}
                        >{profile.diet===d ? '✓ ' : ''}{d}</motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Activity Level */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>⚡ Activity Level</h3>
                    <div style={{ display:'flex', flexDirection:'column', gap:'8px' }}>
                      {ACTIVITY_OPTS.map(a => (
                        <motion.button key={a.id}
                          whileHover={{ x:4 }}
                          whileTap={{ scale:0.98 }}
                          onClick={()=>setProfile(p=>({...p,activity:a.id}))}
                          style={{
                            display:'flex', alignItems:'center', gap:'12px',
                            padding:'12px 16px',
                            background: profile.activity===a.id ? `${theme.primary}12` : 'var(--border)',
                            border:`1px solid ${profile.activity===a.id ? theme.primary+'40' : 'var(--border)'}`,
                            borderRadius:'14px', cursor:'pointer',
                            boxShadow: profile.activity===a.id ? `0 0 16px ${theme.primary}20` : 'none',
                            transition:'all 0.2s'
                          }}
                        >
                          <span style={{ fontSize:'1.3rem' }}>{a.emoji}</span>
                          <div style={{ flex:1, textAlign:'left' }}>
                            <div style={{ color: profile.activity===a.id ? theme.primary : 'var(--text-faint)', fontWeight:600, fontSize:'0.88rem' }}>{a.label}</div>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>{a.desc}</div>
                          </div>
                          <div style={{ color: profile.activity===a.id ? theme.primary : '#374151', fontWeight:700, fontSize:'0.8rem' }}>×{a.multi}</div>
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Macro Goals + Workout Days */}
                  <div style={{ display:'flex', flexDirection:'column', gap:'20px' }}>

                    {/* Macro Goals */}
                    <div style={{ ...card, padding:'24px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>📊 Daily Macro Goals</h3>
                      {[
                        { label:'🔥 Calories (kcal)', key:'calorieGoal', color:theme.primary  },
                        { label:'💪 Protein (g)',      key:'proteinGoal', color:'#15B2CF'      },
                        { label:'⚡ Carbs (g)',         key:'carbGoal',    color:'#FFB020'      },
                        { label:'🥑 Fat (g)',           key:'fatGoal',     color:'#FFD700'      },
                      ].map(m => (
                        <div key={m.key} style={{ marginBottom:'12px' }}>
                          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'5px' }}>
                            <span style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>{m.label}</span>
                            {editMode ? (
                              <input
                                type="number"
                                value={profile[m.key]}
                                onChange={e=>setProfile(p=>({...p,[m.key]:parseInt(e.target.value)||0}))}
                                style={{
                                  background:'var(--border)',
                                  border:`1px solid ${m.color}30`,
                                  borderRadius:'6px', padding:'2px 8px',
                                  color:m.color, fontSize:'0.8rem',
                                  outline:'none', width:'70px', textAlign:'right',
                                  fontWeight:700
                                }}
                              />
                            ) : (
                              <span style={{ color:m.color, fontWeight:700, fontSize:'0.85rem' }}>{profile[m.key]}</span>
                            )}
                          </div>
                          <div style={{ height:'6px', background:'var(--border)', borderRadius:'99px', overflow:'hidden' }}>
                            <motion.div
                              initial={{ width:0 }}
                              animate={{ width:`${Math.min((profile[m.key]/3500)*100,100)}%` }}
                              transition={{ duration:1 }}
                              style={{ height:'100%', background:m.color, borderRadius:'99px', boxShadow:`0 0 6px ${m.color}50` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Workout days */}
                    <div style={{ ...card, padding:'24px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 14px' }}>📅 Workout Days</h3>
                      <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
                        {WORKOUT_DAYS.map(d => {
                          const active = profile.workoutDays.includes(d)
                          return (
                            <motion.button key={d}
                              whileHover={{ scale:1.08 }}
                              whileTap={{ scale:0.92 }}
                              onClick={()=>setProfile(p=>({
                                ...p,
                                workoutDays: active
                                  ? p.workoutDays.filter(x=>x!==d)
                                  : [...p.workoutDays, d]
                              }))}
                              style={{
                                width:'44px', height:'44px', borderRadius:'12px',
                                background: active ? `${theme.primary}20` : 'var(--border)',
                                border:`2px solid ${active ? theme.primary : 'var(--border)'}`,
                                color: active ? theme.primary : 'var(--text-muted)',
                                fontWeight: active ? 800 : 400,
                                cursor:'pointer', fontSize:'0.8rem',
                                boxShadow: active ? `0 0 12px ${theme.primary}40` : 'none',
                                transition:'all 0.2s'
                              }}
                            >{d}</motion.button>
                          )
                        })}
                      </div>
                      <div style={{ marginTop:'10px', color:'var(--text-muted)', fontSize:'0.75rem' }}>
                        {profile.workoutDays.length} days/week selected
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════ APPEARANCE TAB ═══════════════ */}
            {activeTab==='appearance' && (
              <motion.div key="appearance"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'20px' }}>

                  {/* Theme */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 18px' }}>
                      🎨 App Theme
                    </h3>
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'12px' }}>
                      {[
                        { id:'light', label:'Light', desc:'Warm paper · frosted glass', sw:['#F5F1E8','#FFFFFF','#15B2CF'] },
                        { id:'dark',  label:'Dark',  desc:'Warm charcoal · amber glow',  sw:['#141110','#221C17','#4FD3ED'] },
                      ].map(t => (
                        <motion.div key={t.id}
                          whileHover={{ scale:1.04, y:-3 }}
                          whileTap={{ scale:0.97 }}
                          onClick={()=>setModeTheme(t.id)}
                          style={{
                            background: modeTheme===t.id ? 'rgba(21, 178, 207,0.08)' : 'var(--border)',
                            border:`2px solid ${modeTheme===t.id ? '#7B61FF' : 'var(--border)'}`,
                            borderRadius:'16px', padding:'16px', cursor:'pointer',
                            boxShadow: modeTheme===t.id ? '0 0 20px rgba(21, 178, 207,0.25)' : 'none',
                            transition:'all 0.2s'
                          }}
                        >
                          <div style={{ display:'flex', gap:'6px', marginBottom:'8px' }}>
                            {t.sw.map((c,i) => (
                              <div key={i} style={{
                                width:'20px', height:'20px', borderRadius:'50%',
                                background:c, boxShadow:`0 0 6px ${c}60`,
                                border:'1px solid var(--border)'
                              }}/>
                            ))}
                          </div>
                          <div style={{ color: modeTheme===t.id ? '#7B61FF' : 'var(--text-faint)', fontWeight:600, fontSize:'0.85rem' }}>
                            {modeTheme===t.id ? '● ' : ''}{t.label}
                          </div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', marginTop:'2px' }}>
                            {t.desc}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>

                  {/* Avatar picker & Frame */}
                  <div style={{ display:'flex', flexDirection:'column', gap:'20px' }}>
                    <div style={{ ...card, padding:'28px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 16px' }}>
                        🧬 Avatar Style
                      </h3>
                      <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'10px', marginBottom:'16px' }}>
                        {AVATAR_STYLES.map(a => (
                          <motion.div key={a.id}
                            whileHover={{ scale:1.1, y:-4 }}
                            whileTap={{ scale:0.92 }}
                            onHoverStart={()=>setHovAvatar(a.id)}
                            onHoverEnd={()=>setHovAvatar(null)}
                            onClick={()=>setSelectedAvatar(a.id)}
                            style={{
                              display:'flex', flexDirection:'column', alignItems:'center', gap:'5px',
                              cursor:'pointer'
                            }}
                          >
                            <div style={{
                              width:'52px', height:'52px', borderRadius:'16px',
                              background:a.gradient,
                              display:'flex', alignItems:'center', justifyContent:'center',
                              fontSize:'1.6rem',
                              border:`2px solid ${selectedAvatar===a.id ? a.ring : 'transparent'}`,
                              boxShadow: selectedAvatar===a.id ? `0 0 16px ${a.ring}60` : hovAvatar===a.id ? `0 0 10px ${a.ring}40` : 'none',
                              transition:'all 0.2s'
                            }}>{a.emoji}</div>
                            <div style={{ color: selectedAvatar===a.id ? a.ring : 'var(--text-muted)', fontSize:'0.65rem', fontWeight:600 }}>{a.label}</div>
                          </motion.div>
                        ))}
                      </div>

                      {/* Frame style */}
                      <div style={{ borderTop:'1px solid var(--border)', paddingTop:'16px' }}>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.78rem', fontWeight:600, marginBottom:'10px', textTransform:'uppercase', letterSpacing:'0.05em' }}>
                          Avatar Frame
                        </div>
                        <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
                          {FRAME_STYLES.map(f => {
                            const active = selectedFrame===f.id
                            return (
                              <motion.button key={f.id}
                                whileHover={{ scale:1.06 }}
                                whileTap={{ scale:0.94 }}
                                onClick={()=>setSelectedFrame(f.id)}
                                style={{
                                  padding:'6px 14px', borderRadius:'99px',
                                  background: active ? `${theme.primary}18` : 'var(--border)',
                                  border:`1px solid ${active ? theme.primary+'50' : 'var(--border)'}`,
                                  color: active ? theme.primary : 'var(--text-muted)',
                                  fontWeight: active ? 700 : 400,
                                  cursor:'pointer', fontSize:'0.78rem'
                                }}
                              >{f.label}</motion.button>
                            )
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Preview */}
                    <div style={{
                      ...card, padding:'28px', textAlign:'center',
                      background:`${avatar.gradient.replace('linear-gradient','radial-gradient')}06`,
                      border:`1px solid ${avatar.ring}20` 
                    }}>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.78rem', marginBottom:'16px', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em' }}>
                        Preview
                      </div>
                      <div style={{ position:'relative', display:'inline-block', marginBottom:'14px' }}>
                        <motion.div
                          animate={{ rotate:360 }}
                          transition={{ duration:10, repeat:Infinity, ease:'linear' }}
                          style={{
                            position:'absolute', inset:'-6px', borderRadius:'50%',
                            background:`conic-gradient(${avatar.ring}, transparent 40%, ${avatar.ring} 60%, transparent)`,
                            opacity:0.6
                          }}
                        />
                        <div style={{
                          width:'90px', height:'90px', borderRadius:'50%',
                          background:avatar.gradient,
                          display:'flex', alignItems:'center', justifyContent:'center',
                          fontSize:'2.8rem', position:'relative', zIndex:1,
                          border: selectedFrame==='none' ? `3px solid ${avatar.ring}` : frame.style,
                          boxShadow:`0 0 30px ${avatar.ring}50` 
                        }}>{avatar.emoji}</div>
                      </div>
                      <div style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontWeight:700 }}>{profile.name}</div>
                      <div style={{ color:theme.primary, fontSize:'0.78rem' }}>@{profile.username}</div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', marginTop:'4px' }}>{avatar.label} · {frame.label} Frame</div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════ NOTIFICATIONS TAB ═══════════════ */}
            {activeTab==='notifs' && (
              <motion.div key="notifs"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap:'20px' }}>
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 6px' }}>
                      🔔 Notification Preferences
                    </h3>
                    <p style={{ color:'var(--text-muted)', fontSize:'0.8rem', margin:'0 0 20px' }}>Control what NutriAI notifies you about</p>
                    <p style={{ color:'#FFB020', fontSize:'0.78rem', margin:'0 0 16px', background:'rgba(255,176,32,0.08)', border:'1px solid rgba(255,176,32,0.25)', borderRadius:'10px', padding:'8px 12px' }}>Coming soon — these switches are shown for preview and don&apos;t change anything yet.</p>
                    {NOTIF_OPTS.map((n,i) => (
                      <motion.div key={n.id}
                        initial={{ opacity:0, x:-20 }}
                        animate={{ opacity:1, x:0 }}
                        transition={{ delay:i*0.06 }}
                        style={{
                          display:'flex', justifyContent:'space-between', alignItems:'center',
                          padding:'16px 18px', marginBottom:'8px',
                          background: notifs[n.id] ? `${theme.primary}06` : 'var(--border)',
                          border:`1px solid ${notifs[n.id] ? theme.primary+'20' : 'var(--border)'}`,
                          borderRadius:'14px', transition:'all 0.2s'
                        }}
                      >
                        <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
                          <span style={{ fontSize:'1.3rem' }}>{n.icon}</span>
                          <div>
                            <div style={{ color: notifs[n.id] ? 'var(--text-faint)' : 'var(--text-muted)', fontWeight:600, fontSize:'0.88rem', transition:'color 0.2s' }}>{n.label}</div>
                            <div style={{ color:'#374151', fontSize:'0.72rem' }}>{n.desc}</div>
                          </div>
                        </div>
                        <Toggle disabled on={notifs[n.id]} onChange={()=>setNotifs(p=>({...p,[n.id]:!p[n.id]}))} color={theme.primary}/>
                      </motion.div>
                    ))}
                  </div>

                  <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
                    {/* Quick presets */}
                    <div style={{ ...card, padding:'24px' }}>
                      <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'0.95rem', fontWeight:700, margin:'0 0 14px' }}>
                        ⚡ Quick Presets
                      </h3>
                      {[
                        { label:'All On',    fn:()=>setNotifs(Object.fromEntries(NOTIF_OPTS.map(n=>[n.id,true]))),  color:'#15B2CF' },
                        { label:'All Off',   fn:()=>setNotifs(Object.fromEntries(NOTIF_OPTS.map(n=>[n.id,false]))), color:'#EF4444' },
                        { label:'Essential', fn:()=>setNotifs({meal:true,workout:true,water:false,streak:true,badge:false,report:true,ai:false,challenge:false}), color:theme.primary },
                      ].map(p => (
                        <motion.button key={p.label}
                          whileHover={{ scale:1.03, x:4 }}
                          whileTap={{ scale:0.97 }}
                          onClick={p.fn}
                          style={{
                            display:'block', width:'100%',
                            background:`${p.color}12`,
                            border:`1px solid ${p.color}25`,
                            borderRadius:'12px', padding:'10px 16px',
                            color:p.color, fontWeight:600, cursor:'pointer',
                            fontSize:'0.85rem', marginBottom:'8px',
                            textAlign:'left'
                          }}
                        >{p.label}</motion.button>
                      ))}
                    </div>
                    {/* Active count */}
                    <div style={{ ...card, padding:'24px', textAlign:'center', background:`${theme.primary}06`, border:`1px solid ${theme.primary}20` }}>
                      <div style={{ fontSize:'2.5rem', marginBottom:'8px' }}>🔔</div>
                      <div style={{ color:theme.primary, fontFamily:"'Clash Display',sans-serif", fontSize:'2rem', fontWeight:900 }}>
                        {Object.values(notifs).filter(Boolean).length}
                      </div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>Active notifications</div>
                      <div style={{ color:'#374151', fontSize:'0.72rem', marginTop:'4px' }}>of {NOTIF_OPTS.length} total</div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════ PRIVACY TAB ═══════════════ */}
            {activeTab==='privacy' && (
              <motion.div key="privacy"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap:'20px' }}>
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.05rem', fontWeight:700, margin:'0 0 6px' }}>
                      🔒 Privacy Settings
                    </h3>
                    <p style={{ color:'var(--text-muted)', fontSize:'0.8rem', margin:'0 0 20px' }}>Manage what others can see about you</p>
                    <p style={{ color:'#FFB020', fontSize:'0.78rem', margin:'0 0 16px', background:'rgba(255,176,32,0.08)', border:'1px solid rgba(255,176,32,0.25)', borderRadius:'10px', padding:'8px 12px' }}>Coming soon — these switches are shown for preview and don&apos;t change anything yet.</p>
                    {PRIVACY_OPTS.map((p,i) => (
                      <motion.div key={p.id}
                        initial={{ opacity:0, x:-20 }}
                        animate={{ opacity:1, x:0 }}
                        transition={{ delay:i*0.07 }}
                        style={{
                          display:'flex', justifyContent:'space-between', alignItems:'center',
                          padding:'16px 18px', marginBottom:'8px',
                          background: privacyS[p.id] ? 'rgba(79, 211, 237,0.05)' : 'var(--border)',
                          border:`1px solid ${privacyS[p.id] ? 'rgba(79, 211, 237,0.18)' : 'var(--border)'}`,
                          borderRadius:'14px', transition:'all 0.2s'
                        }}
                      >
                        <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
                          <span style={{ fontSize:'1.3rem' }}>{p.icon}</span>
                          <div>
                            <div style={{ color: privacyS[p.id] ? 'var(--text-faint)' : 'var(--text-muted)', fontWeight:600, fontSize:'0.88rem' }}>{p.label}</div>
                            <div style={{ color:'#374151', fontSize:'0.72rem' }}>{p.desc}</div>
                          </div>
                        </div>
                        <Toggle disabled on={privacyS[p.id]} onChange={()=>setPrivacyS(pp=>({...pp,[p.id]:!pp[p.id]}))} color='#4FD3ED'/>
                      </motion.div>
                    ))}
                  </div>

                  <div style={{ ...card, padding:'24px', height:'fit-content' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'0.95rem', fontWeight:700, margin:'0 0 14px' }}>
                      🛡️ Privacy Score
                    </h3>
                    {(() => {
                      const score = Math.round((Object.values(privacyS).filter(Boolean).length / PRIVACY_OPTS.length)*100)
                      const color = score > 70 ? '#9DCE2C' : score > 40 ? '#FFD700' : '#FF6B5E'
                      return (
                        <>
                          <div style={{ position:'relative', width:'100px', margin:'0 auto 16px' }}>
                            <svg width="100" height="100" viewBox="0 0 100 100">
                              <circle cx="50" cy="50" r="38" fill="none" stroke="var(--border)" strokeWidth="10"/>
                              <motion.circle
                                cx="50" cy="50" r="38"
                                fill="none" stroke={color} strokeWidth="10"
                                strokeLinecap="round"
                                strokeDasharray={2*Math.PI*38}
                                initial={{ strokeDashoffset:2*Math.PI*38 }}
                                animate={{ strokeDashoffset:2*Math.PI*38*(1-score/100) }}
                                transition={{ duration:1.2 }}
                                transform="rotate(-90 50 50)"
                                style={{ filter:`drop-shadow(0 0 4px ${color})` }}
                              />
                            </svg>
                            <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center' }}>
                              <div style={{ color, fontWeight:900, fontSize:'1.4rem', fontFamily:"'Clash Display',sans-serif" }}>{score}</div>
                              <div style={{ color:'var(--text-muted)', fontSize:'0.58rem' }}>Score</div>
                            </div>
                          </div>
                          <div style={{ color:color, textAlign:'center', fontWeight:700, fontSize:'0.88rem', marginBottom:'8px' }}>
                            {score > 70 ? '🛡️ Well Protected' : score > 40 ? '⚠️ Moderate' : '🔓 Very Open'}
                          </div>
                          <div style={{ color:'var(--text-muted)', textAlign:'center', fontSize:'0.75rem', lineHeight:1.5 }}>
                            {Object.values(privacyS).filter(Boolean).length} of {PRIVACY_OPTS.length} privacy options active
                          </div>
                        </>
                      )
                    })()}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════ CONNECTED APPS TAB ═══════════════ */}
            {activeTab==='apps' && (
              <motion.div key="apps"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(250px,100%), 1fr))', gap:'16px' }}>
                  {apps.map((app,i) => {
                    const isGFit = app.name === 'Google Fit'
                    // Only Google Fit has a real connection; every other app
                    // renders as disconnected with a "Coming soon" button —
                    // the old hardcoded connected:true for Apple Health/Fitbit
                    // claimed syncs that never happened.
                    const connected = isGFit ? gfit.connected : false
                    return (
                    <motion.div key={app.name}
                      initial={{ opacity:0, scale:0.9 }}
                      animate={{ opacity:1, scale:1 }}
                      transition={{ delay:i*0.07, type:'spring' }}
                      whileHover={{ y:-6, boxShadow:`0 16px 40px ${app.color}20` }}
                      style={{
                        ...card, padding:'24px',
                        background: connected ? `${app.color}06` : 'var(--bg-card)',
                        border:`1px solid ${connected ? app.color+'25' : 'var(--border)'}`,
                        cursor:'pointer'
                      }}
                    >
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'14px' }}>
                        <motion.span
                          animate={connected ? { rotate:[0,10,-10,0] } : {}}
                          transition={{ duration:3, repeat:Infinity, delay:i*0.3 }}
                          style={{ fontSize:'2.2rem', filter: connected ? `drop-shadow(0 0 8px ${app.color})` : 'grayscale(0.8)' }}
                        >{app.icon}</motion.span>
                        <div style={{
                          background: connected ? `${app.color}15` : 'var(--border)',
                          border:`1px solid ${connected ? app.color+'30' : 'var(--border)'}`,
                          borderRadius:'99px', padding:'3px 10px',
                          color: connected ? app.color : 'var(--text-muted)',
                          fontSize:'0.68rem', fontWeight:700
                        }}>{connected ? '● Connected' : 'Disconnected'}</div>
                      </div>
                      <div style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontWeight:700, fontSize:'0.95rem', marginBottom:'4px' }}>
                        {app.name}
                      </div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', marginBottom:'14px', lineHeight:1.4 }}>
                        {app.desc}
                      </div>
                      {isGFit && connected && gfit.lastSyncAt && (
                        <div style={{ color:'var(--text-faint)', fontSize:'0.7rem', marginBottom:'10px' }}>
                          Last synced: {new Date(gfit.lastSyncAt).toLocaleString('en-IN', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}
                        </div>
                      )}
                      {isGFit && gfit.msg && (
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', marginBottom:'10px', lineHeight:1.4 }}>
                          {gfit.msg}
                        </div>
                      )}
                      <motion.button
                        whileHover={isGFit ? { scale:1.04 } : {}}
                        whileTap={isGFit ? { scale:0.96 } : {}}
                        disabled={(isGFit && gfit.busy) || !isGFit}
                        onClick={isGFit ? (connected ? disconnectGfit : connectGfit) : undefined}
                        title={isGFit ? undefined : 'Coming soon — only Google Fit syncs today'}
                        style={{
                          width:'100%', padding:'9px',
                          background: connected ? 'rgba(239,68,68,0.12)' : `${app.color}18`,
                          border:`1px solid ${connected ? 'rgba(239,68,68,0.3)' : app.color+'35'}`,
                          borderRadius:'10px',
                          color: connected ? '#EF4444' : app.color,
                          cursor: !isGFit ? 'not-allowed' : (isGFit && gfit.busy) ? 'wait' : 'pointer', fontSize:'0.82rem', fontWeight:700,
                          opacity: !isGFit ? 0.55 : (isGFit && gfit.busy) ? 0.7 : 1
                        }}
                      >{(isGFit && gfit.busy) ? '⏳ Working…' : !isGFit ? 'Coming soon' : connected ? '🔌 Disconnect' : `🔗 Connect ${app.name}`}</motion.button>
                      {isGFit && connected && (
                        <motion.button
                          whileHover={{ scale:1.04 }}
                          whileTap={{ scale:0.96 }}
                          disabled={gfit.busy}
                          onClick={syncGfit}
                          style={{
                            width:'100%', padding:'9px', marginTop:'8px',
                            background:`${app.color}10`,
                            border:`1px solid ${app.color}35`,
                            borderRadius:'10px',
                            color: app.color,
                            cursor: gfit.busy ? 'wait' : 'pointer', fontSize:'0.82rem', fontWeight:700
                          }}
                        >🔄 Sync now</motion.button>
                      )}
                    </motion.div>
                    )
                  })}
                </div>

                <div style={{ ...card, padding:'24px', marginTop:'20px', textAlign:'center' }}>
                  <div style={{ color:'var(--text-muted)', fontSize:'0.82rem', marginBottom:'8px' }}>
                    Connected: <span style={{ color:theme.primary, fontWeight:700 }}>{apps.filter(a=>a.name==='Google Fit' ? gfit.connected : a.connected).length}</span> of {apps.length} apps
                  </div>
                  <div style={{ display:'flex', justifyContent:'center', gap:'8px' }}>
                    {apps.map(a => {
                      const on = a.name==='Google Fit' ? gfit.connected : a.connected
                      return (
                      <div key={a.name} style={{
                        width:'10px', height:'10px', borderRadius:'50%',
                        background: on ? a.color : 'var(--border)',
                        boxShadow: on ? `0 0 8px ${a.color}` : 'none'
                      }}/>
                      )
                    })}
                  </div>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* ═══════════════ AVATAR MODAL ═══════════════ */}
        <AnimatePresence>
          {showAvatarModal && (
            <motion.div
              initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
              style={{
                position:'fixed', inset:0, zIndex:300,
                background:'var(--shadow-color)', backdropFilter:'blur(16px)',
                display:'flex', alignItems:'center', justifyContent:'center', padding:'20px'
              }}
              onClick={e=>e.target===e.currentTarget&&setShowAvatarModal(false)}
            >
              <motion.div
                initial={{ scale:0.7, opacity:0, y:60 }}
                animate={{ scale:1, opacity:1, y:0 }}
                exit={{ scale:0.7, opacity:0 }}
                transition={{ type:'spring', stiffness:260, damping:22 }}
                style={{
                  width:'100%',
                  background:'rgba(10,10,18,0.99)',
                  border:`1px solid ${theme.primary}30`,
                  borderRadius:'32px',
                  boxShadow:`0 60px 120px var(--shadow-color), 0 0 80px ${theme.primary}15`,
                  overflow:'hidden'
                }}
              >
                <div style={{ height:'3px', background:`linear-gradient(90deg,${theme.primary},${theme.secondary},transparent)` }}/>
                <div style={{ padding:'32px' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'24px' }}>
                    <h2 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.4rem', fontWeight:800, margin:0 }}>
                      ✨ Choose Your Avatar
                    </h2>
                    <button onClick={()=>setShowAvatarModal(false)} style={{
                      background:'var(--border)', border:'1px solid var(--border)',
                      borderRadius:'50%', width:'36px', height:'36px',
                      color:'var(--text-muted)', cursor:'pointer', fontSize:'1rem'
                    }}>✕</button>
                  </div>

                  {/* Big preview */}
                  <div style={{ textAlign:'center', marginBottom:'24px' }}>
                    <div style={{ position:'relative', display:'inline-block' }}>
                      <motion.div
                        key={selectedAvatar}
                        animate={{ rotate:360 }}
                        transition={{ duration:10, repeat:Infinity, ease:'linear' }}
                        style={{
                          position:'absolute', inset:'-8px', borderRadius:'50%',
                          background:`conic-gradient(${avatar.ring}, transparent 40%, ${avatar.ring} 60%, transparent)`,
                          opacity:0.7
                        }}
                      />
                      <motion.div
                        key={`av-${selectedAvatar}`}
                        initial={{ scale:0.5, rotate:-15 }}
                        animate={{ scale:1, rotate:0 }}
                        transition={{ type:'spring', stiffness:300 }}
                        style={{
                          width:'100px', height:'100px', borderRadius:'50%',
                          background:avatar.gradient,
                          display:'flex', alignItems:'center', justifyContent:'center',
                          fontSize:'3.5rem', position:'relative', zIndex:1,
                          border:`3px solid ${avatar.ring}`,
                          boxShadow:`0 0 40px ${avatar.ring}60` 
                        }}
                      >{avatar.emoji}</motion.div>
                    </div>
                    <div style={{ color: 'var(--text-primary)', fontWeight:700, marginTop:'10px', fontSize:'0.95rem' }}>{avatar.label}</div>
                    <div style={{ color:avatar.ring, fontSize:'0.78rem' }}>Selected</div>
                  </div>

                  {/* Grid */}
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'10px', marginBottom:'20px' }}>
                    {AVATAR_STYLES.map(a => (
                      <motion.div key={a.id}
                        whileHover={{ scale:1.1, y:-4 }}
                        whileTap={{ scale:0.9 }}
                        onClick={()=>setSelectedAvatar(a.id)}
                        style={{
                          display:'flex', flexDirection:'column', alignItems:'center', gap:'5px',
                          cursor:'pointer', padding:'8px', borderRadius:'16px',
                          background: selectedAvatar===a.id ? `${a.ring}15` : 'transparent',
                          border:`1px solid ${selectedAvatar===a.id ? a.ring+'50' : 'transparent'}`,
                          transition:'all 0.2s'
                        }}
                      >
                        <div style={{
                          width:'56px', height:'56px', borderRadius:'18px',
                          background:a.gradient,
                          display:'flex', alignItems:'center', justifyContent:'center',
                          fontSize:'1.8rem',
                          boxShadow: selectedAvatar===a.id ? `0 0 16px ${a.ring}60` : 'none',
                          border:`2px solid ${selectedAvatar===a.id ? a.ring : 'transparent'}`,
                          transition:'all 0.2s'
                        }}>{a.emoji}</div>
                        <div style={{ color: selectedAvatar===a.id ? a.ring : 'var(--text-muted)', fontSize:'0.68rem', fontWeight:selectedAvatar===a.id?700:400 }}>
                          {a.label}
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Frame picker */}
                  <div style={{ marginBottom:'20px' }}>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'10px' }}>
                      Avatar Frame
                    </div>
                    <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
                      {FRAME_STYLES.map(f => (
                        <motion.button key={f.id}
                          whileHover={{ scale:1.06 }}
                          whileTap={{ scale:0.94 }}
                          onClick={()=>setSelectedFrame(f.id)}
                          style={{
                            padding:'7px 16px', borderRadius:'99px',
                            background: selectedFrame===f.id ? `${theme.primary}18` : 'var(--border)',
                            border:`1px solid ${selectedFrame===f.id ? theme.primary+'50' : 'var(--border)'}`,
                            color: selectedFrame===f.id ? theme.primary : 'var(--text-muted)',
                            fontWeight: selectedFrame===f.id ? 700 : 400,
                            cursor:'pointer', fontSize:'0.8rem'
                          }}
                        >{f.label}</motion.button>
                      ))}
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale:1.03, boxShadow:`0 8px 30px ${theme.primary}40` }}
                    whileTap={{ scale:0.97 }}
                    onClick={()=>setShowAvatarModal(false)}
                    style={{
                      width:'100%', padding:'14px',
                      background:`linear-gradient(135deg,${theme.primary},${theme.secondary})`,
                      border:'none', borderRadius:'14px',
                      color:'#000', fontWeight:900, cursor:'pointer',
                      fontSize:'0.95rem', fontFamily:"'Clash Display',sans-serif"
                    }}
                  >✅ Apply Avatar</motion.button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  )
}
