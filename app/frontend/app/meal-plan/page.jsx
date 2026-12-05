'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import useIsMobile from '../../lib/useIsMobile'
import api, { auth, localDayString, localDayQuery } from '../../lib/api'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'
import { MEAL_PLANS } from '../../lib/meal-plans'

const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const MEAL_TYPES = ['All','Breakfast','Lunch','Dinner','Snack','Pre-Workout','Night']
const GOALS = ['All','Muscle Building','Fat Loss','Maintenance','Ketosis','IF']
const DIFFICULTIES = ['All','Beginner','Intermediate','Advanced']
const DIET_TYPES = ['All','High Protein','Vegetarian','Keto','Indian','Vegan','Balanced']

// Goal filter labels don't literally appear in plan data — map each label to the
// goal/tag keywords it should match (e.g. 'Muscle Building' ↔ goal 'Hypertrophy')
const GOAL_MATCH = {
  'Muscle Building': ['Hypertrophy'],
  'Fat Loss': ['Fat Loss'],
  'Maintenance': ['Maintenance'],
  'Ketosis': ['Ketosis'],
  'IF': ['IF'],
}
// 'Vegan' filter should also match plans tagged 'Plant Based'
const DIET_MATCH = { 'Vegan': ['Vegan', 'Plant Based'] }

const GROCERY_LIST = {
  Proteins:  [
    { item:'Chicken Breast', qty:'1.5 kg',  cal:165,  price:'₹320', emoji:'🍗' },
    { item:'Salmon Fillets', qty:'600g',    cal:208,  price:'₹680', emoji:'🐟' },
    { item:'Eggs (dozen)',   qty:'24',      cal:155,  price:'₹120', emoji:'🥚' },
    { item:'Greek Yogurt',   qty:'1 kg',    cal:59,   price:'₹180', emoji:'🥛' },
    { item:'Paneer',         qty:'500g',    cal:265,  price:'₹120', emoji:'🧀' },
    { item:'Whey Protein',   qty:'1 scoop/day', cal:120, price:'₹80', emoji:'🥤' },
  ],
  Carbs:[
    { item:'Brown Rice',     qty:'2 kg',    cal:370,  price:'₹80',  emoji:'🍚' },
    { item:'Oats',           qty:'1 kg',    cal:389,  price:'₹90',  emoji:'🥣' },
    { item:'Sweet Potato',   qty:'1 kg',    cal:86,   price:'₹40',  emoji:'🍠' },
    { item:'Whole Wheat Rotis', qty:'daily',cal:71,   price:'₹60',  emoji:'🫓' },
    { item:'Quinoa',         qty:'500g',    cal:368,  price:'₹220', emoji:'🌾' },
    { item:'Banana',         qty:'12',      cal:89,   price:'₹60',  emoji:'🍌' },
  ],
  Vegetables:[
    { item:'Spinach',        qty:'500g',    cal:23,   price:'₹30',  emoji:'🥬' },
    { item:'Broccoli',       qty:'500g',    cal:34,   price:'₹60',  emoji:'🥦' },
    { item:'Tomatoes',       qty:'1 kg',    cal:18,   price:'₹30',  emoji:'🍅' },
    { item:'Bell Peppers',   qty:'500g',    cal:31,   price:'₹50',  emoji:'🫑' },
    { item:'Cucumber',       qty:'4',       cal:15,   price:'₹20',  emoji:'🥒' },
    { item:'Mushrooms',      qty:'250g',    cal:22,   price:'₹80',  emoji:'🍄' },
  ],
  Fats:[
    { item:'Olive Oil',      qty:'500ml',   cal:884,  price:'₹320', emoji:'🫒' },
    { item:'Almonds',        qty:'250g',    cal:579,  price:'₹180', emoji:'🥜' },
    { item:'Avocado',        qty:'4',       cal:160,  price:'₹80',  emoji:'🥑' },
    { item:'Peanut Butter',  qty:'500g',    cal:588,  price:'₹160', emoji:'🥜' },
    { item:'Ghee',           qty:'200g',    cal:900,  price:'₹120', emoji:'🧈' },
    { item:'Walnuts',        qty:'200g',    cal:654,  price:'₹200', emoji:'🌰' },
  ],
}

// Macro-calculator presets are the meal-plan headers themselves (Turn 12):
// each plan's calories/protein/carbs/fat is the recomputed mean of its 7
// day-menus in lib/meal-plans.js, so the calculator can never disagree with
// the plans. Keys are the calculator's goal labels.
const MACRO_TARGET_PLAN = {
  'Muscle Building': 1, 'Fat Loss Shred': 2, 'Vegetarian': 3,
  'Keto': 4, 'Indian Fusion': 5, 'IF 16:8': 6,
}
const MACRO_TARGETS = Object.fromEntries(
  Object.entries(MACRO_TARGET_PLAN).map(([label, id]) => {
    const plan = MEAL_PLANS.find((x) => x.id === id)
    return [label, { cal: plan.calories, p: plan.protein, c: plan.carbs, f: plan.fat }]
  }),
)

