'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import NeonButton from '@/components/shared/NeonButton'
import GlassCard from '@/components/shared/GlassCard'
import { staggerContainer, fadeInUp } from '@/lib/animations'
import { auth } from '@/lib/api'
import { weight as weightApi } from '@/lib/api'
import { computeTargets } from '@/lib/nutrition'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'

export default function OnboardingPage() {
  const [currentStep, setCurrentStep] = useState(1)
  const [formData, setFormData] = useState({
    name: '',
    age: '',
    gender: '',
    height: '',
    weight: '',
    goal: '',
    diet: '',
    activity: '',
    // Turn 14 — step 6: the target weight + pace the user actually chooses.
    // The old flow silently saved target = current × 0.9 and never asked;
    // that derivation now only survives as a visible *suggestion* the user
    // can accept or change — never as a stored default.
    targetWeight: '',
    pace: '',
    // Turn 13 — health flags for the coach safety gate. Optional, asked
    // once here (and editable later in Profile). A flagged user gets
    // maintenance calories, never a prescribed deficit.
    isPregnant: false,
    hasDiabetes: false,
    hasEatingDisorder: false,
  })

  const router = useRouter()

  const calculateBMI = () => {
    if (!formData.height || !formData.weight) return 0
    const heightM = formData.height / 100
    return (formData.weight / (heightM * heightM)).toFixed(1)
  }

  const getBMIStatus = (bmi) => {
    if (bmi < 18.5) return { label: 'Underweight', color: 'var(--accent-glow)' }
    if (bmi < 25) return { label: 'Normal', color: 'var(--pop-lime)' }
    if (bmi < 30) return { label: 'Overweight', color: '#FFD700' }
    return { label: 'Obese', color: 'var(--pop-coral)' }
  }

  const [stepError, setStepError] = useState('')
  const [finishing, setFinishing] = useState(false)
  const [saveError, setSaveError] = useState('')

  // Draft persistence: a refresh mid-onboarding used to wipe all 5 steps.
  const DRAFT_KEY = 'nutriai_onboarding_draft'

  // Production-readiness: onboarding must never be a trap. A Google (or any)
  // user with an incomplete profile is routed here and previously had no
  // log-out control at all. auth.logout() revokes the refresh token
  // server-side, then clears local auth storage.
  const [loggingOut, setLoggingOut] = useState(false)
  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try { await auth.logout() } catch { /* local cleanup runs in finally */ }
    try { localStorage.removeItem(DRAFT_KEY) } catch {}
    window.location.href = '/'
  }
  const draftLoaded = useRef(false)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (raw) {
        const draft = JSON.parse(raw)
        if (draft && typeof draft === 'object') {
          setFormData(prev => ({ ...prev, ...draft }))
          if (draft._step >= 1 && draft._step <= 6) setCurrentStep(draft._step)
        }
      }
    } catch {}
    draftLoaded.current = true
  }, [])
  useEffect(() => {
    // Skip the first save: it would overwrite the stored draft with the
    // empty initial form before the restore above has applied.
    if (!draftLoaded.current) return
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...formData, _step: currentStep })) } catch {}
  }, [formData, currentStep])

  // Onboarding ids → the exact vocabularies the profile page uses, so saved
  // values render correctly everywhere instead of being stored verbatim.
  const GOAL_MAP = { lose: 'Fat Loss', muscle: 'Muscle Building', healthy: 'Maintenance', fit: 'Athletic Performance' }
  const DIET_MAP = { vegetarian: 'Vegetarian', vegan: 'Vegan', nonveg: 'No Restriction', keto: 'Keto', any: 'No Restriction' }
  const ACTIVITY_MAP = { beginner: 'light', intermediate: 'moderate', advanced: 'very' }

  const validateStep = (step) => {
    if (step === 1) {
      if (!formData.name.trim()) return 'Please tell us your name'
      const age = Number(formData.age)
      if (!formData.age || isNaN(age) || age < 10 || age > 120) return 'Enter a valid age (10–120)'
      if (!formData.gender) return 'Please pick an option'
    }
    if (step === 2) {
      const h = Number(formData.height), w = Number(formData.weight)
      if (!formData.height || isNaN(h) || h < 100 || h > 250) return 'Enter a valid height in cm (100–250)'
      if (!formData.weight || isNaN(w) || w < 30 || w > 300) return 'Enter a valid weight in kg (30–300)'
    }
    if (step === 3 && !formData.goal) return 'Pick a fitness goal to continue'
    if (step === 4 && !formData.diet) return 'Pick a diet preference to continue'
    if (step === 5 && !formData.activity) return 'Pick your activity level to continue'
    if (step === 6) {
      const tw = Number(formData.targetWeight)
      if (!formData.targetWeight || isNaN(tw) || tw < 30 || tw > 300) return 'Enter a target weight in kg (30–300)'
      const cw = Number(formData.weight)
      const g = GOAL_MAP[formData.goal] || formData.goal
      if (g === 'Fat Loss' && tw >= cw) return 'For fat loss, your target should be below your current weight'
      if (g === 'Muscle Building' && tw < cw) return 'For muscle building, your target should be at or above your current weight'
      if ((g === 'Fat Loss' || g === 'Muscle Building') && !formData.pace) return 'Pick how fast you want to get there (kg per week)'
    }
    return ''
  }

  const finishOnboarding = async () => {
    setFinishing(true); setStepError(''); setSaveError('')
    try {
      // Age has no column on User; store a year-precision birth date derived
      // from the age the user just gave, so the dashboard can show their age
      // instead of a blank. (Exact day is unknown — Jan 1 of the birth year.)
      const birthYear = new Date().getFullYear() - Number(formData.age)
      const activityLevel = ACTIVITY_MAP[formData.activity] || formData.activity
      const fitnessGoal = GOAL_MAP[formData.goal] || formData.goal
      // Personalised goals from the same math the coach uses (Mifflin-St Jeor
      // x activity, -500 fat loss / +250 muscle gain, 2 g/kg protein). Without
      // this, every new user kept the flat 2000 kcal / 150 g default while
      // the coach quietly computed a different target.
      // Turn 14 — the adjustment now comes from the PACE the user chose in
      // step 6 (pace × 7,700 / 7 kcal/day, capped 1 kg/wk loss / 0.5 gain),
      // and the target weight is the one they typed — not current × 0.9.
      const pace = formData.pace ? Number(formData.pace) : 0
      const targets = computeTargets({
        gender: formData.gender,
        age: Number(formData.age),
        heightCm: Number(formData.height),
        weightKg: Number(formData.weight),
        activityLevel,
        fitnessGoal,
        dietType: DIET_MAP[formData.diet] || formData.diet,
        isPregnant: formData.isPregnant,
        hasDiabetes: formData.hasDiabetes,
        hasEatingDisorder: formData.hasEatingDisorder,
        targetWeightKg: Number(formData.targetWeight),
        paceKgPerWeek: pace || undefined,
      })
      const healthFlags = {}
      // Only send a flag the user actually set — the backend stores them
      // on User (migration 20261203210000) and a false value needs no row.
      for (const f of ['isPregnant', 'hasDiabetes', 'hasEatingDisorder']) {
        if (formData[f]) healthFlags[f] = true
      }
      await auth.updateProfile({
        name: formData.name.trim(),
        gender: formData.gender,
        dob: `${birthYear}-01-01`,
        height: Number(formData.height),
        weight: Number(formData.weight),
        fitnessGoal,
        dietType: DIET_MAP[formData.diet] || formData.diet,
        activityLevel,
        ...healthFlags,
        ...(targets ? {
          calorieGoal: targets.calorieGoal,
          proteinGoal: targets.proteinGoal,
          carbGoal: targets.carbGoal,
          fatGoal: targets.fatGoal,
          targetWeight: targets.targetWeight,
          targetWeightPace: pace,
        } : {}),
      })
      // Seed the first weigh-in so the weight trend chart and the coach's
      // learned TDEE have a starting point. Best-effort: onboarding must
      // not fail if this one call does.
      try { await weightApi.log(Number(formData.weight)) } catch {}
      // Redirect ONLY after the backend confirms the save.
      try {
        localStorage.setItem('nutriai_onboarded', '1')
        localStorage.removeItem(DRAFT_KEY)
      } catch {}
      window.location.href = '/dashboard'
    } catch (e) {
      // Stay on step 5 with an error + retry — never silently continue as
      // though setup was saved.
      console.error('Onboarding save failed:', e.message)
      setSaveError(e.response?.data?.error || 'Could not save your setup. Check your connection and try again.')
    } finally {
      setFinishing(false)
    }
  }

  const nextStep = () => {
    const err = validateStep(currentStep)
    if (err) { setStepError(err); return }
    setStepError('')
    if (currentStep < 6) setCurrentStep(currentStep + 1)
    else finishOnboarding()
  }

  const prevStep = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1)
  }

  const updateFormData = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  // Live target preview on step 5 (Turn 13): the same math the
  // coach uses, so the floor and safety gate are visible BEFORE saving —
  // not discovered later on the coach page.
  const previewTargets = (() => {
    if (!formData.age || !formData.height || !formData.weight || !formData.goal || !formData.activity) return null
    try {
      return computeTargets({
        gender: formData.gender,
        age: Number(formData.age),
        heightCm: Number(formData.height),
        weightKg: Number(formData.weight),
        activityLevel: ACTIVITY_MAP[formData.activity] || formData.activity,
        fitnessGoal: GOAL_MAP[formData.goal] || formData.goal,
        dietType: DIET_MAP[formData.diet] || formData.diet,
        isPregnant: formData.isPregnant,
        hasDiabetes: formData.hasDiabetes,
        hasEatingDisorder: formData.hasEatingDisorder,
      })
    } catch { return null }
  })()

  // Turn 14 — step 6 helpers. `suggestedTarget` is the old ratio-derived
  // number (current × 0.9 for fat loss) shown ONLY as a tappable
  // suggestion — it is never stored unless the user picks it. `planTargets`
  // is the live plan summary from the target + pace the user typed.
  const suggestedTarget = (() => {
    if (!formData.weight || !formData.goal || !formData.activity) return null
    try {
      const t = computeTargets({
        gender: formData.gender,
        age: Number(formData.age),
        heightCm: Number(formData.height),
        weightKg: Number(formData.weight),
        activityLevel: ACTIVITY_MAP[formData.activity] || formData.activity,
        fitnessGoal: GOAL_MAP[formData.goal] || formData.goal,
        dietType: DIET_MAP[formData.diet] || formData.diet,
        isPregnant: formData.isPregnant,
        hasDiabetes: formData.hasDiabetes,
        hasEatingDisorder: formData.hasEatingDisorder,
      })
      return t?.targetWeight ?? null
    } catch { return null }
  })()

  const planTargets = (() => {
    const tw = Number(formData.targetWeight)
    if (!formData.age || !formData.height || !formData.weight || !formData.goal || !formData.activity) return null
    if (!Number.isFinite(tw) || tw < 30 || tw > 300) return null
    try {
      return computeTargets({
        gender: formData.gender,
        age: Number(formData.age),
        heightCm: Number(formData.height),
        weightKg: Number(formData.weight),
        activityLevel: ACTIVITY_MAP[formData.activity] || formData.activity,
        fitnessGoal: GOAL_MAP[formData.goal] || formData.goal,
        dietType: DIET_MAP[formData.diet] || formData.diet,
        isPregnant: formData.isPregnant,
        hasDiabetes: formData.hasDiabetes,
        hasEatingDisorder: formData.hasEatingDisorder,
        targetWeightKg: tw,
        paceKgPerWeek: formData.pace ? Number(formData.pace) : undefined,
      })
    } catch { return null }
  })()

  const paceOptions = (() => {
    const g = GOAL_MAP[formData.goal] || formData.goal
    if (g === 'Fat Loss') return [0.25, 0.5, 0.75, 1]
    if (g === 'Muscle Building') return [0.25, 0.5]
    return [] // Maintenance / Athletic Performance — no pace, hold steady
  })()

  return (
      <div className="min-h-screen flex items-center justify-center p-4 relative" style={{ zIndex: 1 }}>
      <ScenicBackdrop />
      <button type="button" onClick={handleLogout} disabled={loggingOut}
        aria-label="Log out and return to sign in"
        style={{ position:'absolute', top:'20px', right:'20px', zIndex:2, background:'transparent',
          border:'1px solid var(--border)', borderRadius:'999px', padding:'8px 16px',
          color:'var(--text-muted)', fontSize:'.85rem', fontWeight:600,
          cursor: loggingOut ? 'wait' : 'pointer' }}>
        {loggingOut ? 'Logging out…' : 'Log out'}
      </button>
      {/* Progress Bar */}
      <div className="absolute top-0 left-0 right-0">
        <div className="h-1 bg-white/10">
          <div
            className="h-full transition-all duration-500 bg-[linear-gradient(90deg,var(--pop-coral),var(--pop-amber),var(--pop-lime),var(--pop-cyan),var(--pop-violet))]"
            style={{ width: `${(currentStep / 6) * 100}%` }}
          />
        </div>
        <div className="flex justify-center gap-2 mt-4">
          {[1, 2, 3, 4, 5, 6].map((step) => {
            const sc = ['var(--pop-coral)', 'var(--pop-amber)', 'var(--pop-lime)', 'var(--pop-cyan)', 'var(--pop-violet)'][step - 1]
            return (
            <div
              key={step}
              className="w-2.5 h-2.5 rounded-full transition-all flex items-center justify-center"
              style={step < currentStep
                ? { background: sc }
                : step === currentStep
                  ? { border: `2px solid ${sc}`, background: 'transparent' }
                  : { background: 'rgba(255,255,255,0.15)' }}
            >
              {step < currentStep && <span className="text-xs">✓</span>}
            </div>
            )
          })}
        </div>
      </div>

      <motion.div
        variants={staggerContainer}
        initial="initial"
        animate="animate"
        className="max-w-[600px] w-full p-10"
      >
        <GlassCard className="w-full p-10">
          <AnimatePresence mode="wait">
            {/* STEP 1 */}
            {currentStep === 1 && (
              <motion.div
                key="step1"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  Let's get to know you 👋
                </h2>
                <div className="space-y-4">
                  <input
                    type="text"
                    placeholder="Name"
                    value={formData.name}
                    onChange={(e) => updateFormData('name', e.target.value)}
                    className="input-dark"
                  />
                  <input
                    type="number"
                    placeholder="Age"
                    value={formData.age}
                    onChange={(e) => updateFormData('age', e.target.value)}
                    className="input-dark"
                  />
                  <div className="flex gap-3">
                    {['Male', 'Female', 'Other'].map((gender) => (
                      <button
                        key={gender}
                        onClick={() => updateFormData('gender', gender)}
                        className={`px-4 py-2 rounded-lg transition-all ${formData.gender === gender
                          ? 'bg-gradient-to-r from-[var(--pop-violet)] to-[var(--pop-coral)] text-white'
                          : 'glass text-[var(--text-primary)]'
                          }`}
                      >
                        {gender}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* STEP 2 */}
            {currentStep === 2 && (
              <motion.div
                key="step2"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  Your body metrics 📏
                </h2>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <input
                      type="number"
                      placeholder="Height (cm)"
                      value={formData.height}
                      onChange={(e) => updateFormData('height', e.target.value)}
                      className="input-dark"
                    />
                    <input
                      type="number"
                      placeholder="Weight (kg)"
                      value={formData.weight}
                      onChange={(e) => updateFormData('weight', e.target.value)}
                      className="input-dark"
                    />
                  </div>

                  {/* Live BMI Card */}
                  {formData.height && formData.weight && (
                    <div className="glass p-6 text-center">
                      <div
                        className="font-display text-4xl"
                        style={{ color: getBMIStatus(calculateBMI()).color }}
                      >
                        {calculateBMI()}
                      </div>
                      <div className="text-[var(--text-primary)] mt-2">
                        {getBMIStatus(calculateBMI()).label}
                      </div>
                    </div>
                  )}

                  {/* Health flags (optional) — Turn 13 safety gate. A ticked
                      box means the coach sets maintenance calories and asks
                      the user to talk to a clinician before any deficit. */}
                  <div className="glass p-4 space-y-2">
                    <div className="text-[var(--text-muted)] text-xs font-semibold tracking-wide">HEALTH — OPTIONAL, ONLY IF IT APPLIES TO YOU</div>
                    {formData.gender === 'Female' && (
                      <label className="flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
                        <input type="checkbox" checked={formData.isPregnant} onChange={(e) => updateFormData('isPregnant', e.target.checked)} />
                        I am pregnant
                      </label>
                    )}
                    <label className="flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
                      <input type="checkbox" checked={formData.hasDiabetes} onChange={(e) => updateFormData('hasDiabetes', e.target.checked)} />
                      I have diabetes
                    </label>
                    <label className="flex items-center gap-2 text-sm text-[var(--text-primary)] cursor-pointer">
                      <input type="checkbox" checked={formData.hasEatingDisorder} onChange={(e) => updateFormData('hasEatingDisorder', e.target.checked)} />
                      I have a history of an eating disorder
                    </label>
                    <div className="text-[var(--text-muted)] text-xs">These only change how the coach sets your targets — they are never shared or used for anything else.</div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* STEP 3 */}
            {currentStep === 3 && (
              <motion.div
                key="step3"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  What's your mission? 🎯
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { id: 'lose', emoji: '🔥', title: 'Lose Weight', desc: 'Burn fat, feel lighter' },
                    { id: 'muscle', emoji: '💪', title: 'Build Muscle', desc: 'Get stronger, build mass' },
                    { id: 'healthy', emoji: '🧘', title: 'Stay Healthy', desc: 'Maintain & feel great' },
                    { id: 'fit', emoji: '🏃', title: 'Get Fit', desc: 'Boost stamina & energy' }
                  ].map((goal) => (
                    <button
                      key={goal.id}
                      onClick={() => updateFormData('goal', goal.id)}
                      className={`glass p-4 text-left transition-all ${formData.goal === goal.id
                        ? 'border-2 border-[var(--pop-violet)] shadow-[0_0_20px_rgba(123,97,255,0.35)]'
                        : 'border border-white/10'
                        }`}
                    >
                      <div className={`text-2xl mb-2 ${formData.goal === goal.id ? 'scale-120' : ''
                        }`}>
                        {goal.emoji}
                      </div>
                      <div className="font-display text-[var(--text-primary)]">{goal.title}</div>
                      <div className="text-[var(--text-muted)] text-sm">{goal.desc}</div>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* STEP 4 */}
            {currentStep === 4 && (
              <motion.div
                key="step4"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  How do you eat? 🌿
                </h2>
                <div className="flex flex-wrap gap-3">
                  {[
                    { id: 'vegetarian', emoji: '🌱', label: 'Vegetarian' },
                    { id: 'vegan', emoji: '🌿', label: 'Vegan' },
                    { id: 'nonveg', emoji: '🍗', label: 'Non-Veg' },
                    { id: 'keto', emoji: '🥩', label: 'Keto' },
                    { id: 'any', emoji: '🍽️', label: 'Any' }
                  ].map((diet) => (
                    <button
                      key={diet.id}
                      onClick={() => updateFormData('diet', diet.id)}
                      className={`px-4 py-2 rounded-full transition-all ${formData.diet === diet.id
                        ? 'bg-gradient-to-r from-[var(--pop-violet)] to-[var(--pop-coral)] text-white'
                        : 'glass text-[var(--text-primary)]'
                        }`}
                    >
                      <span className="mr-2">{diet.emoji}</span>
                      {diet.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {/* STEP 5 */}
            {currentStep === 5 && (
              <motion.div
                key="step5"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  How active are you? ⚡
                </h2>
                <div className="space-y-4">
                  {[
                    { id: 'beginner', emoji: '🐣', label: 'Beginner' },
                    { id: 'intermediate', emoji: '⚡', label: 'Intermediate' },
                    { id: 'advanced', emoji: '🔥', label: 'Advanced' }
                  ].map((level) => (
                    <button
                      key={level.id}
                      onClick={() => updateFormData('activity', level.id)}
                      className={`w-full glass p-4 text-left transition-all flex items-center gap-4 ${formData.activity === level.id
                        ? 'border-2 border-[var(--pop-violet)] shadow-[0_0_20px_rgba(123,97,255,0.35)]'
                        : 'border border-white/10'
                        }`}
                    >
                      <span className="text-2xl">{level.emoji}</span>
                      <span className="font-display text-[var(--text-primary)]">{level.label}</span>
                    </button>
                  ))}
                </div>

                {/* Target preview — floor + safety gate shown before saving */}
                {previewTargets && (
                  <div className="glass p-4 mt-4" style={{ borderColor: previewTargets.safetyGate.active ? 'rgba(255,176,32,0.5)' : undefined }}>
                    <div className="text-[var(--text-primary)] font-semibold text-sm mb-1">
                      Your targets: {previewTargets.calorieGoal.toLocaleString('en-GB')} kcal/day · {previewTargets.proteinGoal}g protein · {previewTargets.carbGoal}g carbs · {previewTargets.fatGoal}g fat
                    </div>
                    <div className="text-[var(--text-muted)] text-xs">
                      TDEE ~{previewTargets.tdee.toLocaleString('en-GB')} kcal/day (Mifflin-St Jeor)
                      {previewTargets.diet === 'keto' ? ' · Keto split: carbs capped at 40 g/day, fat fills the rest.' : ''}
                    </div>
                    {previewTargets.warnings.map((w, i) => (
                      <div key={i} className="text-xs mt-2" style={{ color: 'var(--pop-amber)' }}>⚠️ {w}</div>
                    ))}
                    {previewTargets.safetyGate.active && previewTargets.safetyGate.reasons.map((r) => (
                      <div key={r.code} className="text-xs mt-1" style={{ color: 'var(--pop-amber)' }}>⚕️ {r.text}</div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {/* STEP 6 — Turn 14: target weight + pace, then the plan summary
                as a confirmation step. Nothing here is silent: the target is
                typed by the user (the old ×0.9 number is only a suggestion),
                the pace drives the calorie deficit, and the summary shows the
                real computed targets before anything is saved. */}
            {currentStep === 6 && (
              <motion.div
                key="step6"
                initial={{ x: 50, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -50, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <h2 className="font-display text-2xl text-[var(--text-primary)] mb-8">
                  Where are you headed? 🎯
                </h2>
                <div className="space-y-4">
                  <div>
                    <label className="text-[var(--text-muted)] text-xs font-semibold tracking-wide">TARGET WEIGHT (KG)</label>
                    <input
                      type="number"
                      placeholder="e.g. 65"
                      value={formData.targetWeight}
                      onChange={(e) => updateFormData('targetWeight', e.target.value)}
                      className="input-dark mt-1"
                    />
                    {suggestedTarget && !formData.targetWeight && (
                      <button
                        type="button"
                        onClick={() => updateFormData('targetWeight', String(suggestedTarget))}
                        className="text-xs mt-2 text-[var(--text-muted)] underline underline-offset-2"
                      >
                        Suggested for your goal: {suggestedTarget} kg — tap to use it
                      </button>
                    )}
                  </div>

                  {paceOptions.length > 0 ? (
                    <div>
                      <label className="text-[var(--text-muted)] text-xs font-semibold tracking-wide">HOW FAST (KG PER WEEK)</label>
                      <div className="flex flex-wrap gap-3 mt-2">
                        {paceOptions.map((p) => (
                          <button
                            key={p}
                            onClick={() => updateFormData('pace', String(p))}
                            className={`px-4 py-2 rounded-full transition-all ${formData.pace === String(p)
                              ? 'bg-gradient-to-r from-[var(--pop-violet)] to-[var(--pop-coral)] text-white'
                              : 'glass text-[var(--text-primary)]'
                              }`}
                          >
                            {p} kg/week
                          </button>
                        ))}
                      </div>
                      <div className="text-[var(--text-muted)] text-xs mt-2">
                        1 kg of body fat ≈ 7,700 kcal, so 0.5 kg/week means about 550 kcal/day under your maintenance. Faster than 1 kg/week is never prescribed.
                      </div>
                    </div>
                  ) : (
                    <div className="text-[var(--text-muted)] text-sm">
                      Your goal is to hold steady — no pace needed. Your target is your maintenance plan.
                    </div>
                  )}
                </div>

                {/* Plan summary — the confirmation step. Computed from the
                    target + pace above with the shared Turn 13 math. */}
                {planTargets && (
                  <div className="glass p-4 mt-4" style={{ borderColor: planTargets.safetyGate.active ? 'rgba(255,176,32,0.5)' : undefined }}>
                    <div className="text-[var(--text-muted)] text-xs font-semibold tracking-wide mb-1">YOUR PLAN</div>
                    <div className="text-[var(--text-primary)] font-semibold">
                      {planTargets.calorieGoal.toLocaleString('en-GB')} kcal/day · {planTargets.proteinGoal}g protein · target {planTargets.targetWeight} kg
                      {planTargets.weeksToTarget
                        ? ` · ~${planTargets.weeksToTarget} weeks at ${planTargets.paceKgPerWeek} kg/week`
                        : ' · maintain'}
                    </div>
                    <div className="text-[var(--text-muted)] text-xs mt-1">
                      TDEE ~{planTargets.tdee.toLocaleString('en-GB')} kcal/day (Mifflin-St Jeor) · {planTargets.carbGoal}g carbs · {planTargets.fatGoal}g fat
                    </div>
                    {planTargets.warnings.map((w, i) => (
                      <div key={i} className="text-xs mt-2" style={{ color: 'var(--pop-amber)' }}>⚠️ {w}</div>
                    ))}
                    {planTargets.safetyGate.active && planTargets.safetyGate.reasons.map((r) => (
                      <div key={r.code} className="text-xs mt-1" style={{ color: 'var(--pop-amber)' }}>⚕️ {r.text}</div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navigation */}
          <div className="flex justify-between mt-8">
            {currentStep > 1 && (
              <NeonButton variant="ghost" onClick={prevStep}>
                ← Back
              </NeonButton>
            )}
            <div className="flex-1" />
            {(stepError || saveError) && <span className="text-red-400 text-sm self-center mr-3">{stepError || saveError}</span>}
            <NeonButton onClick={nextStep} loading={finishing}>
              {finishing ? 'Saving...' : currentStep === 6 ? "Let's Go! →" : "Continue →"}
            </NeonButton>
          </div>
        </GlassCard>
      </motion.div>
    </div>
  )
}