export default function MealPlanPage() {
  const isMobile = useIsMobile()
  const [activeTab, setActiveTab] = useState('plans')
  const [selectedPlan, setSelectedPlan] = useState(null)
  const [activeDay, setActiveDay] = useState('Monday')
  const [activeGoal, setActiveGoal] = useState('All')
  const [activeDifficulty, setActiveDifficulty] = useState('All')
  const [activeDiet, setActiveDiet] = useState('All')
  const [search, setSearch] = useState('')
  const [hoveredId, setHoveredId] = useState(null)
  const [activePlanView, setActivePlanView] = useState(null)
  const [checkedGrocery, setCheckedGrocery] = useState([])
  const [activeMacroGoal, setActiveMacroGoal] = useState('Muscle Building')
  const [waterGlasses, setWaterGlasses] = useState(0)
  const [waterLogs, setWaterLogs] = useState([])
  const [waterGoalL, setWaterGoalL] = useState(2.5)
  const [waterError, setWaterError] = useState('')
  const [todayNutri, setTodayNutri] = useState(null)
  const [meProfile, setMeProfile] = useState(null)
  const [planStats, setPlanStats] = useState(null)
  const [weeklyReal, setWeeklyReal] = useState(null)
  const [weeklyError, setWeeklyError] = useState('')
  const [nutriError, setNutriError] = useState('')
  const [savedPlanId, setSavedPlanId] = useState(null)
  const [planMsg, setPlanMsg] = useState('')
  // Turn 18 — plan-select must show the delta vs the user's computed
  // target and confirm before overwriting it. First tap arms, second saves.
  const [confirmPlanId, setConfirmPlanId] = useState(null)
  const planDelta = (plan) => {
    if (!meProfile?.calorieGoal || !plan?.calories) return null
    const d = plan.calories - meProfile.calorieGoal
    return { d, text: `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toLocaleString('en-GB')} kcal/day` }
  }
  // An armed confirm must not survive closing the plan modal — the next
  // open starts unarmed, so a single tap can never save by accident.
  useEffect(() => { setConfirmPlanId(null) }, [selectedPlan])
  const [macroPlan, setMacroPlan] = useState(null) // plan whose macros are shown
  const [scheduleDone, setScheduleDone] = useState([])

  // Real data: today's nutrition + water + profile water goal. Plans
  // themselves are sample plans to browse; grocery checks and schedule
  // ticks persist on this device (localStorage). Turn 14 — the ACTIVE plan
  // + the goals it sets DO sync: savePlan writes activeMealPlanId and the
  // plan-header goals (calories/protein/carbs/fat, recomputed from the
  // meals in Turn 12) to the backend profile, and the backend value wins
  // on load, so another device sees the same plan and goals.
  const prefsLoaded = useRef(false)
  useEffect(() => {
    try {
      const sp = localStorage.getItem('nutriai_saved_plan')
      if (sp) { const id = Number(sp); setSavedPlanId(id); setActivePlanView(MEAL_PLANS.find(p => p.id === id) || null) }
      const gr = localStorage.getItem('nutriai_grocery_checked')
      if (gr) setCheckedGrocery(JSON.parse(gr))
      const sc = localStorage.getItem('nutriai_hydration_schedule')
      if (sc) setScheduleDone(JSON.parse(sc))
    } catch {}
    prefsLoaded.current = true
    api.get(`/api/meals/today?${localDayQuery()}`).then(r => setTodayNutri(r.data)).catch(() => setNutriError('Could not load today\u2019s nutrition.'))
    api.get('/api/water').then(r => { setWaterLogs(r.data.logs || []); setWaterGlasses(Math.round((r.data.totalMl || 0) / 250)) }).catch(() => setWaterError('Could not load water intake.'))
    api.get('/api/auth/me').then(r => {
      setMeProfile(r.data)
      if (r.data?.waterGoal) setWaterGoalL(r.data.waterGoal)
      // Backend wins over the localStorage cache: a plan started on
      // another device shows up here with its goals.
      if (r.data?.activeMealPlanId) {
        const id = Number(r.data.activeMealPlanId)
        const plan = MEAL_PLANS.find(p => p.id === id)
        if (plan) { setSavedPlanId(id); setActivePlanView(plan) }
      }
    }).catch(() => {})
    api.get('/api/stats').then(r => setPlanStats(r.data)).catch(() => {})
    api.get('/api/meals/weekly').then(r => setWeeklyReal(Array.isArray(r.data) ? r.data : [])).catch(() => setWeeklyError('Could not load this week\u2019s nutrition.'))
  }, [])
  useEffect(() => { if (prefsLoaded.current) { try { localStorage.setItem('nutriai_grocery_checked', JSON.stringify(checkedGrocery)) } catch {} } }, [checkedGrocery])
  useEffect(() => { if (prefsLoaded.current) { try { localStorage.setItem('nutriai_hydration_schedule', JSON.stringify(scheduleDone)) } catch {} } }, [scheduleDone])

  const waterGoalGlasses = Math.max(1, Math.round(waterGoalL * 4))
  // Turn 14 — starting/saving a plan actually SETS the user's goals.
  // The plan header (calories/protein/carbs/fat) is the rounded mean of
  // its 7 day-menus, recomputed from the food DB in Turn 12 — so writing
  // it to the backend profile makes the dashboard, logger and coach all
  // use the plan's targets, on every device. localStorage stays as a
  // cache; a failed sync never pretends it worked.
  const savePlan = async (plan) => {
    // Turn 18 — never silently overwrite the user's computed target with a
    // plan's numbers. First tap shows the delta and arms the confirm; the
    // second tap saves. The server also enforces the calorie floor + safety
    // gates on the write (see PUT /api/auth/profile) and its warnings are
    // shown, not swallowed.
    if (confirmPlanId !== plan.id) {
      setConfirmPlanId(plan.id)
      const delta = planDelta(plan)
      setPlanMsg(delta
        ? `This plan sets your goals to ${plan.calories.toLocaleString('en-GB')} kcal/day (${delta.text} vs your current ${meProfile.calorieGoal.toLocaleString('en-GB')} kcal/day target). Tap again to confirm.`
        : `This plan sets your goals to ${plan.calories.toLocaleString('en-GB')} kcal/day. Tap again to confirm.`)
      return
    }
    setConfirmPlanId(null)
    try { localStorage.setItem('nutriai_saved_plan', String(plan.id)) } catch {}
    setSavedPlanId(plan.id)
    setPlanMsg(`“${plan.name}” saved on this device.`)
    try {
      const r = await auth.updateProfile({
        activeMealPlanId: plan.id,
        calorieGoal: plan.calories,
        proteinGoal: plan.protein,
        carbGoal: plan.carbs,
        fatGoal: plan.fat,
      })
      const warnings = Array.isArray(r?.data?.warnings) ? r.data.warnings : []
      const saved = r?.data?.calorieGoal ?? plan.calories
      setMeProfile(p => p ? {
        ...p, activeMealPlanId: plan.id,
        calorieGoal: saved, proteinGoal: r?.data?.proteinGoal ?? plan.protein,
        carbGoal: r?.data?.carbGoal ?? plan.carbs, fatGoal: r?.data?.fatGoal ?? plan.fat,
      } : p)
      setPlanMsg(`“${plan.name}” saved — your goals are now ${Number(saved).toLocaleString('en-GB')} kcal / ${r?.data?.proteinGoal ?? plan.protein} g protein on all your devices.${warnings.length ? ` Note: ${warnings.join(' ')}` : ''}`)
    } catch {
      setPlanMsg(`“${plan.name}” saved on this device — could not sync goals to your account.`)
    }
  }
  const startPlan = (plan) => {
    savePlan(plan)
    setActivePlanView(plan); setActiveTab('daily'); setSelectedPlan(null)
  }

  // Turn 14 — goals are null until onboarding sets them (no flat-2000
  // fallback anywhere); render "—" instead of inventing a number.
  const goalText = (v, suffix = '') => (v ? `${Number(v).toLocaleString('en-GB')}${suffix}` : '—')
  // Turn 21 (audit) — one in-flight water mutation at a time. setWaterLevel
  // and resetWaterToday read waterGlasses/waterLogs from the closure and
  // then await several requests: two rapid glass clicks interleaved and
  // both computed from the same stale total, adding/deleting the wrong
  // number of logs. addWaterGlass has the same shape; guard all three.
  const waterBusyRef = useRef(false)
  const addWaterGlass = async () => {
    if (waterBusyRef.current) return
    waterBusyRef.current = true
    setWaterError('')
    try {
      const res = await api.post('/api/water', { amountMl: 250 })
      setWaterLogs(prev => [res.data, ...prev])
      setWaterGlasses(g => g + 1)
    } catch { setWaterError('Could not add water — please try again.') }
    finally { waterBusyRef.current = false }
  }
  const setWaterLevel = async (target) => {
    // Clicking a glass adjusts the real total: add logs to go up, delete the
    // newest logs to go down. Never just sets local state.
    if (waterBusyRef.current) return
    waterBusyRef.current = true
    setWaterError('')
    try {
      if (target > waterGlasses) {
        const res = await api.post('/api/water', { amountMl: (target - waterGlasses) * 250 })
        setWaterLogs(prev => [res.data, ...prev])
        setWaterGlasses(target)
      } else if (target < waterGlasses) {
        const sorted = [...waterLogs].sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date))
        let remaining = waterGlasses - target, kept = [...waterLogs]
        for (const log of sorted) {
          if (remaining <= 0) break
          await api.delete(`/api/water/${log.id}`)
          kept = kept.filter(l => l.id !== log.id)
          remaining -= Math.round((log.amountMl || 250) / 250)
        }
        setWaterLogs(kept)
        setWaterGlasses(target)
      }
    } catch { setWaterError('Could not update water — please try again.') }
    finally { waterBusyRef.current = false }
  }
  const resetWaterToday = async () => {
    if (waterBusyRef.current) return
    waterBusyRef.current = true
    setWaterError('')
    try {
      const today = localDayString()
      const todays = waterLogs.filter(l => {
        const d = new Date(l.createdAt || l.date)
        return localDayString(d) === today
      })
      for (const log of todays) await api.delete(`/api/water/${log.id}`)
      setWaterLogs(prev => prev.filter(l => !todays.some(t => t.id === l.id)))
      setWaterGlasses(0)
    } catch { setWaterError('Could not reset water — please try again.') }
    finally { waterBusyRef.current = false }
  }

  const filtered = MEAL_PLANS.filter(p => {
    const goalKeys = GOAL_MATCH[activeGoal] || [activeGoal]
    const matchGoal = activeGoal === 'All' || goalKeys.some(g => p.goal.includes(g) || p.tags.some(t => t.includes(g)))
    const matchDiff = activeDifficulty === 'All' || p.difficulty === activeDifficulty
    const dietKeys = DIET_MATCH[activeDiet] || [activeDiet]
    const matchDiet = activeDiet === 'All' || dietKeys.some(d => p.tags.includes(d))
    const matchSrch = p.name.toLowerCase().includes(search.toLowerCase())
    return matchGoal && matchDiff && matchDiet && matchSrch
  })

  const card = {
    background: 'var(--glass-bg)',
    backdropFilter: 'blur(26px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(26px) saturate(1.6)',
    border: '1px solid var(--glass-border)',
    borderRadius: '26px',
    boxShadow: 'var(--glass-shadow), inset 0 1px 0 var(--glass-highlight)',
    overflow:'hidden',
  }

  const currentPlanMeals = activePlanView?.meals?.[activeDay] || []

  const toggleGrocery = (item) => {
    setCheckedGrocery(p =>
      p.includes(item) ? p.filter(i=>i!==item) : [...p, item]
    )
  }

  const macroTarget = MACRO_TARGETS[activeMacroGoal] || MACRO_TARGETS['Muscle Building']
  // Header calories are the rounded mean of the plan's 7 day-menus while the
  // macro grams are their own rounded means, so P*4+C*4+F*9 can sit a few kcal
  // off the header. Every % on this tab uses the macro sum as its denominator,
  // so list and donut can never disagree.
  const macroSumKcal = macroTarget.p * 4 + macroTarget.c * 4 + macroTarget.f * 9

  return (

      <div style={{ width:'100%', position:'relative', zIndex:1 }}>
      <ScenicBackdrop />
      <div style={{ maxWidth:'1200px', margin:'0 auto', padding:'0 20px 4px', position:'relative', zIndex:1 }}>
        <div style={{ background:'rgba(255,180,0,0.08)', border:'1px solid rgba(255,180,0,0.25)', borderRadius:'12px',
          padding:'10px 14px', color:'var(--text-muted)', fontSize:'0.82rem' }}>
          Sample plans to browse — your nutrition, water and active plan below are real, but plan
          choices and grocery checks save on this device only (they don&apos;t sync to an account yet).
        </div>
      </div>

        {/* AMBIENT */}
        <div style={{
          position:'fixed', inset:0, pointerEvents:'none', zIndex:0,
          background:`
            radial-gradient(600px circle at 20% 30%, rgba(21, 178, 207,0.04) 0%, transparent 60%),
            radial-gradient(400px circle at 80% 70%, rgba(21, 178, 207,0.04) 0%, transparent 60%),
            radial-gradient(300px circle at 50% 50%, rgba(123,97,255,0.02) 0%, transparent 60%)
          `
        }}/>

        <div style={{ position:'relative', zIndex:1 }}>

          {/* ═══ HEADER ═══ */}
          <motion.div
            initial={{ opacity:0, y:-20 }}
            animate={{ opacity:1, y:0 }}
            style={{ marginBottom:'28px' }}
          >
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:'16px', marginBottom:'20px' }}>
              <div>
                <h1 style={{
                  fontFamily:"'Clash Display',sans-serif",
                  fontSize:'2.4rem', fontWeight:800,
                  margin:0, marginBottom:'6px',
                  background:'linear-gradient(135deg,var(--text-primary) 0%,#FFB020 60%,#FF6B5E 100%)',
                  WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent'
                }}>Meal Plan Intelligence 🍽️</h1>
                <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.9rem' }}>
                  {MEAL_PLANS.length} sample plans · {MEAL_PLANS.reduce((a, p) => a + Object.values(p.meals || {}).flat().length, 0)} sample meals
                </p>
              </div>

              {/* Today stats */}
              <div style={{ display:'flex', gap:'12px', flexWrap:'wrap' }}>
                {[
{ icon:'🔥', label:'Calories',  val:`${Math.round(todayNutri?.totalCalories || 0)} / ${goalText(todayNutri?.goalCalories ?? meProfile?.calorieGoal)}`, color:'#FF6B5E' },
                  { icon:'💪', label:'Protein',   val:`${Math.round(todayNutri?.protein || 0)} / ${goalText(meProfile?.proteinGoal, 'g')}`,    color:'#15B2CF' },
                  { icon:'⚡', label:'Streak',    val:`${planStats?.streak ?? 0} day${planStats?.streak === 1 ? '' : 's'}`,       color:'#FFD700' },
                  { icon:'💧', label:'Hydration', val:`${waterGlasses} / ${waterGoalGlasses} glasses`, color:'#4FD3ED' },
                ].map(s => (
                  <div key={s.label} style={{
                    background:'var(--bg-card)',
                    backdropFilter:'blur(20px)',
                    border:'1px solid var(--border)',
                    borderRadius:'14px', padding:'12px 16px',
                    textAlign:'center', minWidth:'100px'
                  }}>
                    <div style={{ fontSize:'1.2rem', marginBottom:'4px' }}>{s.icon}</div>
                    <div style={{ color:s.color, fontWeight:700, fontSize:'0.82rem' }}>{s.val}</div>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.7rem', marginTop:'2px' }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* TABS */}
            <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
              {[
                { id:'plans',     label:'🍽️ Meal Plans',       count:MEAL_PLANS.length },
                { id:'daily',     label:'📅 Daily Schedule',    count:null },
                { id:'nutrition', label:'📊 Nutrition Tracker', count:null },
                { id:'grocery',   label:'🛒 Grocery List',      count:Object.values(GROCERY_LIST).flat().length },
                { id:'macros',    label:'💪 Macro Calculator',  count:null },
                { id:'water',     label:'💧 Hydration',         count:null },
              ].map(tab => (
                <motion.button
                  key={tab.id}
                  whileHover={{ scale:1.03 }}
                  whileTap={{ scale:0.97 }}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    padding:'9px 20px', borderRadius:'12px',
                    border: activeTab===tab.id ? 'none' : '1px solid var(--border)',
                    background: activeTab===tab.id
                      ? 'linear-gradient(135deg,#FFB020,#FF6B5E)'
                      : 'var(--bg-card)',
                    color: activeTab===tab.id ? '#000' : 'var(--text-muted)',
                    fontWeight: activeTab===tab.id ? 700 : 400,
                    cursor:'pointer', fontSize:'0.85rem',
                    fontFamily:"'Satoshi',sans-serif",
                    display:'flex', alignItems:'center', gap:'6px'
                  }}
                >
                  {tab.label}
                  {tab.count && (
                    <span style={{
                      background: activeTab===tab.id ? 'var(--shadow-color)' : 'var(--border)',
                      borderRadius:'99px', padding:'1px 8px',
                      fontSize:'0.72rem'
                    }}>{tab.count}</span>
                  )}
                </motion.button>
              ))}
            </div>
          </motion.div>

          <AnimatePresence mode="wait">

            {/* ═══ PLANS TAB ═══ */}
            {activeTab === 'plans' && (
              <motion.div key="plans"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                {/* Search */}
                <div style={{ position:'relative', marginBottom:'16px' }}>
                  <span style={{ position:'absolute', left:'16px', top:'50%', transform:'translateY(-50%)', fontSize:'1rem' }}>🔍</span>
                  <input
                    placeholder={`Search ${MEAL_PLANS.length} meal plans...`}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{
                      width:'100%', boxSizing:'border-box',
                      background:'var(--bg-card)',
                      border:'1px solid var(--border)',
                      borderRadius:'14px', padding:'13px 16px 13px 44px',
                      color:'var(--text-primary)', fontSize:'0.95rem', outline:'none',
                      fontFamily:"'Satoshi',sans-serif"
                    }}
                    onFocus={e => e.target.style.borderColor='rgba(21, 178, 207,0.5)'}
                    onBlur={e => e.target.style.borderColor='var(--border)'}
                  />
                </div>

                {/* Filters */}
                <div style={{ marginBottom:'24px', display:'flex', flexDirection:'column', gap:'10px' }}>
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Goal</span>
                    {['All','Muscle Building','Fat Loss','Maintenance','Ketosis'].map(g => (
                      <motion.button key={g} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                        onClick={() => setActiveGoal(g)}
                        style={{
                          padding:'5px 14px', borderRadius:'99px',
                          border: activeGoal===g ? 'none' : '1px solid var(--border)',
                          background: activeGoal===g ? 'linear-gradient(135deg,#FFB020,#FF6B5E)' : 'var(--bg-card)',
                          color: activeGoal===g ? '#000' : 'var(--text-muted)',
                          fontWeight: activeGoal===g ? 700 : 400,
                          cursor:'pointer', fontSize:'0.78rem'
                        }}>{g}</motion.button>
                    ))}
                  </div>
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Level</span>
                    {DIFFICULTIES.map(d => {
                      const active = activeDifficulty===d
                      return (
                        <motion.button key={d} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                          onClick={() => setActiveDifficulty(d)}
                          style={{
                            padding:'5px 14px', borderRadius:'99px',
                            border: active ? 'none' : '1px solid var(--border)',
                            background: active ? 'linear-gradient(135deg,#FFB020,#FF6B5E)' : 'var(--bg-card)',
                            color: active ? '#000' : 'var(--text-muted)',
                            fontWeight: active ? 700 : 400,
                            cursor:'pointer', fontSize:'0.78rem'
                          }}>{d}</motion.button>
                      )
                    })}
                  </div>
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Diet</span>
                    {DIET_TYPES.map(dt => (
                      <motion.button key={dt} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                        onClick={() => setActiveDiet(dt)}
                        style={{
                          padding:'5px 14px', borderRadius:'99px',
                          border: activeDiet===dt ? 'none' : '1px solid var(--border)',
                          background: activeDiet===dt ? 'linear-gradient(135deg,#FFB020,#FF6B5E)' : 'var(--bg-card)',
                          color: activeDiet===dt ? '#000' : 'var(--text-muted)',
                          fontWeight: activeDiet===dt ? 700 : 400,
                          cursor:'pointer', fontSize:'0.78rem'
                        }}>{dt}</motion.button>
                    ))}
                  </div>
                </div>

                <div style={{ color:'var(--text-muted)', fontSize:'0.82rem', marginBottom:'16px' }}>
                  Showing <span style={{ color:'#D97706', fontWeight:700 }}>{filtered.length}</span> of {MEAL_PLANS.length} plans
                </div>

                {/* Plans Grid */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(300px,100%), 1fr))', gap:'28px' }}>
                  {filtered.map((plan, i) => (
                    <motion.div
                      key={plan.id}
                      initial={{ opacity:0, y:30, scale:0.95 }}
                      animate={{ opacity:1, y:0, scale:1 }}
                      transition={{ delay:i*0.07, type:'spring', stiffness:200 }}
                      whileHover={{ y:-10, scale:1.02 }}
                      onHoverStart={() => setHoveredId(plan.id)}
                      onHoverEnd={() => setHoveredId(null)}
                      onClick={() => setSelectedPlan(plan)}
                      style={{
                        ...card, cursor:'pointer', minHeight:'480px',
                        boxShadow: hoveredId===plan.id
                          ? `0 24px 80px ${plan.glow}, 0 0 0 1px ${plan.color}40` 
                          : '0 8px 32px var(--shadow-color)',
                        transition:'box-shadow 0.3s'
                      }}
                    >
                      <div style={{ height:'3px', background:`linear-gradient(90deg,${plan.color},${plan.color}40,transparent)` }}/>
                      <div style={{ padding:'32px' }}>
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'16px' }}>
                          <motion.div
                            animate={hoveredId===plan.id ? { scale:1.3, rotate:[-5,5,-5,0] } : { scale:1 }}
                            style={{
                              fontSize:'4.5rem',
                              filter: hoveredId===plan.id ? `drop-shadow(0 0 16px ${plan.color})` : 'none',
                              transition:'filter 0.3s'
                            }}
                          >{plan.emoji}</motion.div>
                          <div style={{
                            background: plan.difficulty==='Beginner' ? 'rgba(21, 178, 207,0.12)'
                              : plan.difficulty==='Intermediate' ? 'rgba(255,215,0,0.12)'
                              : 'rgba(46,125,255,0.12)',
                            border:`1px solid ${plan.difficulty==='Beginner' ? 'rgba(157,206,44,0.3)' : plan.difficulty==='Intermediate' ? 'rgba(255,215,0,0.3)' : 'rgba(255,107,94,0.3)'}`,
                            borderRadius:'99px', padding:'6px 16px',
                            color: plan.difficulty==='Beginner' ? '#9DCE2C' : plan.difficulty==='Intermediate' ? '#FFD700' : '#FF6B5E',
                            fontSize:'0.8rem', fontWeight:700
                          }}>{plan.difficulty}</div>
                        </div>

                        <h3 style={{ fontFamily:"'Clash Display',sans-serif", fontSize:'1.4rem', color: 'var(--text-primary)', margin:0, marginBottom:'14px', fontWeight:700 }}>
                          {plan.name}
                        </h3>
                        <p style={{ color:'var(--text-muted)', fontSize:'0.9rem', margin:0, marginBottom:'14px', lineHeight:1.5 }}>
                          {plan.description}
                        </p>

                        <div style={{ display:'flex', flexWrap:'wrap', gap:'5px', marginBottom:'16px' }}>
                          {plan.tags.map(t => (
                            <span key={t} style={{
                              background:`${plan.color}10`, border:`1px solid ${plan.color}25`,
                              borderRadius:'6px', padding:'5px 16px',
                              color:plan.color, fontSize:'0.8rem', fontWeight:600
                            }}>{t}</span>
                          ))}
                        </div>

                        {/* Macro bars */}
                        {[
                          { label:'Protein', val:plan.protein, max:220, color:'#15B2CF' },
                          { label:'Carbs',   val:plan.carbs,   max:360, color:'#FFB020' },
                          { label:'Fat',     val:plan.fat,     max:160, color:'#7B61FF' },
                        ].map(m => (
                          <div key={m.label} style={{ marginBottom:'14px' }}>
                            <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'3px' }}>
                              <span style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>{m.label}</span>
                              <span style={{ color:m.color, fontSize:'0.88rem', fontWeight:700 }}>{m.val}g</span>
                            </div>
                            <div style={{ height:'12px', background:'var(--border)', borderRadius:'99px', overflow:'hidden' }}>
                              <motion.div
                                initial={{ width:0 }}
                                animate={{ width:`${(m.val/m.max)*100}%` }}
                                transition={{ duration:1, delay:i*0.1+0.3 }}
                                style={{ height:'100%', background:m.color, borderRadius:'99px', boxShadow:`0 0 6px ${m.color}60` }}
                              />
                            </div>
                          </div>
                        ))}

                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'8px', marginTop:'14px' }}>
                          {[
                            { label:'Calories', val:`${plan.calories} kcal`, color:plan.color },
                            { label:'Duration', val:plan.duration,           color:'#4FD3ED' },
                          ].map(s => (
                            <div key={s.label} style={{
                              background:'var(--border)',
                              borderRadius:'10px', padding:'16px',
                              textAlign:'center', border:'1px solid var(--border)'
                            }}>
                              <div style={{ color:s.color, fontWeight:800, fontSize:'1.1rem' }}>{s.val}</div>
                              <div style={{ color:'#374151', fontSize:'0.65rem', marginTop:'1px' }}>{s.label}</div>
                            </div>
                          ))}
                        </div>

                        <motion.div
                          animate={hoveredId===plan.id ? { opacity:1, y:0 } : { opacity:0, y:8 }}
                          style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'6px', color:plan.color, fontSize:'0.82rem', fontWeight:700, marginTop:'12px' }}
                        >View Plan ↗</motion.div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ═══ DAILY SCHEDULE TAB ═══ */}
            {activeTab === 'daily' && (
              <motion.div key="daily"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                {/* Plan selector */}
                <div style={{ marginBottom:'20px', display:'flex', gap:'12px', alignItems:'center', flexWrap:'wrap' }}>
                  <span style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>Active Plan:</span>
                  {MEAL_PLANS.map(p => (
                    <motion.button key={p.id} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                      onClick={() => setActivePlanView(p)}
                      style={{
                        padding:'7px 16px', borderRadius:'99px',
                        border: activePlanView?.id===p.id ? `1px solid ${p.color}50` : '1px solid var(--border)',
                        background: activePlanView?.id===p.id ? `${p.color}15` : 'var(--bg-card)',
                        color: activePlanView?.id===p.id ? p.color : 'var(--text-muted)',
                        fontWeight: activePlanView?.id===p.id ? 700 : 400,
                        cursor:'pointer', fontSize:'0.82rem',
                        display:'flex', alignItems:'center', gap:'6px'
                      }}
                    >{p.emoji} {p.name}</motion.button>
                  ))}
                </div>

                {/* Day tabs */}
                <div style={{ display:'flex', gap:'8px', marginBottom:'24px', flexWrap:'wrap' }}>
                  {DAYS.map((day, i) => {
                    const dayMeals = activePlanView?.meals?.[day] || []
                    const dayKcal = dayMeals.reduce((a, m) => a + (m.cal || 0), 0)
                    const active = activeDay === day
                    return (
                      <motion.button key={day} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                        onClick={() => setActiveDay(day)}
                        style={{
                          padding:'10px 16px', borderRadius:'14px',
                          border: active ? 'none' : '1px solid var(--border)',
                          background: active ? 'linear-gradient(135deg,#FFB020,#FF6B5E)' : 'var(--bg-card)',
                          color: active ? '#000' : 'var(--text-muted)',
                          fontWeight: active ? 700 : 400, cursor:'pointer',
                          fontSize:'0.82rem', textAlign:'center', minWidth:'80px'
                        }}
                      >
                        <div style={{ fontWeight:700 }}>{day.slice(0,3)}</div>
                        <div style={{ fontSize:'0.68rem', opacity:0.8 }}>{dayMeals.length ? `${dayKcal.toLocaleString('en-GB')} kcal` : '—'}</div>
                      </motion.button>
                    )
                  })}
                </div>

                {!activePlanView ? (
                  <div style={{ ...card, padding:'48px', textAlign:'center' }}>
                    <div style={{ fontSize:'3rem', marginBottom:'12px' }}>👆</div>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.9rem' }}>Select a meal plan above to view your daily schedule</div>
                  </div>
                ) : currentPlanMeals.length === 0 ? (
                  <div style={{ ...card, padding:'48px', textAlign:'center' }}>
                    <div style={{ fontSize:'3rem', marginBottom:'12px' }}>📅</div>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.9rem' }}>No meals defined for {activeDay} — rest or freestyle day!</div>
                  </div>
                ) : (
                  <div>
                    {/* Daily macro summary */}
                    <div style={{ ...card, padding:'24px', marginBottom:'20px',
                      background:'linear-gradient(135deg, var(--bg-card), rgba(21, 178, 207,0.04))',
                      border:`1px solid ${activePlanView.color}20` 
                    }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:'16px' }}>
                        <div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.78rem', textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'4px' }}>
                            {activeDay} Total
                          </div>
                          <div style={{ fontFamily:"'Clash Display',sans-serif", fontSize:'2.2rem', fontWeight:800, color:activePlanView.color }}>
                            {currentPlanMeals.reduce((a,m)=>a+m.cal,0)}
                            <span style={{ fontSize:'1rem', color:'var(--text-muted)', fontWeight:400 }}> kcal</span>
                          </div>
                        </div>
                        <div style={{ display:'flex', gap:'20px' }}>
                          {[
                            { label:'Protein', val:currentPlanMeals.reduce((a,m)=>a+m.p,0), color:'#15B2CF', unit:'g' },
                            { label:'Carbs',   val:currentPlanMeals.reduce((a,m)=>a+m.c,0), color:'#FFB020', unit:'g' },
                            { label:'Fat',     val:currentPlanMeals.reduce((a,m)=>a+m.f,0), color:'#7B61FF', unit:'g' },
                            { label:'Meals',   val:currentPlanMeals.length,                  color:'#FF6B5E', unit:'' },
                          ].map(m => (
                            <div key={m.label} style={{ textAlign:'center' }}>
                              <div style={{ color:m.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.4rem', fontWeight:700 }}>{m.val}{m.unit}</div>
                              <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>{m.label}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Timeline */}
                    <div style={{ position:'relative' }}>
                      {/* Timeline line */}
                      <div style={{
                        position:'absolute', left:'52px', top:'24px', bottom:'24px',
                        width:'2px', background:'var(--border)',
                        borderRadius:'99px'
                      }}/>

                      {currentPlanMeals.map((meal, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity:0, x:-20 }}
                          animate={{ opacity:1, x:0 }}
                          transition={{ delay:i*0.08 }}
                          style={{ display:'flex', gap:'20px', marginBottom:'16px', alignItems:'flex-start' }}
                        >
                          {/* Time */}
                          <div style={{ minWidth:'80px', textAlign:'right', paddingTop:'16px' }}>
                            <div style={{ color:activePlanView.color, fontSize:'0.78rem', fontWeight:700 }}>{meal.time}</div>
                          </div>

                          {/* Dot */}
                          <div style={{
                            width:'12px', height:'12px', borderRadius:'50%',
                            background:activePlanView.color, marginTop:'20px',
                            flexShrink:0, position:'relative', zIndex:1,
                            boxShadow:`0 0 10px ${activePlanView.glow}` 
                          }}/>

                          {/* Meal card */}
                          <motion.div
                            whileHover={{ x:4, boxShadow:`0 8px 32px ${activePlanView.glow}` }}
                            style={{
                              flex:1, ...card, padding:'20px',
                              border:`1px solid ${activePlanView.color}15`,
                              cursor:'pointer', overflow:'visible'
                            }}
                          >
                            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'12px' }}>
                              <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
                                <span style={{ fontSize:'2rem' }}>{meal.emoji}</span>
                                <div>
                                  <div style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1rem', fontWeight:700 }}>{meal.name}</div>
                                  <div style={{
                                    display:'inline-block',
                                    background:`${activePlanView.color}12`,
                                    border:`1px solid ${activePlanView.color}25`,
                                    borderRadius:'99px', padding:'2px 10px',
                                    color:activePlanView.color, fontSize:'0.7rem', fontWeight:600, marginTop:'3px'
                                  }}>{meal.type}</div>
                                </div>
                              </div>
                              <div style={{ textAlign:'right' }}>
                                <div style={{ color:activePlanView.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.3rem', fontWeight:800 }}>{meal.cal}</div>
                                <div style={{ color:'var(--text-muted)', fontSize:'0.7rem' }}>calories</div>
                              </div>
                            </div>

                            {/* Macros */}
                            <div style={{ display:'flex', gap:'12px', marginBottom:'12px', flexWrap:'wrap' }}>
                              {[
                                { label:'P', val:`${meal.p}g`, color:'#15B2CF' },
                                { label:'C', val:`${meal.c}g`, color:'#FFB020' },
                                { label:'F', val:`${meal.f}g`, color:'#7B61FF' },
                                { label:'Prep', val:`${meal.prep}m`, color:'#4FD3ED' },
                              ].map(m => (
                                <span key={m.label} style={{
                                  background:'var(--border)',
                                  border:'1px solid var(--border)',
                                  borderRadius:'8px', padding:'4px 10px',
                                  color:m.color, fontSize:'0.75rem', fontWeight:600
                                }}>{m.label}: {m.val}</span>
                              ))}
                            </div>

                            {/* Ingredients */}
                            <div style={{ display:'flex', flexWrap:'wrap', gap:'6px' }}>
                              {meal.ingredients.map(ing => (
                                <span key={ing} style={{
                                  background:'var(--border)',
                                  borderRadius:'6px', padding:'3px 10px',
                                  color:'var(--text-muted)', fontSize:'0.72rem'
                                }}>• {ing}</span>
                              ))}
                            </div>
                          </motion.div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* ═══ NUTRITION TRACKER TAB ═══ */}
            {activeTab === 'nutrition' && (
              <motion.div key="nutrition"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap:'20px', marginBottom:'20px' }}>
                  {/* Weekly chart */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                      📈 Weekly Calorie Overview
                    </h3>
                    {weeklyError ? (
                      <div style={{ color:'#FF6B5E', fontSize:'0.85rem', padding:'20px 0', textAlign:'center' }}>{weeklyError}</div>
                    ) : !weeklyReal ? (
                      <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', padding:'20px 0', textAlign:'center' }}>Loading this week…</div>
                    ) : (
                    <div style={{ display:'flex', alignItems:'flex-end', gap:'12px', height:'140px', marginBottom:'8px' }}>
                      {(() => {
                        const goal = weeklyReal[0]?.goal ?? todayNutri?.goalCalories ?? meProfile?.calorieGoal ?? null
                        const max = Math.max(goal || 0, ...weeklyReal.map(d => d.cal || 0), 1)
                        const goalH = goal ? (goal / max) * 100 : 0
                        return weeklyReal.map((d, i) => {
                          const actH = ((d.cal || 0) / max) * 100
                          return (
                          <div key={d.day + i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', height:'100%', justifyContent:'flex-end', position:'relative' }}>
                            {/* Goal line — hidden until onboarding sets a goal */}
                            {goal ? (
                            <div style={{
                              position:'absolute', bottom:`${goalH}%`, left:0, right:0,
                              height:'1px', background:'rgba(46,125,255,0.3)',
                              borderTop:'1px dashed rgba(46,125,255,0.5)'
                            }}/>) : null}
                            <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginBottom:'4px' }}>{d.cal || 0}</div>
                            <motion.div
                              initial={{ height:0 }}
                              animate={{ height:`${actH}%` }}
                              transition={{ delay:i*0.08, duration:0.6, type:'spring' }}
                              style={{
                                width:'100%', borderRadius:'6px 6px 0 0',
                                background: (goal && (d.cal || 0) > goal)
                                  ? 'linear-gradient(180deg,#FF6B5E,#FF6B5E80)'
                                  : 'linear-gradient(180deg,#FFB020,#FFB02040)',
                                boxShadow: (goal && (d.cal || 0) >= goal * 0.97) ? '0 0 16px rgba(255,107,94,0.4)' : 'none'
                              }}
                            />
                            <div style={{ color:'var(--text-muted)', fontSize:'0.7rem', marginTop:'6px', fontWeight:600 }}>{d.day}</div>
                          </div>
                          )
                        })
                      })()}
                    </div>
                    )}
                    {weeklyReal && weeklyReal.every(d => !(d.cal > 0)) && (
                      <div style={{ color:'var(--text-muted)', fontSize:'0.8rem', marginBottom:'8px' }}>No meals logged this week yet — log a meal and this chart fills in.</div>
                    )}
                    <div style={{ display:'flex', gap:'16px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                        <div style={{ width:'12px', height:'12px', borderRadius:'2px', background:'#FFB020' }}/>
                        <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>Under goal</span>
                      </div>
                      <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                        <div style={{ width:'12px', height:'12px', borderRadius:'2px', background:'#FF6B5E' }}/>
                        <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>Over goal</span>
                      </div>
                    </div>
                  </div>

                  {/* Daily breakdown — real logged data, never constants.
                      Fiber/sugar/sodium are not tracked by the backend, so
                      those rows were removed rather than shown as fake numbers. */}
                  <div style={{ ...card, padding:'24px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1rem', marginBottom:'16px' }}>
                      Today's Nutrients
                    </h3>
                    {nutriError && (
                      <div style={{ color:'#FF6B5E', fontSize:'0.8rem', marginBottom:'12px' }}>{nutriError}</div>
                    )}
                    {[
                      { label:'Calories',  current:Math.round(todayNutri?.totalCalories || 0), goal:todayNutri?.goalCalories ?? meProfile?.calorieGoal ?? null, color:'#FF6B5E',  unit:'kcal' },
                      { label:'Protein',   current:Math.round(todayNutri?.protein || 0),  goal:meProfile?.proteinGoal ?? null,  color:'#15B2CF',  unit:'g' },
                      { label:'Carbs',     current:Math.round(todayNutri?.carbs || 0),    goal:meProfile?.carbGoal ?? null,  color:'#FFB020',  unit:'g' },
                      { label:'Fat',       current:Math.round(todayNutri?.fat || 0),      goal:meProfile?.fatGoal ?? null,   color:'#7B61FF',  unit:'g' },
                      { label:'Water',     current:Math.round((waterLogs.reduce((a, l) => a + (l.amountMl || 0), 0)) / 100) / 10, goal:waterGoalL, color:'#60A5FA', unit:'L' },
                    ].map((n,i) => (
                      <div key={n.label} style={{ marginBottom:'12px' }}>
                        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'4px' }}>
                          <span style={{ color:'var(--text-faint)', fontSize:'0.8rem' }}>{n.label}</span>
                          <span style={{ color:n.color, fontSize:'0.8rem', fontWeight:600 }}>{n.current} / {n.goal ? `${n.goal}${n.unit}` : '—'}</span>
                        </div>
                        <div style={{ height:'6px', background:'var(--border)', borderRadius:'99px', overflow:'hidden' }}>
                          <motion.div
                            initial={{ width:0 }}
                            animate={{ width:`${n.goal ? Math.min((n.current/n.goal)*100,100) : 0}%` }}
                            transition={{ duration:1, delay:i*0.08 }}
                            style={{ height:'100%', background:n.color, borderRadius:'99px', boxShadow:`0 0 6px ${n.color}50` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Macro heatmap by day */}
                <div style={{ ...card, padding:'28px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                    🔥 Macro Distribution Heatmap
                  </h3>
                  <div style={{ overflowX:'auto' }}>
                    <table style={{ width:'100%', borderCollapse:'separate', borderSpacing:'6px' }}>
                      <thead>
                        <tr>
                          <th style={{ color:'var(--text-muted)', fontSize:'0.72rem', textAlign:'left', padding:'4px 8px' }}>Macro</th>
                          {DAYS.map(d => (
                            <th key={d} style={{ color:'var(--text-muted)', fontSize:'0.72rem', textAlign:'center', padding:'4px 8px' }}>{d.slice(0,3)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { label:'Protein', key:'protein', max:210, color:'#15B2CF' },
                          { label:'Carbs',   key:'carbs',max:320, color:'#FFB020' },
                          { label:'Fat',     key:'fat', max:85,  color:'#7B61FF' },
                          { label:'Calories',key:'cal', max:2800,color:'#FF6B5E' },
                        ].map(row => (
                          <tr key={row.label}>
                            <td style={{ color:'var(--text-faint)', fontSize:'0.8rem', padding:'4px 8px', whiteSpace:'nowrap' }}>{row.label}</td>
                            {(weeklyReal || []).map((day,di) => {
                              const val = day[row.key]
                              const pct = val/row.max
                              return (
                                <td key={di} style={{ padding:'4px 2px', textAlign:'center' }}>
                                  <motion.div
                                    initial={{ opacity:0, scale:0.5 }}
                                    animate={{ opacity:1, scale:1 }}
                                    transition={{ delay:di*0.05 }}
                                    title={`${day.day}: ${val}`}
                                    style={{
                                      height:'36px', borderRadius:'8px',
                                      background: `${row.color}${Math.round(pct*80+20).toString(16).padStart(2,'0')}`,
                                      display:'flex', alignItems:'center', justifyContent:'center',
                                      fontSize:'0.65rem', color:'var(--text-primary)',
                                      fontWeight:600, cursor:'pointer',
                                      boxShadow: pct > 0.9 ? `0 0 8px ${row.color}50` : 'none'
                                    }}
                                  >{row.key==='cal' ? `${(val/1000).toFixed(1)}k` : `${val}g`}</motion.div>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══ GROCERY TAB ═══ */}
            {activeTab === 'grocery' && (
              <motion.div key="grocery"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                {/* Summary */}
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap:'28px', marginBottom:'20px', width:'100%' }}>
                  {[
                    { label:'Total Items',    val:Object.values(GROCERY_LIST).flat().length, icon:'🛒', color:'#FFB020' },
                    { label:'Est. Cost',      val:`₹${Object.values(GROCERY_LIST).flat().reduce((s,i)=>s+parseInt(i.price.replace(/[₹,]/g,'')),0).toLocaleString('en-IN')}`, icon:'💰', color:'#FFD700' },
                    { label:'Checked',        val:`${checkedGrocery.length}/${Object.values(GROCERY_LIST).flat().length}`, icon:'✅', color:'#4FD3ED' },
                    { label:'Categories',     val:Object.keys(GROCERY_LIST).length, icon:'📦', color:'#7B61FF' },
                  ].map(s => (
                    <motion.div key={s.label} whileHover={{ y:-4 }} style={{
                      ...card, padding:'20px',
                      background:`${s.color}08`, border:`1px solid ${s.color}20` 
                    }}>
                      <div style={{ fontSize:'1.8rem', marginBottom:'8px' }}>{s.icon}</div>
                      <div style={{ color:s.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.6rem', fontWeight:800 }}>{s.val}</div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.78rem', marginTop:'4px' }}>{s.label}</div>
                    </motion.div>
                  ))}
                </div>

                {/* Grocery sections */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:'20px' }}>
                  {Object.entries(GROCERY_LIST).map(([category, items], ci) => {
                    const catColors = { Proteins:'#15B2CF', Carbs:'#FFB020', Vegetables:'#22D3EE', Fats:'#FFD700' }
                    const catColor = catColors[category] || '#FFB020'
                    const catIcons = { Proteins:'🍗', Carbs:'🍚', Vegetables:'🥦', Fats:'🥑' }
                    return (
                      <motion.div
                        key={category}
                        initial={{ opacity:0, y:20 }}
                        animate={{ opacity:1, y:0 }}
                        transition={{ delay:ci*0.1 }}
                        style={{ ...card, padding:'24px', border:`1px solid ${catColor}15` }}
                      >
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'16px' }}>
                          <h3 style={{ fontFamily:"'Clash Display',sans-serif", color:catColor, fontSize:'1.1rem', fontWeight:700, margin:0, display:'flex', gap:'8px', alignItems:'center' }}>
                            {catIcons[category]} {category}
                          </h3>
                          <span style={{
                            background:`${catColor}15`, border:`1px solid ${catColor}30`,
                            borderRadius:'99px', padding:'3px 10px',
                            color:catColor, fontSize:'0.72rem', fontWeight:600
                          }}>{items.filter(i=>checkedGrocery.includes(i.item)).length}/{items.length}</span>
                        </div>
                        {items.map((item, ii) => {
                          const checked = checkedGrocery.includes(item.item)
                          return (
                            <motion.div
                              key={item.item}
                              initial={{ opacity:0, x:-10 }}
                              animate={{ opacity:1, x:0 }}
                              transition={{ delay:ci*0.1+ii*0.04 }}
                              onClick={() => toggleGrocery(item.item)}
                              style={{
                                display:'flex', alignItems:'center',
                                justifyContent:'space-between',
                                padding:'10px 12px', marginBottom:'6px',
                                borderRadius:'12px', cursor:'pointer',
                                background: checked ? `${catColor}08` : 'var(--border)',
                                border:`1px solid ${checked ? catColor+'30' : 'var(--border)'}`,
                                opacity: checked ? 0.6 : 1,
                                transition:'all 0.2s'
                              }}
                            >
                              <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
                                <div style={{
                                  width:'20px', height:'20px', borderRadius:'6px',
                                  background: checked ? catColor : 'var(--border)',
                                  border:`2px solid ${checked ? catColor : 'var(--track)'}`,
                                  display:'flex', alignItems:'center', justifyContent:'center',
                                  color:'#000', fontSize:'0.7rem', flexShrink:0,
                                  transition:'all 0.2s'
                                }}>{checked ? '✓' : ''}</div>
                                <span style={{ fontSize:'1.1rem' }}>{item.emoji}</span>
                                <div>
                                  <div style={{
                                    color: checked ? 'var(--text-muted)' : 'var(--text-faint)',
                                    fontSize:'0.85rem', fontWeight:500,
                                    textDecoration: checked ? 'line-through' : 'none'
                                  }}>{item.item}</div>
                                  <div style={{ color:'var(--text-muted)', fontSize:'0.7rem' }}>{item.qty} · {item.cal} kcal/100g</div>
                                </div>
                              </div>
                              <span style={{ color:catColor, fontWeight:700, fontSize:'0.85rem' }}>{item.price}</span>
                            </motion.div>
                          )
                        })}
                      </motion.div>
                    )
                  })}
                </div>
              </motion.div>
            )}

            {/* ═══ MACRO CALCULATOR TAB ═══ */}
            {activeTab === 'macros' && (
              <motion.div key="macros"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                {/* Goal selector */}
                <div style={{ display:'flex', gap:'10px', marginBottom:'24px', flexWrap:'wrap' }}>
                  {Object.keys(MACRO_TARGETS).map(goal => (
                    <motion.button key={goal} whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                      onClick={() => setActiveMacroGoal(goal)}
                      style={{
                        padding:'9px 18px', borderRadius:'12px',
                        border: activeMacroGoal===goal ? 'none' : '1px solid var(--border)',
                        background: activeMacroGoal===goal ? 'linear-gradient(135deg,#FFB020,#FF6B5E)' : 'var(--bg-card)',
                        color: activeMacroGoal===goal ? '#000' : 'var(--text-muted)',
                        fontWeight: activeMacroGoal===goal ? 700 : 400,
                        cursor:'pointer', fontSize:'0.85rem'
                      }}>{goal}</motion.button>
                  ))}
                </div>

                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'20px', marginBottom:'20px' }}>

                  {/* Big macro display */}
                  <div style={{ ...card, padding:'32px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'24px' }}>
                      🎯 Daily Targets — {activeMacroGoal}
                    </h3>
                    {[
                      { label:'Calories', val:macroTarget.cal, unit:'kcal', color:'#15B2CF', icon:'🔥', pct:100, desc:'Total energy target' },
                      { label:'Protein',  val:macroTarget.p,   unit:'g',    color:'#15B2CF', icon:'💪', pct:Math.round((macroTarget.p*4/macroSumKcal)*100), desc:'Muscle building & repair' },
                      { label:'Carbs',    val:macroTarget.c,   unit:'g',    color:'#FFB020', icon:'⚡', pct:Math.round((macroTarget.c*4/macroSumKcal)*100), desc:'Energy & performance' },
                      { label:'Fat',      val:macroTarget.f,   unit:'g',    color:'#FFD700', icon:'🥑', pct:Math.round((macroTarget.f*9/macroSumKcal)*100), desc:'Hormones & cell health' },
                    ].map((m,i) => (
                      <div key={m.label} style={{ marginBottom:'20px' }}>
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'8px' }}>
                          <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                            <span>{m.icon}</span>
                            <span style={{ color:'var(--text-primary)', fontWeight:600 }}>{m.label}</span>
                            <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>{m.desc}</span>
                          </div>
                          <div style={{ textAlign:'right' }}>
                            <span style={{ color:m.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.4rem', fontWeight:800 }}>{m.val}</span>
                            <span style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}> {m.unit}</span>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.7rem' }}>{m.pct}% of calories</div>
                          </div>
                        </div>
                        <div style={{ height:'10px', background:'var(--border)', borderRadius:'99px', overflow:'hidden' }}>
                          <motion.div
                            initial={{ width:0 }}
                            animate={{ width:`${m.pct}%` }}
                            transition={{ duration:1.2, delay:i*0.15, type:'spring' }}
                            style={{
                              height:'100%', background:`linear-gradient(90deg,${m.color},${m.color}80)`,
                              borderRadius:'99px', boxShadow:`0 0 10px ${m.color}50` 
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Pie donut visual */}
                  <div style={{ ...card, padding:'32px', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'24px', textAlign:'center' }}>
                      📊 Macro Split
                    </h3>
                    <svg width="200" height="200" viewBox="0 0 200 200">
                      <defs>
                        {['#15B2CF','#7B61FF','#FFD700'].map((c,i) => (
                          <radialGradient key={i} id={`grad${i}`}>
                            <stop offset="0%" stopColor={c} stopOpacity="0.9"/>
                            <stop offset="100%" stopColor={c} stopOpacity="0.5"/>
                          </radialGradient>
                        ))}
                      </defs>
                      {(() => {
                        const pCal = macroTarget.p * 4
                        const cCal = macroTarget.c * 4
                        const fCal = macroTarget.f * 9
                        const total = pCal + cCal + fCal
                        const segments = [
                          { val:pCal/total, color:'#15B2CF', label:'Protein' },
                          { val:cCal/total, color:'#FFB020', label:'Carbs' },
                          { val:fCal/total, color:'#FFD700', label:'Fat' },
                        ]
                        let cumulative = 0
                        const cx=100, cy=100, r=70, ir=45
                        return segments.map((seg,i) => {
                          const startAngle = cumulative * 2 * Math.PI - Math.PI/2
                          cumulative += seg.val
                          const endAngle = cumulative * 2 * Math.PI - Math.PI/2
                          const x1=cx+r*Math.cos(startAngle), y1=cy+r*Math.sin(startAngle)
                          const x2=cx+r*Math.cos(endAngle),   y2=cy+r*Math.sin(endAngle)
                          const ix1=cx+ir*Math.cos(startAngle),iy1=cy+ir*Math.sin(startAngle)
                          const ix2=cx+ir*Math.cos(endAngle),  iy2=cy+ir*Math.sin(endAngle)
                          const large = seg.val > 0.5 ? 1 : 0
                          const d = `M${ix1},${iy1} L${x1},${y1} A${r},${r} 0 ${large},1 ${x2},${y2} L${ix2},${iy2} A${ir},${ir} 0 ${large},0 ${ix1},${iy1}` 
                          return (
                            <motion.path
                              key={seg.label}
                              d={d} fill={seg.color}
                              initial={{ opacity:0, scale:0.5 }}
                              animate={{ opacity:0.85, scale:1 }}
                              transition={{ delay:i*0.2, duration:0.6 }}
                              style={{ filter:`drop-shadow(0 0 6px ${seg.color}60)` }}
                            />
                          )
                        })
                      })()}
                      <text x="100" y="95" textAnchor="middle" fill="var(--text-primary)" fontSize="16" fontWeight="800" fontFamily="'Clash Display',sans-serif">{macroSumKcal.toLocaleString('en-GB')}</text>
                      <text x="100" y="112" textAnchor="middle" fill="var(--text-muted)" fontSize="11">kcal from macros</text>
                    </svg>
                    <div style={{ display:'flex', gap:'20px', marginTop:'16px' }}>
                      {[
                        { label:'Protein', color:'#15B2CF', pct:Math.round((macroTarget.p*4/(macroTarget.p*4+macroTarget.c*4+macroTarget.f*9))*100) },
                        { label:'Carbs',   color:'#FFB020', pct:Math.round((macroTarget.c*4/(macroTarget.p*4+macroTarget.c*4+macroTarget.f*9))*100) },
                        { label:'Fat',     color:'#FFD700', pct:Math.round((macroTarget.f*9/(macroTarget.p*4+macroTarget.c*4+macroTarget.f*9))*100) },
                      ].map(l => (
                        <div key={l.label} style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                          <div style={{ width:'10px', height:'10px', borderRadius:'50%', background:l.color }}/>
                          <span style={{ color:'var(--text-muted)', fontSize:'0.78rem' }}>{l.label} {l.pct}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Meal timing guide */}
                <div style={{ ...card, padding:'28px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                    ⏰ Optimal Meal Timing Guide
                  </h3>
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap:'16px' }}>
                    {[
                      { time:'6-8 AM',     label:'Wake Up Window',    cal:'20-25%',  focus:'Complex carbs + protein',    icon:'🌅', color:'#FFD700', tip:'Fuel morning metabolism' },
                      { time:'10-11 AM',   label:'Mid Morning',       cal:'10-15%',  focus:'Protein + light carbs',       icon:'☀️', color:'#15B2CF', tip:'Prevent muscle catabolism' },
                      { time:'12-2 PM',    label:'Lunch Window',      cal:'25-30%',  focus:'Complete balanced meal',      icon:'🍽️', color:'#15B2CF', tip:'Biggest meal of the day' },
                      { time:'3-4 PM',     label:'Pre-Workout',       cal:'10-15%',  focus:'Fast carbs + small protein',  icon:'💪', color:'#7B61FF', tip:'30-60 min before training' },
                      { time:'6-8 PM',     label:'Post-Workout',      cal:'20-25%',  focus:'Protein + simple carbs',      icon:'🔥', color:'#15B2CF', tip:'Within 30 min post workout' },
                      { time:'9-10 PM',    label:'Night Snack',       cal:'5-10%',   focus:'Slow protein + healthy fat',  icon:'🌙', color:'#A78BFA', tip:'Casein or cottage cheese' },
                    ].map((t,i) => (
                      <motion.div
                        key={t.time}
                        initial={{ opacity:0, y:20 }}
                        animate={{ opacity:1, y:0 }}
                        transition={{ delay:i*0.08 }}
                        whileHover={{ y:-4, boxShadow:`0 8px 24px ${t.color}25` }}
                        style={{
                          background:`${t.color}06`,
                          border:`1px solid ${t.color}20`,
                          borderRadius:'16px', padding:'18px'
                        }}
                      >
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'10px' }}>
                          <span style={{ fontSize:'1.6rem' }}>{t.icon}</span>
                          <span style={{
                            background:`${t.color}15`,
                            border:`1px solid ${t.color}30`,
                            borderRadius:'99px', padding:'3px 10px',
                            color:t.color, fontSize:'0.7rem', fontWeight:700
                          }}>{t.cal}</span>
                        </div>
                        <div style={{ color:t.color, fontWeight:700, fontSize:'0.82rem', marginBottom:'2px' }}>{t.time}</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight:600, fontSize:'0.88rem', marginBottom:'6px' }}>{t.label}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', marginBottom:'6px' }}>{t.focus}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', fontStyle:'italic' }}>💡 {t.tip}</div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══ WATER TRACKER TAB ═══ */}
            {activeTab === 'water' && (
              <motion.div key="water"
                initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-20 }}
              >
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 2fr', gap:'20px', marginBottom:'20px' }}>

                  {/* Big water tracker */}
                  <div style={{ ...card, padding:'32px', textAlign:'center',
                    background:'linear-gradient(135deg, var(--bg-card), rgba(79, 211, 237,0.04))',
                    border:'1px solid rgba(79, 211, 237,0.15)'
                  }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                      💧 Today's Hydration
                    </h3>
                    {waterError && (
                      <div style={{ color:'#FF6B5E', fontSize:'0.8rem', marginBottom:'12px' }}>{waterError}</div>
                    )}
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'12px', marginBottom:'24px' }}>
                      {[...Array(waterGoalGlasses)].map((_,i) => (
                        <motion.div
                          key={i}
                          whileHover={{ scale:1.15 }}
                          whileTap={{ scale:0.9 }}
                          onClick={() => setWaterLevel(i+1)}
                          style={{ cursor:'pointer', textAlign:'center' }}
                        >
                          <motion.div
                            animate={i < waterGlasses ? {
                              scale:[1,1.2,1],
                              filter:[
                                'hue-rotate(0deg)',
                                'hue-rotate(20deg)',
                                'hue-rotate(0deg)'
                              ]
                            } : {}}
                            transition={{ duration:0.4 }}
                            style={{
                              fontSize:'2.2rem',
                              filter: i < waterGlasses ? 'none' : 'grayscale(1) opacity(0.25)',
                              transition:'filter 0.3s',
                              textShadow: i < waterGlasses ? '0 0 16px rgba(79, 211, 237,0.8)' : 'none'
                            }}
                          >💧</motion.div>
                          <div style={{ color: i < waterGlasses ? '#4FD3ED' : '#374151', fontSize:'0.65rem', marginTop:'4px', fontWeight:600 }}>
                            {i+1}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                    <div style={{ fontFamily:"'Clash Display',sans-serif", fontSize:'3rem', fontWeight:900, color:'#4FD3ED', marginBottom:'4px',
                      textShadow:'0 0 30px rgba(79, 211, 237,0.5)'
                    }}>{waterGlasses}<span style={{ fontSize:'1.5rem', color:'var(--text-muted)' }}>/{waterGoalGlasses}</span></div>
                    <div style={{ color:'var(--text-muted)', marginBottom:'20px' }}>{waterGlasses * 250}ml / {waterGoalGlasses * 250}ml</div>
                    <div style={{ height:'12px', background:'var(--border)', borderRadius:'99px', overflow:'hidden', marginBottom:'16px' }}>
                      <motion.div
                        animate={{ width:`${(waterGlasses/waterGoalGlasses)*100}%` }}
                        transition={{ duration:0.5, type:'spring' }}
                        style={{
                          height:'100%',
                          background:'linear-gradient(90deg,#4FD3ED,#60A5FA)',
                          borderRadius:'99px',
                          boxShadow:'0 0 12px rgba(79, 211, 237,0.5)'
                        }}
                      />
                    </div>
                    <div style={{ display:'flex', gap:'10px' }}>
                      <motion.button whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                        onClick={addWaterGlass}
                        style={{
                          flex:1, padding:'12px',
                          background:'linear-gradient(135deg,#4FD3ED,#60A5FA)',
                          border:'none', borderRadius:'12px',
                          color:'#000', fontWeight:700, cursor:'pointer', fontSize:'0.9rem'
                        }}>+ Add Glass 💧</motion.button>
                      <motion.button whileHover={{ scale:1.05 }} whileTap={{ scale:0.95 }}
                        onClick={resetWaterToday}
                        style={{
                          padding:'12px 16px',
                          background:'var(--border)',
                          border:'1px solid var(--border)',
                          borderRadius:'12px', color:'var(--text-muted)',
                          cursor:'pointer', fontSize:'0.9rem'
                        }}>Reset</motion.button>
                    </div>
                  </div>

                  {/* Hydration info */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                      🧬 Hydration Science
                    </h3>
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'16px' }}>
                      {[
                        { title:'Performance',  text:'Even 2% dehydration reduces strength by 10-15% and aerobic performance by 20%', icon:'💪', color:'#15B2CF' },
                        { title:'Fat Loss',      text:'Drinking 500ml before meals reduces calorie intake by 13% and boosts metabolism', icon:'🔥', color:'#1FA8C9' },
                        { title:'Muscle Growth', text:'Muscles are 75% water. Protein synthesis requires optimal hydration for efficiency', icon:'🏋️', color:'#7B61FF' },
                        { title:'Recovery',      text:'Water transports nutrients to cells and removes waste products post-workout', icon:'⚡', color:'#FFD700' },
                        { title:'Brain Power',   text:'3% dehydration impairs cognitive function and reaction time significantly', icon:'🧠', color:'#4FD3ED' },
                        { title:'Digestion',     text:'Adequate hydration improves nutrient absorption and gut health by 40%', icon:'🫁', color:'#15B2CF' },
                      ].map((info,i) => (
                        <motion.div
                          key={info.title}
                          initial={{ opacity:0, scale:0.95 }}
                          animate={{ opacity:1, scale:1 }}
                          transition={{ delay:i*0.07 }}
                          whileHover={{ y:-3 }}
                          style={{
                            background:`${info.color}06`,
                            border:`1px solid ${info.color}20`,
                            borderRadius:'14px', padding:'16px'
                          }}
                        >
                          <div style={{ display:'flex', alignItems:'center', gap:'8px', marginBottom:'8px' }}>
                            <span style={{ fontSize:'1.2rem' }}>{info.icon}</span>
                            <span style={{ color:info.color, fontWeight:700, fontSize:'0.88rem' }}>{info.title}</span>
                          </div>
                          <p style={{ color:'var(--text-muted)', fontSize:'0.78rem', margin:0, lineHeight:1.5 }}>{info.text}</p>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Hydration schedule */}
                <div style={{ ...card, padding:'28px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                    📅 Daily Hydration Schedule
                  </h3>
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'14px' }}>
                    {[
                      { time:'6:30 AM', amount:'500ml', reason:'Kickstart metabolism after overnight fast', icon:'🌅' },
                      { time:'9:00 AM', amount:'250ml', reason:'Mid-morning energy and focus', icon:'☀️' },
                      { time:'12:00 PM',amount:'500ml', reason:'Before lunch for portion control', icon:'🥗' },
                      { time:'2:30 PM', amount:'250ml', reason:'Post-lunch digestion support', icon:'💧' },
                      { time:'4:30 PM', amount:'400ml', reason:'Pre-workout hydration boost', icon:'💪' },
                      { time:'6:00 PM', amount:'500ml', reason:'During and post workout recovery', icon:'🏋️' },
                      { time:'8:00 PM', amount:'250ml', reason:'Evening wind down hydration', icon:'🌙' },
                      { time:'9:30 PM', amount:'150ml', reason:'Pre-sleep hydration (not too much!)', icon:'😴' },
                    ].map((s,i) => {
                      // Schedule ticks are reminders, not intake data: tapping
                      // toggles the tick, persisted on this device.
                      const done = scheduleDone.includes(s.time)
                      return (
                      <motion.div
                        key={s.time}
                        initial={{ opacity:0, y:10 }}
                        animate={{ opacity:1, y:0 }}
                        transition={{ delay:i*0.06 }}
                        whileHover={{ y:-4 }}
                        onClick={() => setScheduleDone(prev => prev.includes(s.time) ? prev.filter(t => t !== s.time) : [...prev, s.time])}
                        style={{
                          background: done ? 'rgba(79, 211, 237,0.08)' : 'var(--border)',
                          border:`1px solid ${done ? 'rgba(79, 211, 237,0.25)' : 'var(--border)'}`,
                          borderRadius:'14px', padding:'16px',
                          cursor:'pointer'
                        }}
                      >
                        <div style={{ fontSize:'1.5rem', marginBottom:'8px' }}>{s.icon}</div>
                        <div style={{ color: done ? '#4FD3ED' : '#15B2CF', fontWeight:700, fontSize:'0.85rem', marginBottom:'2px' }}>{s.time}</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight:700, fontSize:'0.9rem', marginBottom:'6px' }}>{s.amount}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', lineHeight:1.4 }}>{s.reason}</div>
                        <div style={{
                          marginTop:'10px', display:'inline-block',
                          background: done ? 'rgba(79, 211, 237,0.15)' : 'var(--border)',
                          border:`1px solid ${done ? 'rgba(79, 211, 237,0.3)' : 'var(--border)'}`,
                          borderRadius:'99px', padding:'3px 10px',
                          color: done ? '#4FD3ED' : 'var(--text-muted)',
                          fontSize:'0.68rem', fontWeight:700
                        }}>{done ? '✓ Done' : 'Upcoming'}</div>
                      </motion.div>
                      )
                    })}
                  </div>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* ═══ PLAN DETAIL MODAL ═══ */}
        <AnimatePresence>
          {selectedPlan && (
            <motion.div
              initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
              style={{
                position:'fixed', inset:0, zIndex:200,
                background:'var(--shadow-color)',
                backdropFilter:'blur(16px)',
                display:'flex', alignItems:'flex-start',
                justifyContent:'center', padding:'20px', overflowY:'auto'
              }}
              onClick={e => e.target===e.currentTarget && setSelectedPlan(null)}
            >
              <motion.div
                initial={{ scale:0.8, opacity:0, y:60 }}
                animate={{ scale:1, opacity:1, y:0 }}
                exit={{ scale:0.8, opacity:0 }}
                transition={{ type:'spring', stiffness:280, damping:24 }}
                style={{
                  width:'100%', maxWidth:'780px',
                  maxHeight:'calc(100dvh - 40px)', overflowY:'auto', margin:'auto',
                  background:'var(--card-solid)',
                  border:`1px solid ${selectedPlan.color}35`,
                  borderRadius:'32px',
                  boxShadow:`0 60px 120px var(--shadow-color), 0 0 100px ${selectedPlan.glow}`,
                }}
              >
                <div style={{ height:'4px', background:`linear-gradient(90deg,${selectedPlan.color},${selectedPlan.color}60,transparent)`, borderRadius:'32px 32px 0 0' }}/>
                <div style={{ padding:'clamp(20px, 4vw, 36px)' }}>{/* Turn 15: was a fixed 36px — on a 360px phone the modal content + padding could exceed the viewport width; the modal already had maxHeight calc(100dvh - 40px) + overflowY auto, so it never exceeded viewport height. */}

                  {/* Header */}
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'28px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'18px' }}>
                      <motion.div
                        animate={{ rotate:[0,12,-12,0] }}
                        transition={{ duration:3, repeat:Infinity }}
                        style={{ fontSize:'4.5rem', filter:`drop-shadow(0 0 24px ${selectedPlan.color})` }}
                      >{selectedPlan.emoji}</motion.div>
                      <div>
                        <h2 style={{ fontFamily:"'Clash Display',sans-serif", fontSize:'1.8rem', color: 'var(--text-primary)', margin:0, marginBottom:'8px', fontWeight:800 }}>
                          {selectedPlan.name}
                        </h2>
                        <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.88rem', maxWidth:'400px' }}>
                          {selectedPlan.description}
                        </p>
                        <div style={{ display:'flex', gap:'8px', marginTop:'10px', flexWrap:'wrap' }}>
                          {selectedPlan.tags.map(t => (
                            <span key={t} style={{
                              background:`${selectedPlan.color}15`, border:`1px solid ${selectedPlan.color}30`,
                              borderRadius:'99px', padding:'3px 12px',
                              color:selectedPlan.color, fontSize:'0.75rem', fontWeight:700
                            }}>{t}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <button onClick={() => setSelectedPlan(null)} style={{
                      background:'var(--border)',
                      border:'1px solid var(--border)',
                      borderRadius:'50%', width:'40px', height:'40px',
                      color:'var(--text-muted)', cursor:'pointer', fontSize:'1.1rem',
                      display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0
                    }}>✕</button>
                  </div>

                  {/* Stats */}
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(5,1fr)', gap:'12px', marginBottom:'28px' }}>
                    {[
                      { label:'Calories', val:selectedPlan.calories, unit:'kcal',   color:selectedPlan.color, icon:'🔥' },
                      { label:'Protein',  val:selectedPlan.protein,  unit:'g/day',  color:'#15B2CF',           icon:'💪' },
                      { label:'Carbs',    val:selectedPlan.carbs,    unit:'g/day',  color:'#FFB020',           icon:'⚡' },
                      { label:'Fat',      val:selectedPlan.fat,      unit:'g/day',  color:'#FFD700',           icon:'🥑' },
                      { label:'Duration', val:selectedPlan.duration, unit:'',       color:'#4FD3ED',           icon:'📅' },
                    ].map(s => (
                      <div key={s.label} style={{
                        background:`${s.color}08`, border:`1px solid ${s.color}20`,
                        borderRadius:'16px', padding:'16px 12px', textAlign:'center'
                      }}>
                        <div style={{ fontSize:'1.3rem', marginBottom:'6px' }}>{s.icon}</div>
                        <div style={{ color:s.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.3rem', fontWeight:800 }}>
                          {s.val}<span style={{ fontSize:'0.65rem', fontWeight:400 }}> {s.unit}</span>
                        </div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginTop:'2px' }}>{s.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Sample day */}
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'16px' }}>
                    📅 Sample Monday Plan
                  </h3>
                  {(selectedPlan.meals?.Monday || []).map((meal, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity:0, x:-15 }}
                      animate={{ opacity:1, x:0 }}
                      transition={{ delay:i*0.06 }}
                      style={{
                        display:'flex', alignItems:'center', gap:'14px',
                        padding:'14px 18px', marginBottom:'8px',
                        background:'var(--border)',
                        borderRadius:'14px', border:'1px solid var(--border)'
                      }}
                    >
                      <span style={{ color:selectedPlan.color, fontSize:'0.78rem', fontWeight:700, minWidth:'60px' }}>{meal.time}</span>
                      {/* Turn 15: real photo when the dish has one (existing repo
                          asset); the food emoji remains the fallback. */}
                      {meal.photo
                        ? <img src={meal.photo} alt={meal.name} style={{ width:'40px', height:'40px', borderRadius:'10px', objectFit:'cover', flexShrink:0 }} />
                        : <span style={{ fontSize:'1.4rem' }}>{meal.emoji}</span>}
                      <div style={{ flex:1 }}>
                        <div style={{ color:'var(--text-primary)', fontSize:'0.9rem', fontWeight:600 }}>{meal.name}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>{meal.type} · Prep {meal.prep} min</div>
                      </div>
                      <div style={{ display:'flex', gap:'16px', textAlign:'center' }}>
                        {[
                          { l:'kcal', v:meal.cal, c:selectedPlan.color },
                          { l:'P',    v:`${meal.p}g`, c:'#15B2CF' },
                          { l:'C',    v:`${meal.c}g`, c:'#7B61FF' },
                          { l:'F',    v:`${meal.f}g`, c:'#1FA8C9' },
                        ].map(m => (
                          <div key={m.l}>
                            <div style={{ color:m.c, fontWeight:700, fontSize:'0.82rem' }}>{m.v}</div>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.62rem' }}>{m.l}</div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ))}

                  {/* CTAs — all wired. Plans are samples: starting/saving
                      persists the choice on this device (localStorage). */}
                  {planMsg && (
                    <div style={{ marginTop:'16px', fontSize:'0.82rem', color:'#9DCE2C' }}>{planMsg}</div>
                  )}
                  {macroPlan && (
                    <div style={{ marginTop:'16px', padding:'16px', borderRadius:'14px', background:'var(--border)', border:'1px solid var(--border)' }}>
                      <div style={{ fontWeight:700, color:'var(--text-primary)', marginBottom:'8px' }}>
                        {macroPlan.name} — daily macro targets
                      </div>
                      <div style={{ display:'flex', gap:'16px', flexWrap:'wrap', fontSize:'0.85rem', color:'var(--text-muted)' }}>
                        <span>🔥 {macroPlan.calories} kcal</span>
                        <span>💪 {macroPlan.protein}g protein</span>
                        <span>🍞 {macroPlan.carbs}g carbs</span>
                        <span>🥑 {macroPlan.fat}g fat</span>
                      </div>
                      <div style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginTop:'8px' }}>
                        Targets from the plan definition; individual days vary by their meals.
                      </div>
                    </div>
                  )}
                  {/* Turn 18 — show the delta vs the user's computed target
                      before they start a plan, so the plan's numbers never
                      silently overwrite personalised goals. Turn 20 — flag
                      protein that does not scale: a fixed plan's grams are
                      the same for a 55 kg user as for a 90 kg one. */}
                  {meProfile?.calorieGoal && (() => { const delta = planDelta(selectedPlan); return delta && (
                    <div style={{ marginTop:'16px', padding:'12px 14px', borderRadius:'12px', background:'rgba(79,211,237,0.08)', border:'1px solid rgba(79,211,237,0.25)', fontSize:'0.85rem', color:'var(--text-primary)' }}>
                      Your target: <b>{meProfile.calorieGoal.toLocaleString('en-GB')} kcal/day</b> · This plan: <b>{selectedPlan.calories.toLocaleString('en-GB')} kcal/day</b> ({delta.text}).
                      Starting this plan sets your goals to the plan&apos;s numbers.
                      {meProfile?.weight && selectedPlan.protein / meProfile.weight > 2.2 && (
                        <span style={{ display:'block', marginTop:'6px', color:'#FFB020' }}>
                          ⚠️ Protein {selectedPlan.protein} g = {(selectedPlan.protein / meProfile.weight).toFixed(1)} g/kg for your {meProfile.weight} kg — above the 2.2 g/kg upper range. The plan&apos;s meals deliver this much.
                        </span>
                      )}
                    </div>
                  ) })()}
                  <div style={{ display:'flex', gap:'12px', marginTop:'28px', flexWrap:'wrap' }}>
                    <motion.button
                      whileHover={{ scale:1.03, boxShadow:`0 12px 40px ${selectedPlan.glow}` }}
                      whileTap={{ scale:0.97 }}
                      onClick={() => startPlan(selectedPlan)}
                      style={{
                        flex:1, padding:'16px',
                        background:`linear-gradient(135deg,${selectedPlan.color},${selectedPlan.color}80)`,
                        border:'none', borderRadius:'16px',
                        color:'#000', fontWeight:900, cursor:'pointer',
                        fontSize:'1rem', fontFamily:"'Clash Display',sans-serif",
                        boxShadow:`0 4px 24px ${selectedPlan.glow}`
                      }}>{confirmPlanId === selectedPlan.id ? 'Tap again to confirm' : '🚀 Start This Plan'}</motion.button>
                    <motion.button whileHover={{ scale:1.03 }} whileTap={{ scale:0.97 }} onClick={() => setMacroPlan(selectedPlan)} style={{
                      padding:'16px 24px',
                      background:'var(--border)',
                      border:'1px solid var(--border)',
                      borderRadius:'16px', color:'var(--text-muted)',
                      cursor:'pointer', fontSize:'0.9rem'
                    }}>📊 View Macros</motion.button>
                    <motion.button whileHover={{ scale:1.03 }} whileTap={{ scale:0.97 }} onClick={() => savePlan(selectedPlan)} style={{
                      padding:'16px 24px',
                      background:'var(--border)',
                      border:'1px solid var(--border)',
                      borderRadius:'16px', color: savedPlanId === selectedPlan.id ? '#9DCE2C' : 'var(--text-muted)',
                      cursor:'pointer', fontSize:'0.9rem'
                    }}>{savedPlanId === selectedPlan.id ? '✓ Saved — goals synced' : '🔖 Save Plan'}</motion.button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  )
}
