'use client'
import { useState, useEffect, useMemo, useRef } from 'react'
import api, { workouts as workoutsApi, auth } from '../../lib/api'
import { motion, AnimatePresence } from 'framer-motion'
import confetti from 'canvas-confetti'
import useIsMobile from '../../lib/useIsMobile'
import { getExerciseInfo } from '../../lib/exercise-db'
import { workoutCalories, nextWeightKg } from '../../lib/workout-energy'
import { mifflinBmr } from '../../lib/nutrition'
import MuscleBodyMap from '../../components/workout/MuscleBodyMap'
import EditorialMuscleExplorer from '../../components/workout/EditorialMuscleExplorer'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'
// PageWrapper removed to fix double-wrap bug

// ─── Gym utility helpers ──────────────────────────────────────────────────────
const PLATES = [
  { kg: 25,   color: '#EF4444' },
  { kg: 20,   color: '#3B82F6' },
  { kg: 15,   color: '#EAB308' },
  { kg: 10,   color: '#22C55E' },
  { kg: 5,    color: '#E5E7EB' },
  { kg: 2.5,  color: '#EF4444' },
  { kg: 1.25, color: '#9CA3AF' },
]

/** Greedy plate loading: returns array of {kg,color} per side + remainder */
function calcPlates(targetKg, barKg) {
  let perSide = (targetKg - barKg) / 2
  if (perSide <= 0) return { plates: [], remainder: perSide }
  const plates = []
  for (const p of PLATES) {
    while (perSide >= p.kg - 1e-9) {
      plates.push(p)
      perSide = Math.round((perSide - p.kg) * 100) / 100
    }
  }
  return { plates, remainder: Math.round(perSide * 100) / 100 }
}

/** Epley estimated 1RM: weight × (1 + reps/30) */
function epley1RM(weightKg, reps) {
  const w = Number(weightKg)
  const r = Number(reps)
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(r) || r <= 0) return null
  return Math.round(w * (1 + r / 30) * 2) / 2
}

/** Parse a rep scheme like '6-8', '10/leg', '30 sec', 'flows' → representative rep number */
function parseReps(repStr) {
  if (!repStr) return null
  const s = String(repStr)
  const range = s.match(/(\d+)\s*-\s*(\d+)/)
  if (range) return Math.round((Number(range[1]) + Number(range[2])) / 2)
  const single = s.match(/(\d+)/)
  if (single) return Number(single[1])
  return null
}

const PR_STORAGE_KEY = 'nutriai_prs_v1'
const SESSION_LOG_KEY = 'nutriai_session_log_v1'

// Turn 13 — workout energy is MET-based now (lib/workout-energy.js):
// kcal = MET × bodyweight × hours. The old per-exercise calories
// (Face Pulls 18 kcal, Deadlift 72 kcal…) were invented, and the template
// headers did not even sum to their own exercises (Powerlifting: header
// 450 vs exercises summing 534; only Pull Day agreed). There are no
// per-exercise calorie numbers left in this file — a session's energy is
// one MET number for the whole workout, from the user's real bodyweight
// (70 kg assumed and labelled when the profile has no weight) and the
// time actually trained.

function loadPRs() {
  try { return JSON.parse(localStorage.getItem(PR_STORAGE_KEY) || '{}') } catch { return {} }
}
function savePR(exName, weight, reps, oneRM) {
  const prs = loadPRs()
  prs[exName] = { weight, reps, oneRM, date: new Date().toISOString() }
  try { localStorage.setItem(PR_STORAGE_KEY, JSON.stringify(prs)) } catch {}
  return prs
}
function appendSessionLog(entry) {
  try {
    const log = JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]')
    log.push(entry)
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(log.slice(-200)))
  } catch {}
}

const WORKOUTS = [
  {
    id:1, name:'Upper Body Strength', emoji:'💪', duration:45,
    difficulty:'Intermediate', category:'Strength', equipment:'Gym',
    color:'#FF6B5E', glow:'rgba(255,107,94,0.3)',
    muscles:['Chest','Shoulders','Triceps','Back'],
    description:'Build powerful upper body with compound movements',
    exercises:[
      { name:'Barbell Bench Press',    sets:4, reps:'6-8',   rest:90,  muscle:'Chest',      emoji:'🏋️', tip:'Keep shoulder blades retracted' },
      { name:'Incline Dumbbell Press', sets:3, reps:'10-12', rest:75,  muscle:'Upper Chest', emoji:'💪', tip:'Control the negative' },
      { name:'Cable Chest Fly',        sets:3, reps:'12-15', rest:60,  muscle:'Chest',       emoji:'🦅', tip:'Squeeze at peak contraction' },
      { name:'Overhead Press',         sets:4, reps:'8-10',  rest:90,  muscle:'Shoulders',   emoji:'💪', tip:'Brace your core throughout' },
      { name:'Lateral Raises',         sets:4, reps:'15-20', rest:45,  muscle:'Side Delts',  emoji:'🦅', tip:'Lead with elbows not hands' },
      { name:'Front Raises',           sets:3, reps:'12-15', rest:45,  muscle:'Front Delts', emoji:'🎯', tip:'Avoid swinging' },
      { name:'Tricep Pushdown',        sets:4, reps:'12-15', rest:60,  muscle:'Triceps',     emoji:'💥', tip:'Keep elbows pinned to sides' },
      { name:'Skull Crushers',         sets:3, reps:'10-12', rest:75,  muscle:'Triceps',     emoji:'💀', tip:'Lower bar to forehead slowly' },
      { name:'Pull Ups',               sets:3, reps:'8-10',  rest:90,  muscle:'Back',        emoji:'🔝', tip:'Full range of motion' },
      { name:'Face Pulls',             sets:3, reps:'15-20', rest:45,  muscle:'Rear Delts',  emoji:'🎯', tip:'External rotate at end' },
    ]
  },
  {
    id:2, name:'Lower Body Power', emoji:'🦵', duration:55,
    difficulty:'Advanced', category:'Strength', equipment:'Gym',
    color:'#7B61FF', glow:'rgba(123,97,255,0.3)',
    muscles:['Quads','Hamstrings','Glutes','Calves'],
    description:'Explosive lower body power and muscle building',
    exercises:[
      { name:'Barbell Back Squat',    sets:5, reps:'5',      rest:180, muscle:'Quads',       emoji:'🏋️', tip:'Break parallel for full activation' },
      { name:'Romanian Deadlift',     sets:4, reps:'8-10',   rest:120, muscle:'Hamstrings',  emoji:'💪', tip:'Hinge at hips, soft knee bend' },
      { name:'Leg Press',             sets:4, reps:'12-15',  rest:90,  muscle:'Quads',       emoji:'🦵', tip:'Feet shoulder width apart' },
      { name:'Bulgarian Split Squat', sets:3, reps:'10/leg', rest:75,  muscle:'Glutes',      emoji:'🎯', tip:'Front shin stays vertical' },
      { name:'Leg Curl',              sets:4, reps:'12-15',  rest:60,  muscle:'Hamstrings',  emoji:'🔄', tip:'Full squeeze at top' },
      { name:'Leg Extension',         sets:3, reps:'15',     rest:60,  muscle:'Quads',       emoji:'⚡', tip:'Hold 1 second at extension' },
      { name:'Hip Thrust',            sets:4, reps:'12',     rest:75,  muscle:'Glutes',      emoji:'🍑', tip:'Drive through heels' },
      { name:'Walking Lunges',        sets:3, reps:'20/leg', rest:60,  muscle:'Full Legs',   emoji:'🚶', tip:'Keep torso upright' },
      { name:'Standing Calf Raise',   sets:5, reps:'20',     rest:45,  muscle:'Calves',      emoji:'🦶', tip:'Full stretch at bottom' },
      { name:'Seated Calf Raise',     sets:4, reps:'20',     rest:45,  muscle:'Soleus',      emoji:'🦶', tip:'Slow controlled reps' },
    ]
  },
  {
    id:3, name:'HIIT Cardio Blast', emoji:'🔥', duration:30,
    difficulty:'Advanced', category:'Cardio', equipment:'None',
    color:'#FFB020', glow:'rgba(255,176,32,0.3)',
    muscles:['Full Body','Core','Cardiovascular'],
    description:'Maximum calorie burn in minimum time',
    exercises:[
      { name:'Burpees',              sets:4, reps:'15',     rest:20,  muscle:'Full Body', emoji:'💥', tip:'Explode up on jump' },
      { name:'Jump Squats',          sets:4, reps:'20',     rest:20,  muscle:'Legs',      emoji:'🦘', tip:'Land softly, absorb impact' },
      { name:'Mountain Climbers',    sets:4, reps:'30 sec', rest:15,  muscle:'Core',      emoji:'🏔️', tip:'Keep hips level' },
      { name:'High Knees',           sets:4, reps:'30 sec', rest:15,  muscle:'Cardio',    emoji:'🏃', tip:'Pump arms vigorously' },
      { name:'Plank to Push Up',     sets:3, reps:'12',     rest:20,  muscle:'Core/Chest',emoji:'💪', tip:'Maintain plank position' },
      { name:'Box Jumps',            sets:4, reps:'10',     rest:30,  muscle:'Explosive', emoji:'📦', tip:'Full hip extension at top' },
      { name:'Battle Rope Slams',    sets:4, reps:'20 sec', rest:20,  muscle:'Full Body', emoji:'🌊', tip:'Use whole body not just arms' },
      { name:'Sprint Intervals',     sets:8, reps:'20 sec', rest:10,  muscle:'Cardio',    emoji:'⚡', tip:'Maximum effort every rep' },
      { name:'Lateral Bounds',       sets:3, reps:'10/side',rest:20,  muscle:'Legs/Core', emoji:'↔️', tip:'Stick the landing' },
      { name:'Tuck Jumps',           sets:3, reps:'12',     rest:30,  muscle:'Full Body', emoji:'🦘', tip:'Pull knees to chest' },
    ]
  },
  {
    id:4, name:'Core Destroyer', emoji:'🎯', duration:35,
    difficulty:'Advanced', category:'Core', equipment:'Minimal',
    // Turn 20 — was 'Intermediate' with Dragon Flags and L-Sit Holds and
    // no screening. Advanced moves are named below and the detail modal
    // screens before starting.
    advancedMoves:['Dragon Flag', 'L-Sit Hold'],
    color:'#9DCE2C', glow:'rgba(157,206,44,0.3)',
    muscles:['Rectus Abdominis','Obliques','Transverse Abs','Lower Back'],
    description:'Build a rock-solid core from every angle',
    exercises:[
      { name:'Weighted Crunches',    sets:4, reps:'20',     rest:30,  muscle:'Upper Abs',   emoji:'💪', tip:'Hold weight at chest' },
      { name:'Hanging Leg Raises',   sets:4, reps:'12-15',  rest:45,  muscle:'Lower Abs',   emoji:'🎯', tip:'Posterior pelvic tilt at top' },
      { name:'Cable Woodchop',       sets:3, reps:'15/side',rest:45,  muscle:'Obliques',    emoji:'🪓', tip:'Rotate from hips not shoulders' },
      { name:'Ab Wheel Rollout',     sets:4, reps:'10-12',  rest:60,  muscle:'Full Core',   emoji:'⚙️', tip:'Keep hips from sagging' },
      { name:'Dragon Flag',          sets:3, reps:'6-8',    rest:60,  muscle:'Full Core',   emoji:'🐉', tip:'Control the descent' },
      { name:'Pallof Press',         sets:3, reps:'12/side',rest:45,  muscle:'Anti-Rotation',emoji:'🎯',tip:'Resist rotation throughout' },
      { name:'V-Ups',                sets:4, reps:'15',     rest:30,  muscle:'Full Abs',    emoji:'✌️', tip:'Touch toes at top' },
      { name:'Side Plank',           sets:3, reps:'45 sec', rest:30,  muscle:'Obliques',    emoji:'📐', tip:'Stack feet or stagger' },
      { name:'Dead Bug',             sets:3, reps:'10/side',rest:30,  muscle:'Deep Core',   emoji:'🐛', tip:'Lower back pressed to floor' },
      { name:'L-Sit Hold',           sets:4, reps:'20 sec', rest:40,  muscle:'Core/Hip Flex',emoji:'💪',tip:'Depress and protract scapula' },
    ]
  },
  {
    id:5, name:'Pull Day', emoji:'🏋️', duration:50,
    difficulty:'Intermediate', category:'Strength', equipment:'Gym',
    color:'#FFD700', glow:'rgba(255,215,0,0.3)',
    muscles:['Back','Biceps','Rear Delts','Traps'],
    description:'Complete back and bicep development',
    exercises:[
      { name:'Deadlift',             sets:4, reps:'5',      rest:180, muscle:'Full Back',   emoji:'🏋️', tip:'Bar stays close to body' },
      { name:'Bent Over Barbell Row',sets:4, reps:'8-10',   rest:90,  muscle:'Mid Back',    emoji:'🚣', tip:'Pull to lower chest' },
      { name:'Wide Grip Pull Up',    sets:4, reps:'8-10',   rest:90,  muscle:'Lats',        emoji:'🔝', tip:'Depress shoulders before pull' },
      { name:'Seated Cable Row',     sets:3, reps:'12',     rest:75,  muscle:'Mid Back',    emoji:'💪', tip:'Keep chest tall throughout' },
      { name:'Lat Pulldown',         sets:4, reps:'12-15',  rest:60,  muscle:'Lats',        emoji:'💪', tip:'Lean back slightly at top' },
      { name:'Single Arm Row',       sets:3, reps:'12/arm', rest:60,  muscle:'Lats/Rhomboids',emoji:'💪',tip:'Full stretch at bottom' },
      { name:'Barbell Curl',         sets:4, reps:'10-12',  rest:60,  muscle:'Biceps',      emoji:'💪', tip:'Full supination at top' },
      { name:'Hammer Curl',          sets:3, reps:'12-15',  rest:45,  muscle:'Brachialis',  emoji:'🔨', tip:'Neutral grip throughout' },
      { name:'Reverse Curl',         sets:3, reps:'15',     rest:45,  muscle:'Brachioradialis',emoji:'🔄',tip:'Slow eccentric' },
      { name:'Face Pulls',           sets:4, reps:'20',     rest:45,  muscle:'Rear Delts',  emoji:'🎯', tip:'Pull to eye level' },
    ]
  },
  {
    id:6, name:'Push Day', emoji:'💪', duration:48,
    difficulty:'Intermediate', category:'Strength', equipment:'Gym',
    color:'#22D3EE', glow:'rgba(34,211,238,0.3)',
    muscles:['Chest','Shoulders','Triceps'],
    description:'Maximum push strength and hypertrophy',
    exercises:[
      { name:'Flat Barbell Press',   sets:4, reps:'6-8',   rest:120, muscle:'Chest',       emoji:'🏋️', tip:'Touch chest on each rep' },
      { name:'Dumbbell Shoulder Press',sets:4,reps:'10',   rest:90,  muscle:'Shoulders',   emoji:'💪', tip:'Control the negative' },
      { name:'Incline DB Press',     sets:3, reps:'12',    rest:75,  muscle:'Upper Chest',  emoji:'💪', tip:'30-45 degree incline' },
      { name:'Cable Lateral Raise',  sets:4, reps:'15',    rest:45,  muscle:'Side Delts',   emoji:'🦅', tip:'Consistent tension throughout' },
      { name:'Chest Dips',           sets:3, reps:'12-15', rest:75,  muscle:'Lower Chest',  emoji:'💪', tip:'Lean forward to hit chest' },
      { name:'Arnold Press',         sets:3, reps:'12',    rest:60,  muscle:'Full Delt',    emoji:'💪', tip:'Full rotation on way up' },
      { name:'Pec Deck Fly',         sets:3, reps:'15',    rest:60,  muscle:'Chest',        emoji:'🦋', tip:'Maintain slight arm bend' },
      { name:'Tricep Pushdown',      sets:4, reps:'15',    rest:45,  muscle:'Triceps',      emoji:'💪', tip:'Lock elbows at sides' },
      { name:'Overhead Tricep Ext',  sets:3, reps:'12',    rest:60,  muscle:'Long Head',    emoji:'💪', tip:'Full stretch overhead' },
      { name:'Diamond Push Ups',     sets:3, reps:'15',    rest:45,  muscle:'Triceps',      emoji:'💎', tip:'Keep elbows close to body' },
    ]
  },
  {
    id:7, name:'Full Body Functional', emoji:'⚡', duration:45,
    difficulty:'Beginner', category:'Functional', equipment:'Minimal',
    color:'#15B2CF', glow:'rgba(21, 178, 207,0.3)',
    muscles:['Full Body','Core','Stability'],
    description:'Movement patterns for real world strength',
    exercises:[
      { name:'Goblet Squat',          sets:4, reps:'15',    rest:60,  muscle:'Quads/Core',  emoji:'🏋️', tip:'Keep chest tall' },
      { name:'Push Up Variations',    sets:4, reps:'15',    rest:45,  muscle:'Chest/Core',  emoji:'💪', tip:'3 types: wide/narrow/archer' },
      { name:'Kettlebell Swing',      sets:4, reps:'20',    rest:45,  muscle:'Posterior',   emoji:'🔔', tip:'Hip hinge not squat' },
      { name:'TRX Row',               sets:3, reps:'15',    rest:45,  muscle:'Back',        emoji:'🎯', tip:'Body at 45 degrees' },
      { name:'Lunge to Press',        sets:3, reps:'10/leg',rest:60,  muscle:'Full Body',   emoji:'🦵', tip:'Stable base before press' },
      { name:'Bear Crawl',            sets:3, reps:'20m',   rest:45,  muscle:'Full Body',   emoji:'🐻', tip:'Opposite arm/leg move' },
      { name:'Single Leg Deadlift',   sets:3, reps:'10/leg',rest:60,  muscle:'Hamstrings',  emoji:'🦩', tip:'Hip hinge with balance' },
      { name:'Renegade Row',          sets:3, reps:'10/arm',rest:60,  muscle:'Back/Core',   emoji:'🚣', tip:'Minimize hip rotation' },
      { name:'Turkish Get Up',        sets:3, reps:'5/side',rest:90,  muscle:'Full Body',   emoji:'🌅', tip:'Slow controlled movement' },
      { name:'Plank Variations',      sets:4, reps:'45 sec',rest:30,  muscle:'Core',        emoji:'🧱', tip:'4 variations: front/side/RKC/stir' },
    ]
  },
  {
    id:8, name:'Yoga Flow', emoji:'🧘', duration:50,
    difficulty:'Intermediate', category:'Flexibility', equipment:'Mat',
    // Turn 20 — was 'Beginner' with Crow Pose and Headstand (inversions)
    // and no screening. The flow is intermediate; the inversions are
    // named below and the detail modal screens before starting.
    advancedMoves:['Crow Pose', 'Headstand'],
    color:'#F472B6', glow:'rgba(244,114,182,0.3)',
    muscles:['Full Body','Spine','Hips','Shoulders'],
    description:'Improve flexibility, balance and mindfulness',
    exercises:[
      { name:'Sun Salutation A',      sets:5, reps:'flows',  rest:30,  muscle:'Full Body',  emoji:'☀️', tip:'Sync breath with movement' },
      { name:'Sun Salutation B',      sets:3, reps:'flows',  rest:30,  muscle:'Full Body',  emoji:'🌅', tip:'Hold warrior 1 for 5 breaths' },
      { name:'Warrior I',             sets:2, reps:'60 sec', rest:15,  muscle:'Hips/Legs',  emoji:'⚔️', tip:'Square hips to front' },
      { name:'Warrior II',            sets:2, reps:'60 sec', rest:15,  muscle:'Hips/Legs',  emoji:'🛡️', tip:'Arms parallel to ground' },
      { name:'Warrior III',           sets:2, reps:'45 sec', rest:20,  muscle:'Balance',    emoji:'✈️', tip:'Flex standing foot' },
      { name:'Triangle Pose',         sets:2, reps:'60 sec', rest:15,  muscle:'Side Body',  emoji:'📐', tip:'Lengthen both sides equally' },
      { name:'Pigeon Pose',           sets:2, reps:'90 sec', rest:15,  muscle:'Hip Flexors',emoji:'🕊️', tip:'Square hips to mat' },
      { name:'Camel Pose',            sets:3, reps:'30 sec', rest:20,  muscle:'Spine/Chest',emoji:'🐪', tip:'Push hips forward first' },
      { name:'Crow Pose',             sets:5, reps:'15 sec', rest:30,  muscle:'Core/Arms',  emoji:'🦅', tip:'Gaze forward not down' },
      { name:'Headstand',             sets:3, reps:'30 sec', rest:60,  muscle:'Core/Balance',emoji:'🔃',tip:'Build up against wall' },
    ]
  },
  {
    id:9, name:'Powerlifting', emoji:'🏋️', duration:70,
    difficulty:'Advanced', category:'Strength', equipment:'Gym',
    color:'#5B5BD6', glow:'rgba(91,91,214,0.3)',
    muscles:['Full Body','CNS','Max Strength'],
    description:'Build maximum strength with the big three',
    exercises:[
      { name:'Competition Squat',    sets:5, reps:'3',      rest:300, muscle:'Full Body',   emoji:'🏆', tip:'Compete grip width, high bar' },
      { name:'Paused Squat',         sets:3, reps:'3',      rest:240, muscle:'Quads',       emoji:'⏸️', tip:'2 second pause at bottom' },
      { name:'Squat Walkout',        sets:3, reps:'5 sec',  rest:180, muscle:'Neural',      emoji:'🧠', tip:'Walk out heavier than max' },
      { name:'Competition Bench',    sets:5, reps:'3',      rest:300, muscle:'Chest',       emoji:'🏋️', tip:'Pause on chest, leg drive' },
      { name:'Board Press',          sets:3, reps:'3',      rest:240, muscle:'Triceps',     emoji:'🪵', tip:'Builds lockout strength' },
      { name:'Spoto Press',          sets:3, reps:'4',      rest:180, muscle:'Chest',       emoji:'⏸️', tip:'1 inch off chest pause' },
      { name:'Competition Deadlift', sets:5, reps:'3',      rest:300, muscle:'Full Body',   emoji:'⚡', tip:'Conventional or sumo stance' },
      { name:'Deficit Deadlift',     sets:3, reps:'4',      rest:240, muscle:'Hamstrings',  emoji:'📉', tip:'Stand on 2 inch platform' },
      { name:'Romanian Deadlift',    sets:3, reps:'6',      rest:180, muscle:'Hamstrings',  emoji:'💪', tip:'Feel stretch in hamstrings' },
      { name:'Hip Flexor Stretch',   sets:3, reps:'60 sec', rest:20,  muscle:'Recovery',    emoji:'🧘', tip:'Essential for powerlifters' },
    ]
  },
  {
    id:10, name:'Calisthenics Skills', emoji:'🤸', duration:60,
    difficulty:'Advanced', category:'Calisthenics', equipment:'Bar',
    // Turn 20 — already Advanced; the skill moves are named so the detail
    // modal screens before starting, like Yoga Flow / Core Destroyer.
    advancedMoves:['Muscle Up', 'Front Lever', 'Handstand Push Up', 'Human Flag'],
    color:'#A78BFA', glow:'rgba(167,139,250,0.3)',
    muscles:['Full Body','Core','Relative Strength'],
    description:'Master bodyweight skills and progressions',
    exercises:[
      { name:'Muscle Up',            sets:5, reps:'3-5',    rest:180, muscle:'Full Body',   emoji:'🤸', tip:'False grip for rings version' },
      { name:'Front Lever',          sets:5, reps:'5-10 sec',rest:120,muscle:'Back/Core',   emoji:'↔️', tip:'Start with tuck progression' },
      { name:'Back Lever',           sets:5, reps:'5-10 sec',rest:120,muscle:'Shoulders',   emoji:'↔️', tip:'German hang first' },
      { name:'Planche Leans',        sets:5, reps:'10 sec', rest:90,  muscle:'Shoulders',   emoji:'✈️', tip:'Protract and lean forward' },
      { name:'Handstand Push Up',    sets:4, reps:'5-8',    rest:120, muscle:'Shoulders',   emoji:'🙃', tip:'Kick up to wall first' },
      { name:'Pistol Squat',         sets:4, reps:'5/leg',  rest:75,  muscle:'Quads',       emoji:'🦵', tip:'Heel elevated progression' },
      { name:'One Arm Push Up',      sets:3, reps:'5/arm',  rest:90,  muscle:'Chest',       emoji:'☝️', tip:'Wide foot stance to start' },
      { name:'Human Flag',           sets:5, reps:'5 sec',  rest:120, muscle:'Core/Lats',   emoji:'🚩', tip:'Push bottom arm, pull top' },
      { name:'Dragon Flag',          sets:4, reps:'5-8',    rest:90,  muscle:'Full Core',   emoji:'🐉', tip:'Control every inch down' },
      { name:'L-Sit to V-Sit',       sets:4, reps:'5-8',    rest:75,  muscle:'Core/Hip Flex',emoji:'✌️',tip:'Hollow body position key' },
    ]
  },
  {
    id:11, name:'Athletic Speed & Agility', emoji:'⚡', duration:40,
    difficulty:'Intermediate', category:'Athletic', equipment:'Open Space',
    color:'#FBBF24', glow:'rgba(251,191,36,0.3)',
    muscles:['Fast Twitch','Explosive Power','Coordination'],
    description:'Train like a professional athlete',
    exercises:[
      { name:'Sprint Drills',         sets:6, reps:'40m',    rest:60,  muscle:'Full Body',  emoji:'🏃', tip:'Drive knees high' },
      { name:'Plyometric Box Jump',   sets:5, reps:'8',      rest:60,  muscle:'Explosive',  emoji:'📦', tip:'Absorb landing quietly' },
      { name:'Lateral Shuffle',       sets:4, reps:'10m x3', rest:45,  muscle:'Agility',    emoji:'↔️', tip:'Stay low throughout' },
      { name:'Cone Drills',           sets:4, reps:'30 sec', rest:45,  muscle:'Agility',    emoji:'🔶', tip:'Sharp cuts on toes' },
      { name:'Depth Jumps',           sets:4, reps:'6',      rest:90,  muscle:'Reactive',   emoji:'🦘', tip:'Minimum ground contact' },
      { name:'Bounding',              sets:4, reps:'30m',    rest:60,  muscle:'Explosive',  emoji:'🦘', tip:'Maximum distance per bound' },
      { name:'T-Drill',               sets:5, reps:'full',   rest:60,  muscle:'Agility',    emoji:'🎯', tip:'Touch each cone properly' },
      { name:'Reaction Drills',       sets:4, reps:'30 sec', rest:30,  muscle:'Neural',     emoji:'⚡', tip:'Respond to visual cues' },
      { name:'Broad Jump',            sets:4, reps:'8',      rest:60,  muscle:'Explosive',  emoji:'🦘', tip:'Swing arms for momentum' },
      { name:'Ladder Drills',         sets:5, reps:'full',   rest:45,  muscle:'Coordination',emoji:'🪜',tip:'High cadence not high steps' },
    ]
  },
  {
    id:12, name:'Boxing & MMA Conditioning', emoji:'🥊', duration:45,
    difficulty:'Advanced', category:'Combat', equipment:'Bag/Gloves',
    color:'#15B2CF', glow:'rgba(21, 178, 207,0.3)',
    muscles:['Full Body','Core','Cardiovascular'],
    description:'Fighter-level conditioning and striking power',
    exercises:[
      { name:'Shadow Boxing',         sets:5, reps:'2 min',  rest:30,  muscle:'Full Body',  emoji:'👊', tip:'Visualize opponent movements' },
      { name:'Heavy Bag Combos',      sets:6, reps:'2 min',  rest:45,  muscle:'Full Body',  emoji:'🥊', tip:'1-2-3-2 basic combo' },
      { name:'Speed Bag',             sets:4, reps:'90 sec', rest:30,  muscle:'Shoulders',  emoji:'⚡', tip:'Rhythmic triple hit pattern' },
      { name:'Jump Rope',             sets:5, reps:'3 min',  rest:45,  muscle:'Cardio',     emoji:'🪢', tip:'Double unders for intensity' },
      { name:'Defensive Slips',       sets:4, reps:'30 sec', rest:20,  muscle:'Core/Neck',  emoji:'👀', tip:'Slip and roll combinations' },
      { name:'Teep Kick Drills',      sets:4, reps:'20/leg', rest:30,  muscle:'Hips/Core',  emoji:'🦵', tip:'Extend hip at impact' },
      { name:'Sprawl Drills',         sets:4, reps:'10',     rest:30,  muscle:'Full Body',  emoji:'💪', tip:'Explosive hip sprawl back' },
      { name:'Clinch Work',           sets:3, reps:'2 min',  rest:45,  muscle:'Core/Arms',  emoji:'🤼', tip:'Control head position' },
      { name:'Pad Work',              sets:4, reps:'2 min',  rest:45,  muscle:'Full Body',  emoji:'🎯', tip:'Sharp snappy shots' },
      { name:'Conditioning Circuit',  sets:3, reps:'3 min',  rest:60,  muscle:'Full Body',  emoji:'⚡', tip:'Max effort each round' },
    ]
  },
]

const CATEGORIES = ['All','Strength','Cardio','Core','Flexibility','Functional','Calisthenics','Athletic','Combat']
const DIFFICULTIES = ['All','Beginner','Intermediate','Advanced']
const EQUIPMENT = ['All','None','Minimal','Bar','Gym','Mat','Open Space','Bag/Gloves']

export default function WorkoutPage() {
  const isMobile = useIsMobile()
  const [activeCategory, setActiveCategory] = useState('All')
  const [activeDifficulty, setActiveDifficulty] = useState('All')
  const [activeEquipment, setActiveEquipment] = useState('All')
  const [selected, setSelected] = useState(null)
  // Turn 20 — two-tap start for workouts with advanced moves (Yoga Flow,
  // Core Destroyer, Calisthenics Skills). First tap arms after showing the
  // warning; second starts. Reset whenever a different workout opens.
  const [startArmed, setStartArmed] = useState(false)
  useEffect(() => { setStartArmed(false) }, [selected])
  const [activeWorkout, setActiveWorkout] = useState(null)
  const [completedExercises, setCompletedExercises] = useState([])
  const [finishError, setFinishError] = useState('')
  // In-app two-tap finish confirmation: the old code gated on
  // window.confirm(), which headless / embedded / cloud browsers
  // auto-dismiss (returning false) — so Finish silently did nothing,
  // no save, no error, timer kept running. The armed state below works
  // in every browser and always gives visible feedback.
  const [finishArmed, setFinishArmed] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [finishSuccess, setFinishSuccess] = useState('')
  const finishArmTimer = useRef(null)
  const armFinish = () => {
    setFinishArmed(true)
    if (finishArmTimer.current) clearTimeout(finishArmTimer.current)
    finishArmTimer.current = setTimeout(() => setFinishArmed(false), 5000)
  }
  useEffect(() => () => { if (finishArmTimer.current) clearTimeout(finishArmTimer.current) }, [])
  const [myWorkouts, setMyWorkouts] = useState([])

  // Turn 19 — one streak, from GET /api/stats (meal OR workout day). The
  // page used to compute its own workout-only streak and disagreed with
  // the dashboard; the server number wins when loaded, the local count is
  // only the fallback.
  const [serverStreak, setServerStreak] = useState(null)
  // Turn 19 — History edit/delete state.
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [historyMsg, setHistoryMsg] = useState('')
  const [historyBusy, setHistoryBusy] = useState(false)

  // Turn 19 — auth guard: this page used to render logged out and only
  // fail at Finish with a 401. No token → sign-in, before anything loads.
  useEffect(() => {
    try {
      const t = localStorage.getItem('nutriai_token')
      if (!t || t === 'undefined' || t === 'null') { window.location.href = '/'; return }
    } catch { window.location.href = '/'; return }
    api.get('/api/stats').then(r => { if (typeof r.data?.streak === 'number') setServerStreak(r.data.streak) }).catch(() => {})
  }, [])

  // Real workout history for stats + heatmap
  const loadMyWorkouts = async () => {
    try {
      const res = await workoutsApi.getAll()
      if (Array.isArray(res.data)) setMyWorkouts(res.data)
    } catch (e) { console.error('Failed to load workout history:', e.message) }
  }
  useEffect(() => { loadMyWorkouts() }, [])
  const [timer, setTimer] = useState(0)
  const [timerRunning, setTimerRunning] = useState(false)
  const [restTimer, setRestTimer] = useState(null)
  const [currentIdx, setCurrentIdx] = useState(0)
  const [activeTab, setActiveTab] = useState('workouts')
  const [search, setSearch] = useState('')
  const [hoveredId, setHoveredId] = useState(null)
  const [expandedExercise, setExpandedExercise] = useState(null)
  // ─── Gym utilities state ───
  const [showPlateCalc, setShowPlateCalc] = useState(false)
  const [plateTarget, setPlateTarget] = useState(100)
  const [plateBar, setPlateBar] = useState(20)
  const [prCelebration, setPrCelebration] = useState([])
  const [exSets, setExSets] = useState({}) // idx → [{ weight, reps }] logged sets during the active workout (Turn 19: per-set, not one flat weight/reps per exercise)
  const [detailWeights, setDetailWeights] = useState({}) // idx → weight input inside the detail modal
  const [realPRs, setRealPRs] = useState({})
  // Turn 13 — the user's real bodyweight drives MET calories, and the
  // real profile drives the body-composition card (both used to be
  // invented literals: 72.4 kg, 14.2% fat, BMR 1,842 kcal).
  const [bodyWeightKg, setBodyWeightKg] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  // MET calories for a template workout. Falls back to 70 kg and says so
  // in the UI wherever the number is shown without a real weight.
  const kcalFor = (w) => workoutCalories({ category: w.category, weightKg: bodyWeightKg ?? 70, durationMin: w.duration })
  useEffect(() => {
    // PRs: server first (the shared copy), localStorage only as offline
    // fallback. Server wins on conflict — it is what the other device sees.
    const syncPRs = async () => {
      const local = loadPRs()
      try {
        const res = await workoutsApi.getPRs()
        if (Array.isArray(res.data)) {
          const merged = { ...local }
          for (const pr of res.data) {
            if (pr.exercise) merged[pr.exercise] = { weight: pr.weight, reps: pr.reps, oneRM: pr.oneRM, date: pr.date || pr.updatedAt }
          }
          setRealPRs(merged)
          try { localStorage.setItem(PR_STORAGE_KEY, JSON.stringify(merged)) } catch {}
          return
        }
      } catch { /* offline / pre-migration backend — local copy stands */ }
      setRealPRs(local)
    }
    syncPRs()
    auth.getMe().then(res => {
      const u = res.data || {}
      setUserProfile(u)
      if (Number.isFinite(Number(u.weight)) && Number(u.weight) > 0) setBodyWeightKg(Number(u.weight))
    }).catch(() => {})
  }, [])

  useEffect(() => {
    let interval
    if (timerRunning) interval = setInterval(() => setTimer(t => t+1), 1000)
    return () => clearInterval(interval)
  }, [timerRunning])

  // Turn 19 — rest over: beep + vibrate. A timer that ends silently is
  // missed mid-set. The skip button sets restSkippedRef so a manual skip
  // does not beep; both are best-effort and wrapped so a blocked
  // AudioContext never breaks the page.
  const prevRestRef = useRef(null)
  const restSkippedRef = useRef(false)
  useEffect(() => {
    let interval
    if (restTimer > 0) interval = setInterval(() => setRestTimer(t => t-1), 1000)
    return () => clearInterval(interval)
  }, [restTimer])
  useEffect(() => {
    if (restTimer === 0 && prevRestRef.current > 0 && !restSkippedRef.current) {
      try { navigator.vibrate?.([150, 80, 150]) } catch {}
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext
        if (Ctx) {
          const ctx = new Ctx()
          const beep = (at) => {
            const o = ctx.createOscillator(); const g = ctx.createGain()
            o.type = 'sine'; o.frequency.value = 880
            g.gain.setValueAtTime(0.0001, ctx.currentTime + at)
            g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02)
            g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.35)
            o.connect(g); g.connect(ctx.destination)
            o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.4)
          }
          beep(0); beep(0.4)
          setTimeout(() => { try { ctx.close() } catch {} }, 1200)
        }
      } catch {}
    }
    if (restTimer === 0) restSkippedRef.current = false
    prevRestRef.current = restTimer
  }, [restTimer])

  const fmt = s => `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`

  // ---- real stats from logged workouts ----
  const workoutStats = useMemo(() => {
    const days = new Set()
    let weekSessions = 0, totalKcal = 0
    const now = new Date()
    const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate() - 7)
    for (const w of myWorkouts) {
      const d = new Date(w.createdAt || w.date)
      if (isNaN(d)) continue
      days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`)
      if (d >= weekAgo) weekSessions++
      totalKcal += w.calories || 0
    }
    // consecutive-day streak ending today/yesterday
    let streak = 0
    const cursor = new Date(now)
    if (!days.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) cursor.setDate(cursor.getDate() - 1)
    while (days.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) {
      streak++
      cursor.setDate(cursor.getDate() - 1)
    }
    return { streak, weekSessions, totalKcal, total: myWorkouts.length }
  }, [myWorkouts])

  // 12-week heatmap grid: weeks x days, 1 = trained (intensity = sessions that day)
  const heatmapGrid = useMemo(() => {
    const counts = {}
    for (const w of myWorkouts) {
      const d = new Date(w.createdAt || w.date)
      if (isNaN(d)) continue
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
      counts[key] = (counts[key] || 0) + 1
    }
    const weeks = []
    const today = new Date(); today.setHours(0,0,0,0)
    const monday = new Date(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    for (let wi = 11; wi >= 0; wi--) {
      const weekStart = new Date(monday); weekStart.setDate(weekStart.getDate() - wi * 7)
      const days = []
      for (let di = 0; di < 7; di++) {
        const d = new Date(weekStart); d.setDate(d.getDate() + di)
        const future = d > today
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
        days.push({ trained: !future && !!counts[key], sessions: counts[key] || 0, future, label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })
      }
      weeks.push(days)
    }
    return weeks
  }, [myWorkouts])

  // Turn 13 — weekly summary from REAL logged workouts (last 7 days),
  // not invented literals (the old card said 3/5 sessions, 1,220 kcal,
  // 2h 30m, 18,500 kg for everyone). Volume = Σ sets × reps × weight
  // over the per-exercise detail the backend stores.
  const weeklySummary = useMemo(() => {
    const now = new Date()
    const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate() - 7)
    let sessions = 0, kcal = 0, mins = 0, volume = 0
    for (const w of myWorkouts) {
      const d = new Date(w.completedAt || w.createdAt || w.date)
      if (isNaN(d) || d < weekAgo) continue
      sessions++
      kcal += Number(w.calories) || 0
      mins += Number(w.duration) || 0
      for (const ex of (w.exercises || [])) {
        // Turn 19 — volume from the per-set rows when present (each set's
        // own weight × reps); the flat summary is only the fallback for
        // sessions logged before per-set rows existed.
        if (Array.isArray(ex.setRows) && ex.setRows.length) {
          for (const r of ex.setRows) volume += (Number(r.weight) || 0) * (Number(r.reps) || 0)
        } else {
          const wt = Number(ex.weight) || 0
          const reps = Number(ex.reps) || 0
          const sets = Number(ex.sets) || 1
          volume += sets * reps * wt
        }
      }
    }
    const hrs = Math.floor(mins / 60)
    return {
      sessions, kcal, mins,
      durationTxt: hrs > 0 ? `${hrs}h ${mins % 60}m` : `${mins}m`,
      volumeTxt: volume >= 1000 ? `${(volume / 1000).toFixed(1).replace(/\.0$/, '')}t` : `${Math.round(volume)}kg`,
    }
  }, [myWorkouts])
  const stablePct = (str) => 40 + (str.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % 61)

  // ─── Turn 19 (P0-4) helpers ───
  // Last session's sets for an exercise, for prefill + "last time" hints.
  // Searches real history (newest first) for the same exercise name:
  // per-set rows when present, else the flat weight/reps summary.
  const lastSetsFor = (exName) => {
    for (const w of myWorkouts) {
      const ex = (w.exercises || []).find(e => e.name === exName)
      if (!ex) continue
      if (Array.isArray(ex.setRows) && ex.setRows.length)
        return ex.setRows.map(r => ({ weight: r.weight ?? '', reps: r.reps ?? '' }))
      if (ex.weight != null || ex.reps != null)
        return [{ weight: ex.weight ?? '', reps: ex.reps ?? '' }]
      return null
    }
    return null
  }

  // This week, for real: Mon–Sun of the current week from the user's
  // logged sessions. The old grid was hardcoded (Mon–Wed 'done' for
  // everyone). Status: done = ≥1 session logged, active = today,
  // rest = past day with nothing logged, upcoming = future day.
  const currentWeek = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const monday = new Date(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    return names.map((day, i) => {
      const d = new Date(monday); d.setDate(d.getDate() + i)
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
      const sessions = myWorkouts.filter(w => {
        const wd = new Date(w.completedAt || w.createdAt || w.date)
        return !isNaN(wd) && `${wd.getFullYear()}-${wd.getMonth()}-${wd.getDate()}` === key
      })
      const isToday = d.getTime() === today.getTime()
      const status = sessions.length ? 'done' : isToday ? 'active' : d > today ? 'upcoming' : 'rest'
      return { day, date: d, sessions, kcal: sessions.reduce((a, s) => a + (Number(s.calories) || 0), 0), status }
    })
  }, [myWorkouts])

  // One exercise's logged sets, as a readable line for History.
  const formatSets = (ex) => {
    if (Array.isArray(ex.setRows) && ex.setRows.length)
      return ex.setRows.map(r => `${r.weight != null ? `${r.weight} kg` : 'BW'} × ${r.reps ?? '–'}`).join(' · ')
    if (ex.sets || ex.reps || ex.weight != null)
      return `${ex.sets ?? '–'}×${ex.reps ?? '–'}${ex.weight != null ? ` @ ${ex.weight} kg` : ''}`
    return '—'
  }

  // History edit: open the inline editor for one logged session.
  const startEdit = (w) => {
    setEditingId(w.id)
    setConfirmDeleteId(null)
    setHistoryMsg('')
    setEditForm({
      name: w.name, duration: w.duration, calories: w.calories,
      exercises: (w.exercises || []).map(ex => ({
        name: ex.name,
        sets: (Array.isArray(ex.setRows) && ex.setRows.length)
          ? ex.setRows.map(r => ({ weight: r.weight ?? '', reps: r.reps ?? '' }))
          : [{ weight: ex.weight ?? '', reps: ex.reps ?? '' }],
      })),
    })
  }
  const saveEdit = async () => {
    if (!editingId || !editForm) return
    setHistoryBusy(true); setHistoryMsg('')
    try {
      const exercises = editForm.exercises.map(ex => {
        const rows = ex.sets.map(s => ({
          weight: s.weight === '' || s.weight == null ? null : Number(s.weight),
          reps: s.reps === '' || s.reps == null ? null : Math.floor(Number(s.reps)),
        })).filter(s => (s.weight != null && Number.isFinite(s.weight)) || (s.reps != null && Number.isFinite(s.reps)))
        return rows.length ? { name: ex.name, sets: rows } : { name: ex.name }
      })
      await workoutsApi.update(editingId, {
        name: editForm.name,
        duration: Number(editForm.duration) || 0,
        calories: Number(editForm.calories) || 0,
        exercises,
      })
      setEditingId(null); setEditForm(null)
      setHistoryMsg('Workout updated.')
      await loadMyWorkouts()
    } catch (e) {
      setHistoryMsg(e?.response?.data?.error || 'Could not update this workout.')
    } finally { setHistoryBusy(false) }
  }
  const handleDeleteWorkout = async (id) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id)
      setTimeout(() => setConfirmDeleteId(null), 5000)
      return
    }
    setConfirmDeleteId(null); setHistoryBusy(true); setHistoryMsg('')
    try {
      await workoutsApi.remove(id)
      setHistoryMsg('Workout deleted.')
      await loadMyWorkouts()
    } catch (e) {
      setHistoryMsg(e?.response?.data?.error || 'Could not delete this workout.')
    } finally { setHistoryBusy(false) }
  }


  const filtered = WORKOUTS.filter(w => {
    const matchCat  = activeCategory   === 'All' || w.category  === activeCategory
    const matchDiff = activeDifficulty === 'All' || w.difficulty === activeDifficulty
    const matchEq   = activeEquipment  === 'All' || w.equipment  === activeEquipment
    const matchSrch = w.name.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchDiff && matchEq && matchSrch
  })

  const startWorkout = (w) => {
    setActiveWorkout(w)
    setCompletedExercises([])
    setTimer(0)
    setTimerRunning(true)
    setCurrentIdx(0)
    setSelected(null)
    // Turn 19 — prefill each exercise's set rows from the last session
    // that logged it ("last time: 80 kg × 5"), else one empty row.
    const prefill = {}
    w.exercises.forEach((ex, idx) => {
      const last = lastSetsFor(ex.name)
      prefill[idx] = last && last.length ? last.map(s => ({ ...s })) : [{ weight: '', reps: '' }]
    })
    setExSets(prefill)
  }

  const doneExercise = (idx, rest) => {
    setCompletedExercises(p => [...p, idx])
    setRestTimer(rest)
    if (idx < activeWorkout.exercises.length-1) setCurrentIdx(idx+1)
  }

  const progress = activeWorkout
    ? Math.round((completedExercises.length / activeWorkout.exercises.length)*100)
    : 0

  // Turn 13 — session energy is MET × bodyweight × time ACTUALLY trained
  // (the running timer), not a sum of invented per-exercise numbers.
  // 70 kg man, 45-min strength session: 6 MET × 70 × 0.75 = 315 kcal.
  const totalVolume = activeWorkout
    ? (workoutCalories({ category: activeWorkout.category, weightKg: bodyWeightKg ?? 70, durationMin: Math.max(1, Math.round(timer / 60)) }) ?? 0)
    : 0

  // ─── Finish workout: log it, detect PRs from logged sets, persist session ───
  const finishWorkout = async () => {
    if (!activeWorkout || finishing) return
    // Turn 19 — belt and braces with the page-level guard: never attempt
    // a save with no token (the old flow rendered logged out and failed
    // here with a 401 after the whole workout).
    try {
      const t = localStorage.getItem('nutriai_token')
      if (!t || t === 'undefined' || t === 'null') { window.location.href = '/'; return }
    } catch { window.location.href = '/'; return }
    // First tap arms the button (5 s window); second tap actually saves.
    // No window.confirm() — it is silently dismissed in headless / cloud
    // browsers, which made Finish a dead end with zero feedback.
    if (!finishArmed) { armFinish(); return }
    setFinishArmed(false)
    if (finishArmTimer.current) clearTimeout(finishArmTimer.current)
    setFinishing(true)
    setFinishError('')

    // PR detection: best Epley 1RM across the LOGGED SETS of each completed
    // exercise. (Computed here, but only SAVED after the backend confirms —
    // otherwise a failed save followed by a retry would award/duplicate
    // PRs and recap logs.)
    const pendingPRs = []
    const prs = loadPRs()
    const sessionExercises = []
    for (const idx of completedExercises) {
      const ex = activeWorkout.exercises[idx]
      // Turn 19 — per-set rows, not one flat weight/reps. Empty rows are
      // dropped; an exercise with no logged sets is still recorded (flat
      // template sets/reps, no weight) so the session is complete.
      const rows = (exSets[idx] || []).map(s => ({
        weight: s.weight === '' || s.weight == null ? null : Number(s.weight),
        reps: s.reps === '' || s.reps == null ? null : Math.floor(Number(s.reps)),
      })).filter(s => (s.weight != null && Number.isFinite(s.weight)) || (s.reps != null && Number.isFinite(s.reps)))
      if (rows.length) {
        sessionExercises.push({ name: ex.name, sets: rows })
      } else {
        sessionExercises.push({ name: ex.name, sets: ex.sets || null, reps: parseReps(ex.reps) })
      }
      let bestOneRM = null
      let bestSet = null
      for (const r of rows) {
        const oneRM = epley1RM(r.weight, r.reps ?? parseReps(ex.reps))
        if (oneRM != null && (bestOneRM == null || oneRM > bestOneRM)) { bestOneRM = oneRM; bestSet = r }
      }
      if (bestOneRM == null) continue
      const prev = prs[ex.name]
      if (!prev || bestOneRM > prev.oneRM) {
        pendingPRs.push({ name: ex.name, oneRM: bestOneRM, prev: prev ? prev.oneRM : null, weight: bestSet.weight, reps: bestSet.reps })
      }
    }

    // Save the session to the backend WITH its per-exercise detail, so the
    // history survives a device/browser change. On failure the session stays
    // mounted with an error + retry — it used to be silently discarded.
    try {
      await workoutsApi.log({
        name: activeWorkout.name || 'Workout',
        duration: Math.max(1, Math.round(timer / 60)),
        calories: totalVolume,
        category: activeWorkout.category || 'Strength',
        difficulty: activeWorkout.difficulty || 'Intermediate',
        exercises: sessionExercises,
      })
      // Backend confirmed: now persist PRs — server-side first (so the
      // other device sees them), localStorage as offline fallback.
      for (const pr of pendingPRs) {
        savePR(pr.name, pr.weight, pr.reps, pr.oneRM)
        try { await workoutsApi.savePR({ exercise: pr.name, weight: pr.weight, reps: pr.reps }) } catch { /* offline — local copy stands, syncs on next load */ }
      }
      if (pendingPRs.length > 0) {
        setPrCelebration(pendingPRs)
        setRealPRs(loadPRs())
        confetti({ particleCount: 160, spread: 80, origin: { y: 0.25 }, colors: ['#9DCE2C', '#FF6B5E', '#FFB020', '#7B61FF'] })
        setTimeout(() => confetti({ particleCount: 90, angle: 60, spread: 60, origin: { x: 0, y: 0.4 }, colors: ['#9DCE2C', '#FFB020'] }), 250)
        setTimeout(() => confetti({ particleCount: 90, angle: 120, spread: 60, origin: { x: 1, y: 0.4 }, colors: ['#9DCE2C', '#FFB020'] }), 400)
      }
      appendSessionLog({
        date: new Date().toISOString(),
        name: activeWorkout.name,
        category: activeWorkout.category,
        durationMin: Math.max(1, Math.round(timer / 60)),
        calories: totalVolume,
        exercises: sessionExercises,
      })
      loadMyWorkouts()
      setFinishError('')
      setFinishSuccess(`✅ ${activeWorkout.name} saved — ${completedExercises.length} exercise${completedExercises.length === 1 ? '' : 's'}, ${totalVolume} kcal (est.), ${Math.max(1, Math.round(timer / 60))} min.`)
      setTimeout(() => setFinishSuccess(''), 8000)
      setTimerRunning(false); setActiveWorkout(null); setExSets({})
    } catch (e) {
      console.error('Failed to log workout:', e.message)
      setFinishError('Could not save this workout — your session is kept. Check your connection and tap Finish again.')
    } finally {
      setFinishing(false)
    }
  }

  const card = {
    background: 'var(--glass-bg)',
    backdropFilter: 'blur(26px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(26px) saturate(1.6)',
    border: '1px solid var(--glass-border)',
    borderRadius: '26px',
    boxShadow: 'var(--glass-shadow), inset 0 1px 0 var(--glass-highlight)',
    overflow:'hidden',
  }

  return (
      <div style={{ width:'100%', position:'relative', zIndex:1 }}>
      <ScenicBackdrop />

        {/* AMBIENT BACKGROUND */}
        <div style={{
          position:'fixed', inset:0, pointerEvents:'none', zIndex:0,
          background:`
            radial-gradient(600px circle at 15% 40%, rgba(157, 206, 44,0.04) 0%, transparent 60%),
            radial-gradient(400px circle at 85% 60%, rgba(123,97,255,0.04) 0%, transparent 60%),
            radial-gradient(300px circle at 50% 80%, rgba(122,168,30,0.03) 0%, transparent 60%)
          `
        }}/>

        <div style={{ position:'relative', zIndex:1 }}>

          {/* Saved-workout confirmation (page-level: the active banner unmounts on finish) */}
          {finishSuccess && (
            <div style={{ marginBottom:'20px', padding:'14px 18px', borderRadius:'14px',
              background:'rgba(157,206,44,0.12)', border:'1px solid rgba(157,206,44,0.45)',
              color:'var(--text-primary)', fontSize:'0.9rem', fontWeight:600 }}>
              {finishSuccess}
            </div>
          )}

          {/* ═══ ACTIVE WORKOUT BANNER ═══ */}
          <AnimatePresence>
            {activeWorkout && (
              <motion.div
                initial={{ opacity:0, y:-30 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-30 }}
                style={{
                  ...card, marginBottom:'24px',
                  background:`linear-gradient(135deg, rgba(12,12,20,0.98), ${activeWorkout.color}10)`,
                  border:`1px solid ${activeWorkout.color}40`,
                  boxShadow:`0 0 80px ${activeWorkout.glow}, 0 8px 40px var(--shadow-color)`,
                  overflow:'visible'
                }}
              >
                <div style={{ height:'4px', background:`linear-gradient(90deg,${activeWorkout.color},${activeWorkout.color}60,transparent)` }}/>
                <div style={{ padding:'28px' }}>

                  {/* Top bar */}
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px', flexWrap:'wrap', gap:'16px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'14px' }}>
                      <motion.div
                        animate={{ scale:[1,1.15,1], boxShadow:[`0 0 20px ${activeWorkout.glow}`,`0 0 40px ${activeWorkout.glow}`,`0 0 20px ${activeWorkout.glow}`] }}
                        transition={{ duration:1.5, repeat:Infinity }}
                        style={{
                          width:'52px', height:'52px', borderRadius:'50%',
                          background:`${activeWorkout.color}20`,
                          border:`2px solid ${activeWorkout.color}`,
                          display:'flex', alignItems:'center',
                          justifyContent:'center', fontSize:'1.5rem'
                        }}
                      >🏋️</motion.div>
                      <div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.08em' }}>
                          ● LIVE WORKOUT
                        </div>
                        <div style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.3rem', fontWeight:700 }}>
                          {activeWorkout.name}
                        </div>
                      </div>
                    </div>

                    <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
                      {/* Stats */}
                      {[
                        { label:'TIME',     val:fmt(timer),        color:activeWorkout.color },
                        { label:'CALORIES', val:`${totalVolume} kcal (est.)`, color:'#FF6B5E' },
                        { label:'DONE',     val:`${completedExercises.length}/${activeWorkout.exercises.length}`, color:'#B5E04A' },
                      ].map(s => (
                        <div key={s.label} style={{
                          background:'var(--shadow-color)',
                          border:`1px solid ${s.color}30`,
                          borderRadius:'12px', padding:'10px 16px',
                          textAlign:'center', minWidth:'80px'
                        }}>
                          <div style={{
                            fontFamily:"'Clash Display',sans-serif",
                            fontSize:'1.3rem', fontWeight:800,
                            color:s.color, fontVariantNumeric:'tabular-nums'
                          }}>{s.val}</div>
                          <div style={{ color:'#4B5563', fontSize:'0.65rem', letterSpacing:'0.05em' }}>{s.label}</div>
                        </div>
                      ))}

                      <button onClick={() => setTimerRunning(p=>!p)} style={{
                        background: timerRunning ? 'rgba(122,168,30,0.15)' : 'rgba(157, 206, 44,0.15)',
                        border:`1px solid ${timerRunning ? 'rgba(122,168,30,0.4)' : 'rgba(157, 206, 44,0.4)'}`,
                        borderRadius:'12px', padding:'10px 18px',
                        color: timerRunning ? '#7AA81E' : '#9DCE2C',
                        cursor:'pointer', fontSize:'0.85rem', fontWeight:600
                      }}>{timerRunning ? '⏸ Pause' : '▶ Resume'}</button>

                      <button onClick={finishWorkout} disabled={finishing} style={{
                        background: finishArmed ? 'rgba(255,59,48,0.25)' : 'rgba(255,59,48,0.1)',
                        border:'1px solid rgba(255,59,48,0.3)',
                        borderRadius:'12px', padding:'10px 18px',
                        color:'#FF3B30', cursor: finishing ? 'wait' : 'pointer',
                        fontSize:'0.85rem', fontWeight:600, opacity: finishing ? 0.6 : 1
                      }}>{finishing ? 'Saving…' : finishArmed
                        ? (completedExercises.length === 0 ? 'Finish with 0 done? Tap again' : `Tap again to finish (${completedExercises.length} done)`)
                        : '✓ Finish'}</button>
                    </div>
                    {finishError && (
                      <div style={{ marginTop:'10px', fontSize:'0.8rem', color:'#FF6B5E',
                        background:'rgba(255,107,94,0.08)', border:'1px solid rgba(255,107,94,0.3)',
                        borderRadius:'10px', padding:'10px 12px' }}>
                        {finishError}
                      </div>
                    )}
                  </div>

                  {/* Progress */}
                  <div style={{ marginBottom:'16px' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'8px' }}>
                      <span style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>Workout Progress</span>
                      <span style={{ color:activeWorkout.color, fontSize:'0.8rem', fontWeight:700 }}>{progress}% complete</span>
                    </div>
                    <div style={{ height:'10px', background:'var(--border)', borderRadius:'99px', overflow:'hidden' }}>
                      <motion.div
                        animate={{ width:`${progress}%` }}
                        transition={{ duration:0.5, type:'spring' }}
                        style={{
                          height:'100%',
                          background:`linear-gradient(90deg,${activeWorkout.color},${activeWorkout.color}80)`,
                          borderRadius:'99px',
                          boxShadow:`0 0 12px ${activeWorkout.glow}` 
                        }}
                      />
                    </div>
                  </div>

                  {/* Rest timer */}
                  <AnimatePresence>
                    {restTimer > 0 && (
                      <motion.div
                        initial={{ opacity:0, scale:0.9 }}
                        animate={{ opacity:1, scale:1 }}
                        exit={{ opacity:0, scale:0.9 }}
                        style={{
                          background:'rgba(181, 224, 74,0.08)',
                          border:'1px solid rgba(181, 224, 74,0.25)',
                          borderRadius:'16px', padding:'14px 20px',
                          marginBottom:'16px',
                          display:'flex', alignItems:'center',
                          justifyContent:'space-between', flexWrap:'wrap', gap:'12px'
                        }}
                      >
                        <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
                          <motion.span
                            animate={{ scale:[1,1.2,1] }}
                            transition={{ duration:1, repeat:Infinity }}
                            style={{ fontSize:'1.6rem' }}
                          >😮‍💨</motion.span>
                          <div>
                            <div style={{ color:'#B5E04A', fontWeight:700, fontSize:'0.9rem' }}>Rest Time</div>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>
                              Next: {activeWorkout.exercises[currentIdx]?.name}
                            </div>
                          </div>
                        </div>
                        <motion.div
                          key={restTimer}
                          initial={{ scale:1.3, color:'#7AA81E' }}
                          animate={{ scale:1, color:'#B5E04A' }}
                          style={{
                            fontFamily:"'Clash Display',sans-serif",
                            fontSize:'2.5rem', fontWeight:900,
                          }}
                        >{restTimer}s</motion.div>
                        <button onClick={() => { restSkippedRef.current = true; setRestTimer(0) }} style={{
                          background:'rgba(181, 224, 74,0.15)',
                          border:'1px solid rgba(181, 224, 74,0.3)',
                          borderRadius:'10px', padding:'8px 16px',
                          color:'#B5E04A', cursor:'pointer',
                          fontSize:'0.82rem', fontWeight:700
                        }}>Skip Rest →</button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Exercise grid */}
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:'10px' }}>
                    {activeWorkout.exercises.map((ex, idx) => {
                      const done    = completedExercises.includes(idx)
                      const current = idx === currentIdx && !done
                      return (
                        <motion.div
                          key={ex.name}
                          initial={{ opacity:0, x:-10 }}
                          animate={{ opacity:1, x:0 }}
                          transition={{ delay:idx*0.04 }}
                          style={{
                            padding:'14px 16px', borderRadius:'14px',
                            background: done    ? 'rgba(157, 206, 44,0.08)'
                              : current ? `${activeWorkout.color}12` 
                              : 'var(--border)',
                            border: done    ? '1px solid rgba(157, 206, 44,0.25)'
                              : current ? `2px solid ${activeWorkout.color}50` 
                              : '1px solid var(--border)',
                            display:'flex', alignItems:'center',
                            justifyContent:'space-between', gap:'10px',
                            cursor:'pointer'
                          }}
                          onClick={() => setExpandedExercise(expandedExercise===idx ? null : idx)}
                        >
                          <div style={{ display:'flex', alignItems:'center', gap:'10px', flex:1 }}>
                            <motion.span
                              animate={current ? { scale:[1,1.2,1] } : {}}
                              transition={{ duration:1, repeat:Infinity }}
                              style={{ fontSize:'1.3rem' }}
                            >{done ? '✅' : ex.emoji}</motion.span>
                            <div style={{ flex:1 }}>
                              <div style={{
                                color: done ? '#9DCE2C' : current ? activeWorkout.color : 'var(--text-faint)',
                                fontSize:'0.83rem', fontWeight: current ? 700 : 500
                              }}>{ex.name}</div>
                              <div style={{ color:'var(--text-muted)', fontSize:'0.72rem' }}>
                                {ex.sets}×{ex.reps} · {ex.rest}s rest
                              </div>
                              {/* Turn 19 — per-set logging: one weight × reps row
                                  per set actually lifted, prefilled from the
                                  last session that logged this exercise. The
                                  best set feeds live Epley 1RM + PR detection. */}
                              {!done && (() => {
                                const rows = exSets[idx] || [{ weight: '', reps: '' }]
                                const last = lastSetsFor(ex.name)
                                const prevPR = realPRs[ex.name]
                                const setRow = (si, k, v) => setExSets(p => {
                                  const cur = [...(p[idx] || [{ weight: '', reps: '' }])]
                                  cur[si] = { ...cur[si], [k]: v }
                                  return { ...p, [idx]: cur }
                                })
                                const addSet = () => setExSets(p => ({ ...p, [idx]: [...(p[idx] || []), { weight: '', reps: '' }] }))
                                const removeSet = (si) => setExSets(p => {
                                  const cur = (p[idx] || []).filter((_, j) => j !== si)
                                  return { ...p, [idx]: cur.length ? cur : [{ weight: '', reps: '' }] }
                                })
                                const bestOneRM = rows.reduce((best, r) => {
                                  const v = epley1RM(r.weight, r.reps || parseReps(ex.reps))
                                  return v != null && (best == null || v > best) ? v : best
                                }, null)
                                const mini = {
                                  width:'64px', background:'var(--shadow-color)',
                                  border:'1px solid var(--border)', borderRadius:'8px',
                                  padding:'4px 8px', color:'var(--text-primary)',
                                  fontSize:'0.75rem', outline:'none',
                                  fontVariantNumeric:'tabular-nums'
                                }
                                return (
                                  <div style={{ marginTop:'8px' }} onClick={e => e.stopPropagation()}>
                                    {last && (
                                      <div style={{ color:'var(--text-muted)', fontSize:'0.7rem', marginBottom:'6px' }}>
                                        Last time: {last.map(s => `${s.weight === '' ? '–' : `${s.weight} kg`} × ${s.reps === '' ? '–' : s.reps}`).join(' · ')}
                                      </div>
                                    )}
                                    {rows.map((r, si) => (
                                      <div key={si} style={{ display:'flex', alignItems:'center', gap:'6px', marginBottom:'6px', flexWrap:'wrap' }}>
                                        <span style={{ color:'var(--text-muted)', fontSize:'0.7rem', width:'34px', flexShrink:0 }}>Set {si + 1}</span>
                                        <input type="number" min="0" step="0.5" placeholder="kg" aria-label={`${ex.name} set ${si + 1} weight in kg`}
                                          value={r.weight ?? ''} onChange={e => setRow(si, 'weight', e.target.value)} style={mini} />
                                        <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>×</span>
                                        <input type="number" min="0" step="1" placeholder={String(parseReps(ex.reps) || 'reps')} aria-label={`${ex.name} set ${si + 1} reps`}
                                          value={r.reps ?? ''} onChange={e => setRow(si, 'reps', e.target.value)} style={mini} />
                                        {rows.length > 1 && (
                                          <button onClick={() => removeSet(si)} aria-label={`Remove set ${si + 1}`} style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.8rem', padding:'2px 6px' }}>✕</button>
                                        )}
                                      </div>
                                    ))}
                                    <div style={{ display:'flex', alignItems:'center', gap:'8px', flexWrap:'wrap' }}>
                                      <button onClick={addSet} style={{ background:'var(--border)', border:'1px solid var(--border)', borderRadius:'8px', padding:'4px 10px', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.72rem', fontWeight:600 }}>+ Add set</button>
                                      {bestOneRM != null && (
                                        <span style={{
                                          background:'rgba(122,168,30,0.12)', border:'1px solid rgba(122,168,30,0.35)',
                                          borderRadius:'99px', padding:'3px 10px',
                                          color:'#7AA81E', fontSize:'0.7rem', fontWeight:700,
                                          fontVariantNumeric:'tabular-nums'
                                        }}>1RM ≈ {bestOneRM} kg</span>
                                      )}
                                      {prevPR && (
                                        <span style={{ color:'var(--text-muted)', fontSize:'0.68rem' }} title={`Set ${new Date(prevPR.date).toLocaleDateString('en-GB')}`}>
                                          🏆 PR {prevPR.oneRM} kg
                                          {/* Turn 13 progression: last time X, try X+2.5 kg */}
                                          {nextWeightKg(prevPR.weight) != null && (
                                            <> · try {nextWeightKg(prevPR.weight)} kg next</>
                                          )}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )
                              })()}
                              <AnimatePresence>
                                {expandedExercise===idx && (
                                  <motion.div
                                    initial={{ height:0, opacity:0 }}
                                    animate={{ height:'auto', opacity:1 }}
                                    exit={{ height:0, opacity:0 }}
                                    style={{ overflow:'hidden' }}
                                  >
                                    <div style={{
                                      marginTop:'6px', padding:'6px 8px',
                                      background:'var(--border)',
                                      borderRadius:'8px',
                                      color:'var(--text-muted)', fontSize:'0.72rem',
                                      fontStyle:'italic'
                                    }}>💡 {ex.tip}</div>
                                    {(() => {
                                      const info = getExerciseInfo(ex.name)
                                      if (!info || !info.instructions?.length) return null
                                      return (
                                        <div style={{
                                          marginTop:'6px', padding:'10px 12px',
                                          background:'rgba(47,191,155,0.06)',
                                          border:'1px solid var(--border)',
                                          borderRadius:'10px',
                                        }}>
                                          <div style={{ display:'flex', gap:'6px', flexWrap:'wrap', marginBottom:'8px' }}>
                                            {info.level && (
                                              <span style={{ fontSize:'0.65rem', fontWeight:700, padding:'2px 8px', borderRadius:'20px', background:'rgba(123,97,255,0.12)', color:'#7B61FF', textTransform:'capitalize' }}>{info.level}</span>
                                            )}
                                            {info.equipment && (
                                              <span style={{ fontSize:'0.65rem', fontWeight:700, padding:'2px 8px', borderRadius:'20px', background:'var(--border)', color:'var(--text-muted)', textTransform:'capitalize' }}>{info.equipment}</span>
                                            )}
                                            {(info.primaryMuscles||[]).slice(0,2).map(m => (
                                              <span key={m} style={{ fontSize:'0.65rem', fontWeight:700, padding:'2px 8px', borderRadius:'20px', background:'rgba(255,107,94,0.1)', color:'#FF6B5E', textTransform:'capitalize' }}>{m}</span>
                                            ))}
                                          </div>
                                          <div style={{ color:'var(--text-primary)', fontSize:'0.75rem', fontWeight:700, marginBottom:'6px' }}>How to perform</div>
                                          <ol style={{ margin:0, paddingLeft:'18px', color:'var(--text-muted)', fontSize:'0.75rem', lineHeight:1.6 }}>
                                            {info.instructions.map((step, si) => (
                                              <li key={si} style={{ marginBottom:'4px' }}>{step}</li>
                                            ))}
                                          </ol>
                                        </div>
                                      )
                                    })()}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                          {!done && (
                            <button
                              onClick={(e) => { e.stopPropagation(); doneExercise(idx, ex.rest) }}
                              style={{
                                background: current
                                  ? `linear-gradient(135deg,${activeWorkout.color},${activeWorkout.color}80)` 
                                  : 'var(--border)',
                                border:'none', borderRadius:'8px',
                                padding:'6px 12px',
                                color: current ? '#000' : 'var(--text-muted)',
                                cursor:'pointer', fontSize:'0.75rem',
                                fontWeight:700, flexShrink:0
                              }}>✓ Done</button>
                          )}
                        </motion.div>
                      )
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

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
                  background:'linear-gradient(135deg,var(--text-primary) 0%,#7B61FF 60%,#9DCE2C 100%)',
                  WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent'
                }}>Workout Intelligence 💪</h1>
                <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.9rem' }}>
                  {WORKOUTS.length} premium workouts · {WORKOUTS.reduce((a,w) => a+w.exercises.length,0)} total exercises
                </p>
              </div>

              {/* Stats row */}
              <div style={{ display:'flex', gap:'12px', flexWrap:'wrap' }}>
                {[
                  { icon:'🔥', label:'Streak',    val:`${serverStreak ?? workoutStats.streak} day${(serverStreak ?? workoutStats.streak) === 1 ? '' : 's'}`, color:'#7AA81E' },
                  { icon:'💪', label:'This Week',  val:`${workoutStats.weekSessions} session${workoutStats.weekSessions === 1 ? '' : 's'}`, color:'#7B61FF' },
                  { icon:'⚡', label:'Burned (est.)', val:`${workoutStats.totalKcal.toLocaleString()} kcal`, color:'#FF6B5E' },
                  { icon:'🏆', label:'Logged',     val:`${workoutStats.total} workout${workoutStats.total === 1 ? '' : 's'}`, color:'#FFD700' },
                ].map(s => (
                  <div key={s.label} style={{
                    background:'var(--bg-card)',
                    backdropFilter:'blur(20px)',
                    border:'1px solid var(--border)',
                    borderRadius:'14px', padding:'12px 16px',
                    textAlign:'center', minWidth:'90px'
                  }}>
                    <div style={{ fontSize:'1.3rem', marginBottom:'4px' }}>{s.icon}</div>
                    <div style={{ color:s.color, fontWeight:700, fontSize:'0.85rem' }}>{s.val}</div>
                    <div style={{ color:'#4B5563', fontSize:'0.7rem', marginTop:'2px' }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* TABS */}
            <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
              {[
                { id:'workouts',  label:'🏋️ Workouts',    count:WORKOUTS.length },
                { id:'weekly',    label:'📅 Weekly Plan',  count:7 },
                { id:'history',   label:'🕘 History',      count: myWorkouts.length },
                { id:'muscles',   label:'💪 Muscle Map',   count:6 },
                { id:'prs',       label:'🏆 Personal Records', count:Object.keys(realPRs).length },
                { id:'progress',  label:'📈 Progress',     count:null },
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
                      ? 'linear-gradient(135deg,#7B61FF,#9DCE2C)'
                      : 'var(--bg-card)',
                    color: activeTab===tab.id ? 'white' : 'var(--text-muted)',
                    fontWeight: activeTab===tab.id ? 700 : 400,
                    cursor:'pointer', fontSize:'0.85rem',
                    fontFamily:"'Satoshi',sans-serif",
                    display:'flex', alignItems:'center', gap:'6px'
                  }}
                >
                  {tab.label}
                  {tab.count && (
                    <span style={{
                      background: activeTab===tab.id ? 'var(--track)' : 'var(--border)',
                      borderRadius:'99px', padding:'1px 8px',
                      fontSize:'0.72rem'
                    }}>{tab.count}</span>
                  )}
                </motion.button>
              ))}
            </div>

            {/* Utility buttons */}
            <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginTop:'10px' }}>
              <motion.button
                whileHover={{ scale:1.03 }}
                whileTap={{ scale:0.97 }}
                onClick={() => setShowPlateCalc(true)}
                style={{
                  padding:'9px 20px', borderRadius:'12px',
                  border:'1px solid rgba(122,168,30,0.4)',
                  background:'rgba(122,168,30,0.1)',
                  color:'#7AA81E', fontWeight:700, cursor:'pointer',
                  fontSize:'0.85rem', fontFamily:"'Satoshi',sans-serif"
                }}
              >🏋️ Plate Calc</motion.button>
              <motion.button
                whileHover={{ scale:1.03 }}
                whileTap={{ scale:0.97 }}
                onClick={() => { window.location.href = '/recap' }}
                style={{
                  padding:'9px 20px', borderRadius:'12px',
                  border:'1px solid var(--border)',
                  background:'var(--bg-card)',
                  color:'var(--text-muted)', fontWeight:600, cursor:'pointer',
                  fontSize:'0.85rem', fontFamily:"'Satoshi',sans-serif"
                }}
              >📊 My Recap</motion.button>
            </div>
          </motion.div>

          {/* ═══ WORKOUTS TAB ═══ */}
          <AnimatePresence mode="wait">
            {activeTab === 'workouts' && (
              <motion.div
                key="workouts"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* Turn 15: real photo header for the workout library —
                    the existing /images/workout-hero.jpg (already used on the
                    dashboard), instead of emoji as the page imagery. */}
                <div style={{ position:'relative', height:'168px', borderRadius:'20px', overflow:'hidden', marginBottom:'16px' }}>
                  <img src="/images/workout-hero.jpg" alt="Athlete training with resistance band"
                    style={{ width:'100%', height:'100%', objectFit:'cover', objectPosition:'center 30%' }} />
                  <div style={{ position:'absolute', inset:0, background:'linear-gradient(90deg, rgba(20,17,16,0.72), rgba(20,17,16,0.15))', display:'flex', flexDirection:'column', justifyContent:'flex-end', padding:'18px 20px' }}>
                    <div style={{ color:'#fff', fontFamily:"'Clash Display',sans-serif", fontSize:'1.5rem', fontWeight:700 }}>Workout Library</div>
                    <div style={{ color:'rgba(255,255,255,0.85)', fontSize:'0.82rem' }}>{WORKOUTS.length} programs · strength, cardio, core &amp; mobility</div>
                  </div>
                </div>

                {/* Search */}
                <div style={{ position:'relative', marginBottom:'16px' }}>
                  <span style={{ position:'absolute', left:'16px', top:'50%', transform:'translateY(-50%)', fontSize:'1rem' }}>🔍</span>
                  <input
                    placeholder={`Search ${WORKOUTS.length} workouts...`}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{
                      width:'100%', boxSizing:'border-box',
                      background:'var(--bg-card)',
                      backdropFilter:'blur(20px)',
                      border:'1px solid var(--border)',
                      borderRadius:'14px', padding:'13px 16px 13px 44px',
                      color:'var(--text-primary)', fontSize:'0.95rem', outline:'none',
                      fontFamily:"'Satoshi',sans-serif"
                    }}
                    onFocus={e => e.target.style.borderColor='rgba(123,97,255,0.5)'}
                    onBlur={e => e.target.style.borderColor='var(--border)'}
                  />
                </div>

                {/* Filters */}
                <div style={{ marginBottom:'24px', display:'flex', flexDirection:'column', gap:'10px' }}>
                  {/* Category */}
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'#4B5563', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Category</span>
                    {CATEGORIES.map(c => (
                      <motion.button
                        key={c}
                        whileHover={{ scale:1.05 }}
                        whileTap={{ scale:0.95 }}
                        onClick={() => setActiveCategory(c)}
                        style={{
                          padding:'5px 14px', borderRadius:'99px',
                          border: activeCategory===c ? 'none' : '1px solid var(--border)',
                          background: activeCategory===c ? 'linear-gradient(135deg,#7B61FF,#9DCE2C)' : 'var(--bg-card)',
                          color: activeCategory===c ? 'white' : 'var(--text-muted)',
                          fontWeight: activeCategory===c ? 700 : 400,
                          cursor:'pointer', fontSize:'0.78rem',
                          fontFamily:"'Satoshi',sans-serif"
                        }}>{c}</motion.button>
                    ))}
                  </div>

                  {/* Difficulty */}
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'#4B5563', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Level</span>
                    {DIFFICULTIES.map(d => {
                      const dc = d==='Beginner' ? '#9DCE2C' : d==='Intermediate' ? '#FFD700' : d==='Advanced' ? '#7AA81E' : 'var(--text-muted)'
                      const active = activeDifficulty===d
                      return (
                        <motion.button
                          key={d}
                          whileHover={{ scale:1.05 }}
                          whileTap={{ scale:0.95 }}
                          onClick={() => setActiveDifficulty(d)}
                          style={{
                            padding:'5px 14px', borderRadius:'99px',
                            border: active ? `1px solid ${dc}50` : '1px solid var(--border)',
                            background: active ? `${dc}15` : 'var(--bg-card)',
                            color: active ? dc : 'var(--text-muted)',
                            fontWeight: active ? 700 : 400,
                            cursor:'pointer', fontSize:'0.78rem'
                          }}>{d}</motion.button>
                      )
                    })}
                  </div>

                  {/* Equipment */}
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', alignItems:'center' }}>
                    <span style={{ color:'#4B5563', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', minWidth:'70px' }}>Equipment</span>
                    {EQUIPMENT.map(eq => (
                      <motion.button
                        key={eq}
                        whileHover={{ scale:1.05 }}
                        whileTap={{ scale:0.95 }}
                        onClick={() => setActiveEquipment(eq)}
                        style={{
                          padding:'5px 14px', borderRadius:'99px',
                          border: activeEquipment===eq ? '1px solid rgba(181, 224, 74,0.4)' : '1px solid var(--border)',
                          background: activeEquipment===eq ? 'rgba(181, 224, 74,0.12)' : 'var(--bg-card)',
                          color: activeEquipment===eq ? '#B5E04A' : 'var(--text-muted)',
                          fontWeight: activeEquipment===eq ? 700 : 400,
                          cursor:'pointer', fontSize:'0.78rem'
                        }}>{eq}</motion.button>
                    ))}
                  </div>
                </div>

                {/* Results count */}
                <div style={{ color:'var(--text-muted)', fontSize:'0.82rem', marginBottom:'16px' }}>
                  Showing <span style={{ color:'#9DCE2C', fontWeight:700 }}>{filtered.length}</span> of {WORKOUTS.length} workouts
                </div>

                {/* Grid */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(280px,100%), 1fr))', gap:'20px' }}>
                  {filtered.map((w, i) => (
                    <motion.div
                      key={w.id}
                      initial={{ opacity:0, y:30, scale:0.95 }}
                      animate={{ opacity:1, y:0, scale:1 }}
                      transition={{ delay:i*0.06, type:'spring', stiffness:200 }}
                      whileHover={{ y:-10, scale:1.02 }}
                      onHoverStart={() => setHoveredId(w.id)}
                      onHoverEnd={() => setHoveredId(null)}
                      onClick={() => setSelected(w)}
                      style={{
                        ...card, cursor:'pointer',
                        boxShadow: hoveredId===w.id
                          ? `0 24px 80px ${w.glow}, 0 0 0 1px ${w.color}40` 
                          : '0 8px 32px var(--shadow-color)',
                        transition:'box-shadow 0.3s'
                      }}
                    >
                      <div style={{ height:'3px', background:`linear-gradient(90deg,${w.color},${w.color}40,transparent)` }}/>
                      <div style={{ padding:'24px' }}>

                        {/* Top row */}
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'16px' }}>
                          <motion.div
                            animate={hoveredId===w.id ? { scale:1.3, rotate:[-8,8,-8,0] } : { scale:1 }}
                            transition={{ duration:0.5 }}
                            style={{
                              fontSize:'3rem',
                              filter: hoveredId===w.id ? `drop-shadow(0 0 16px ${w.color})` : 'none',
                              transition:'filter 0.3s'
                            }}
                          >{w.emoji}</motion.div>
                          <div style={{
                            background: w.difficulty==='Beginner'   ? 'rgba(157, 206, 44,0.12)'
                              : w.difficulty==='Intermediate' ? 'rgba(255,215,0,0.12)'
                              : 'rgba(122,168,30,0.12)',
                            border:`1px solid ${
                              w.difficulty==='Beginner'   ? 'rgba(157, 206, 44,0.3)'
                              : w.difficulty==='Intermediate' ? 'rgba(255,215,0,0.3)'
                              : 'rgba(122,168,30,0.3)'}`,
                            borderRadius:'99px', padding:'3px 12px',
                            color: w.difficulty==='Beginner'   ? '#9DCE2C'
                              : w.difficulty==='Intermediate' ? '#FFD700'
                              : '#FF6B5E',
                            fontSize:'0.7rem', fontWeight:700
                          }}>{w.difficulty}</div>
                        </div>

                        <h3 style={{
                          fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1rem', color: 'var(--text-primary)',
                          margin:0, marginBottom:'6px', fontWeight:700
                        }}>{w.name}</h3>

                        <p style={{ color:'var(--text-muted)', fontSize:'0.78rem', margin:0, marginBottom:'14px', lineHeight:1.5 }}>
                          {w.description}
                        </p>

                        {/* Equipment badge */}
                        <div style={{ marginBottom:'14px' }}>
                          <span style={{
                            background:'var(--border)',
                            border:'1px solid var(--border)',
                            borderRadius:'6px', padding:'3px 10px',
                            color:'var(--text-muted)', fontSize:'0.72rem'
                          }}>🏃 {w.equipment}</span>
                        </div>

                        {/* Muscle tags */}
                        <div style={{ display:'flex', flexWrap:'wrap', gap:'5px', marginBottom:'16px' }}>
                          {w.muscles.map(m => (
                            <span key={m} style={{
                              background:`${w.color}10`,
                              border:`1px solid ${w.color}25`,
                              borderRadius:'6px', padding:'2px 8px',
                              color: w.color, fontSize:'0.68rem', fontWeight:600
                            }}>{m}</span>
                          ))}
                        </div>

                        {/* Stats grid */}
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(120px, 1fr))', gap:'8px', marginBottom:'16px' }}>
                          {[
                            { label:'Duration', val:`${w.duration}m`, color:'#B5E04A' },
                            { label:'Calories (est.)', val:kcalFor(w), color:'#FF6B5E' },
                            { label:'Exercises', val:w.exercises.length,color:w.color },
                          ].map(s => (
                            <div key={s.label} style={{
                              background:'var(--border)',
                              borderRadius:'10px', padding:'8px 4px',
                              textAlign:'center',
                              border:'1px solid var(--border)'
                            }}>
                              <div style={{ color:s.color, fontWeight:700, fontSize:'0.85rem' }}>{s.val}</div>
                              <div style={{ color:'#374151', fontSize:'0.65rem', marginTop:'1px' }}>{s.label}</div>
                            </div>
                          ))}
                        </div>

                        {/* Hover CTA */}
                        <motion.div
                          animate={hoveredId===w.id ? { opacity:1, y:0 } : { opacity:0, y:8 }}
                          style={{
                            display:'flex', alignItems:'center',
                            justifyContent:'center', gap:'6px',
                            color:w.color, fontSize:'0.82rem', fontWeight:700
                          }}
                        >View Details ↗</motion.div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ═══ WEEKLY PLAN TAB ═══ */}
            {activeTab === 'weekly' && (
              <motion.div
                key="weekly"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* Turn 19 — this week, for real: Mon–Sun from the user's
                    logged sessions. The old grid was hardcoded (Mon–Wed
                    'done' for everyone). */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:'12px', marginBottom:'24px' }}>
                  {currentWeek.map((day, i) => {
                    const statusColor = day.status==='done' ? '#9DCE2C'
                      : day.status==='active' ? '#7B61FF'
                      : day.status==='rest' ? '#4B5563'
                      : 'var(--text-muted)'
                    const statusBg = day.status==='done' ? 'rgba(157, 206, 44,0.08)'
                      : day.status==='active' ? 'rgba(123,97,255,0.15)'
                      : day.status==='rest' ? 'var(--border)'
                      : 'var(--border)'
                    return (
                      <motion.div
                        key={day.day}
                        initial={{ opacity:0, y:20 }}
                        animate={{ opacity:1, y:0 }}
                        transition={{ delay:i*0.07 }}
                        whileHover={{ y:-6, scale:1.03 }}
                        style={{
                          ...card, overflow:'hidden',
                          background: statusBg,
                          border:`1px solid ${statusColor}25`,
                          boxShadow: day.status==='active' ? `0 0 30px rgba(123,97,255,0.25)` : 'none',
                          cursor:'pointer'
                        }}
                      >
                        <div style={{ height:'3px', background: day.status==='rest' ? 'var(--border)' : `linear-gradient(90deg,${statusColor},transparent)` }}/>
                        <div style={{ padding:'16px', textAlign:'center' }}>
                          <div style={{ color: statusColor, fontFamily:"'Clash Display',sans-serif", fontSize:'1.1rem', fontWeight:800, marginBottom:'8px' }}>
                            {day.day}
                          </div>
                          <div style={{ fontSize:'1.6rem', marginBottom:'8px' }}>
                            {day.status==='done'     ? '✅'
                            : day.status==='active'  ? '🔥'
                            : day.status==='rest'    ? '😴'
                            : '⏳'}
                          </div>
                          <div style={{ color:'var(--text-faint)', fontSize:'0.72rem', fontWeight:600, marginBottom:'6px', lineHeight:1.3 }}>
                            {day.sessions.length
                              ? day.sessions.map(s => s.name).join(' · ')
                              : day.status==='rest' ? 'Rest day'
                              : day.status==='upcoming' ? 'Not yet'
                              : 'Nothing logged yet'}
                          </div>
                          {day.kcal > 0 && (
                            <div style={{ color: statusColor, fontSize:'0.7rem', fontWeight:700 }}>
                              ~{day.kcal} kcal
                            </div>
                          )}
                          <div style={{
                            marginTop:'10px',
                            background: `${statusColor}15`,
                            border:`1px solid ${statusColor}30`,
                            borderRadius:'99px', padding:'3px 8px',
                            color: statusColor, fontSize:'0.65rem', fontWeight:700,
                            textTransform:'uppercase', letterSpacing:'0.05em'
                          }}>{day.status}</div>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>

                {/* Weekly summary */}
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'16px' }}>
                  {[
                    { label:'Sessions Completed', val:`${weeklySummary.sessions}`, icon:'✅', color:'#9DCE2C', desc:'last 7 days' },
                    { label:'Total Calories',      val:weeklySummary.kcal.toLocaleString('en-GB'), icon:'🔥', color:'#FF6B5E', desc:'kcal burned (MET est.)' },
                    { label:'Total Duration',      val:weeklySummary.durationTxt, icon:'⏱', color:'#B5E04A', desc:'active time' },
                    { label:'Weekly Volume',       val:weeklySummary.volumeTxt, icon:'💪', color:'#7B61FF', desc:'total lifted' },
                  ].map(s => (
                    <motion.div
                      key={s.label}
                      whileHover={{ y:-4 }}
                      style={{
                        ...card, padding:'24px',
                        background:`${s.color}08`,
                        border:`1px solid ${s.color}20` 
                      }}
                    >
                      <div style={{ fontSize:'2rem', marginBottom:'8px' }}>{s.icon}</div>
                      <div style={{
                        fontFamily:"'Clash Display',sans-serif",
                        fontSize:'1.8rem', color: s.color, fontWeight:800
                      }}>{s.val}</div>
                      <div style={{ color: 'var(--text-primary)', fontSize:'0.85rem', fontWeight:600, marginTop:'4px' }}>{s.label}</div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', marginTop:'2px' }}>{s.desc}</div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ═══ HISTORY TAB (Turn 19) ═══ */}
            {activeTab === 'history' && (
              <motion.div
                key="history"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {historyMsg && (
                  <div style={{ marginBottom:'16px', padding:'12px 16px', borderRadius:'12px', background:'rgba(157,206,44,0.10)', border:'1px solid rgba(157,206,44,0.35)', color:'var(--text-primary)', fontSize:'0.85rem' }}>
                    {historyMsg}
                  </div>
                )}
                {myWorkouts.length === 0 && (
                  <div style={{ ...card, padding:'32px', textAlign:'center', color:'var(--text-muted)', fontSize:'0.9rem' }}>
                    No workouts logged yet — finish a workout and it will appear here, with every set you lifted. 💪
                  </div>
                )}
                {myWorkouts.map(w => {
                  const d = new Date(w.completedAt || w.createdAt || w.date)
                  const editing = editingId === w.id
                  return (
                    <div key={w.id} style={{ ...card, padding:'20px', marginBottom:'14px' }}>
                      {editing ? (
                        <div>
                          <div style={{ display:'flex', gap:'10px', flexWrap:'wrap', marginBottom:'12px' }}>
                            <input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} aria-label="Workout name"
                              style={{ flex:'2 1 160px', background:'var(--shadow-color)', border:'1px solid var(--border)', borderRadius:'10px', padding:'8px 12px', color:'var(--text-primary)', fontSize:'0.9rem', outline:'none' }} />
                            <input type="number" min="0" value={editForm.duration} onChange={e => setEditForm(f => ({ ...f, duration: e.target.value }))} aria-label="Duration in minutes"
                              style={{ flex:'1 1 80px', background:'var(--shadow-color)', border:'1px solid var(--border)', borderRadius:'10px', padding:'8px 12px', color:'var(--text-primary)', fontSize:'0.9rem', outline:'none' }} />
                            <input type="number" min="0" value={editForm.calories} onChange={e => setEditForm(f => ({ ...f, calories: e.target.value }))} aria-label="Calories"
                              style={{ flex:'1 1 80px', background:'var(--shadow-color)', border:'1px solid var(--border)', borderRadius:'10px', padding:'8px 12px', color:'var(--text-primary)', fontSize:'0.9rem', outline:'none' }} />
                          </div>
                          {(editForm.exercises || []).map((ex, ei) => (
                            <div key={ei} style={{ padding:'10px 0', borderTop:'1px solid var(--border)' }}>
                              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'6px' }}>
                                <span style={{ color:'var(--text-primary)', fontSize:'0.85rem', fontWeight:600 }}>{ex.name}</span>
                                <button onClick={() => setEditForm(f => ({ ...f, exercises: f.exercises.filter((_, j) => j !== ei) }))}
                                  style={{ background:'none', border:'none', color:'#EF4444', cursor:'pointer', fontSize:'0.75rem', fontWeight:600 }}>Remove exercise</button>
                              </div>
                              {ex.sets.map((s, si) => (
                                <div key={si} style={{ display:'flex', alignItems:'center', gap:'6px', marginBottom:'6px' }}>
                                  <span style={{ color:'var(--text-muted)', fontSize:'0.7rem', width:'34px' }}>Set {si + 1}</span>
                                  <input type="number" min="0" step="0.5" placeholder="kg" aria-label={`${ex.name} set ${si + 1} weight`}
                                    value={s.weight ?? ''} onChange={e => setEditForm(f => { const c = f.exercises.map(x => ({ ...x, sets: x.sets.map(y => ({ ...y })) })); c[ei].sets[si].weight = e.target.value; return { ...f, exercises: c } })}
                                    style={{ width:'72px', background:'var(--shadow-color)', border:'1px solid var(--border)', borderRadius:'8px', padding:'4px 8px', color:'var(--text-primary)', fontSize:'0.78rem', outline:'none' }} />
                                  <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>×</span>
                                  <input type="number" min="0" step="1" placeholder="reps" aria-label={`${ex.name} set ${si + 1} reps`}
                                    value={s.reps ?? ''} onChange={e => setEditForm(f => { const c = f.exercises.map(x => ({ ...x, sets: x.sets.map(y => ({ ...y })) })); c[ei].sets[si].reps = e.target.value; return { ...f, exercises: c } })}
                                    style={{ width:'72px', background:'var(--shadow-color)', border:'1px solid var(--border)', borderRadius:'8px', padding:'4px 8px', color:'var(--text-primary)', fontSize:'0.78rem', outline:'none' }} />
                                  {ex.sets.length > 1 && (
                                    <button onClick={() => setEditForm(f => { const c = f.exercises.map(x => ({ ...x, sets: x.sets.map(y => ({ ...y })) })); c[ei].sets = c[ei].sets.filter((_, j) => j !== si); return { ...f, exercises: c } })}
                                      style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.8rem' }}>✕</button>
                                  )}
                                </div>
                              ))}
                              <button onClick={() => setEditForm(f => { const c = f.exercises.map(x => ({ ...x, sets: x.sets.map(y => ({ ...y })) })); c[ei].sets = [...c[ei].sets, { weight: '', reps: '' }]; return { ...f, exercises: c } })}
                                style={{ background:'var(--border)', border:'1px solid var(--border)', borderRadius:'8px', padding:'4px 10px', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.72rem', fontWeight:600 }}>+ Add set</button>
                            </div>
                          ))}
                          <div style={{ display:'flex', gap:'10px', marginTop:'14px' }}>
                            <button onClick={saveEdit} disabled={historyBusy} style={{ background:'linear-gradient(135deg,#7B61FF,#9DCE2C)', border:'none', borderRadius:'10px', padding:'10px 18px', color:'#fff', cursor: historyBusy ? 'wait' : 'pointer', fontSize:'0.85rem', fontWeight:700, opacity: historyBusy ? 0.6 : 1 }}>
                              {historyBusy ? 'Saving…' : 'Save changes'}
                            </button>
                            <button onClick={() => { setEditingId(null); setEditForm(null) }} style={{ background:'var(--border)', border:'1px solid var(--border)', borderRadius:'10px', padding:'10px 18px', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.85rem', fontWeight:600 }}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:'12px', flexWrap:'wrap' }}>
                            <div>
                              <div style={{ color:'var(--text-primary)', fontSize:'1rem', fontWeight:700, fontFamily:"'Clash Display',sans-serif" }}>{w.name}</div>
                              <div style={{ color:'var(--text-muted)', fontSize:'0.78rem', marginTop:'2px' }}>
                                {isNaN(d) ? '' : d.toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric' })}
                                {` · ${w.duration || 0} min · ${w.calories || 0} kcal${w.category ? ` · ${w.category}` : ''}`}
                              </div>
                            </div>
                            <div style={{ display:'flex', gap:'8px' }}>
                              <button onClick={() => startEdit(w)} style={{ background:'var(--border)', border:'1px solid var(--border)', borderRadius:'10px', padding:'6px 14px', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.78rem', fontWeight:600 }}>Edit</button>
                              <button onClick={() => handleDeleteWorkout(w.id)} disabled={historyBusy} style={{ background: confirmDeleteId === w.id ? '#EF4444' : 'transparent', border:'1px solid rgba(239,68,68,0.4)', borderRadius:'10px', padding:'6px 14px', color: confirmDeleteId === w.id ? '#fff' : '#EF4444', cursor: historyBusy ? 'wait' : 'pointer', fontSize:'0.78rem', fontWeight:600, whiteSpace:'nowrap' }}>
                                {confirmDeleteId === w.id ? 'Tap to confirm' : 'Delete'}
                              </button>
                            </div>
                          </div>
                          {(w.exercises || []).length > 0 && (
                            <div style={{ marginTop:'12px' }}>
                              {w.exercises.map(ex => (
                                <div key={ex.id || ex.name} style={{ display:'flex', justifyContent:'space-between', gap:'12px', padding:'7px 0', borderTop:'1px solid var(--border)', fontSize:'0.82rem' }}>
                                  <span style={{ color:'var(--text-primary)', fontWeight:600 }}>{ex.name}</span>
                                  <span style={{ color:'var(--text-muted)', fontVariantNumeric:'tabular-nums', textAlign:'right' }}>{formatSets(ex)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </motion.div>
            )}

            {/* ═══ MUSCLE EXPLORER TAB ═══ */}
            {activeTab === 'muscles' && (
              <motion.div
                key="muscles"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                <EditorialMuscleExplorer onStartWorkout={startWorkout} />
              </motion.div>
            )}

            {/* ═══ PERSONAL RECORDS TAB ═══ */}
            {activeTab === 'prs' && (
              <motion.div
                key="prs"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* Real PRs logged from finished workouts */}
                {Object.keys(realPRs).length > 0 && (
                  <div style={{ marginBottom:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color:'var(--text-primary)', fontSize:'1.1rem', marginBottom:'16px', fontWeight:700 }}>
                      🏆 Your Logged PRs <span style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:400 }}>(est. 1RM from finished workouts)</span>
                    </h3>
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap:'16px' }}>
                      {Object.entries(realPRs).map(([name, pr], i) => (
                        <motion.div
                          key={name}
                          initial={{ opacity:0, scale:0.85 }}
                          animate={{ opacity:1, scale:1 }}
                          transition={{ delay:i*0.06, type:'spring', stiffness:200 }}
                          style={{
                            ...card, padding:'22px', textAlign:'center',
                            background:'rgba(122,168,30,0.06)',
                            border:'1px solid rgba(122,168,30,0.3)',
                            boxShadow:'0 0 32px rgba(122,168,30,0.12)'
                          }}
                        >
                          <div style={{ fontSize:'2rem', marginBottom:'8px' }}>🏆</div>
                          <div style={{
                            fontFamily:"'Clash Display',sans-serif", fontSize:'1.9rem', fontWeight:900,
                            color:'#7AA81E', fontVariantNumeric:'tabular-nums',
                            textShadow:'0 0 20px rgba(122,168,30,0.5)'
                          }}>{pr.oneRM}<span style={{ fontSize:'0.85rem', fontWeight:400 }}> kg</span></div>
                          <div style={{ color:'var(--text-primary)', fontSize:'0.85rem', fontWeight:600, margin:'4px 0' }}>{name}</div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.7rem' }}>
                            {pr.weight} kg × {pr.reps} · {new Date(pr.date).toLocaleDateString('en-GB', { day:'numeric', month:'short' })}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
                {Object.keys(realPRs).length === 0 && (
                  <div style={{ ...card, padding:'28px', textAlign:'center', marginBottom:'24px' }}>
                    <div style={{ fontSize:'2rem', marginBottom:'8px' }}>🏆</div>
                    <div style={{ color:'var(--text-primary)', fontWeight:700, marginBottom:'4px' }}>No personal records yet</div>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>Finish a workout with a working-set weight entered and your best lifts will appear here — saved to your account, so they follow you across devices.</div>
                  </div>
                )}

                {/* Progression — Turn 13. Real PRs only: last weight → try +2.5 kg next.
                    The old chart plotted an invented 8-week series (40, 50, 55… kg)
                    for lifts the user had never logged. */}
                <div style={{ ...card, padding:'28px', overflow:'visible' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'6px', fontWeight:700 }}>
                    📈 Progression — what to lift next
                  </h3>
                  <p style={{ margin:'0 0 16px', fontSize:'0.82rem', color:'var(--text-muted)', lineHeight:1.6 }}>
                    Based on your logged PRs (synced to your account). Standard next jump: +2.5 kg on the last working weight.
                  </p>
                  {Object.keys(realPRs).length === 0 ? (
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>No PRs logged yet — finish a workout with weights entered to see your next targets here.</div>
                  ) : Object.entries(realPRs).map(([name, pr]) => (
                    <div key={name} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:'12px', flexWrap:'wrap', padding:'10px 0', borderBottom:'1px solid var(--border)' }}>
                      <span style={{ color:'var(--text-primary)', fontWeight:600, fontSize:'0.9rem' }}>{name}</span>
                      <span style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>
                        Last: {pr.weight} kg × {pr.reps} (1RM ≈ {pr.oneRM} kg)
                        {nextWeightKg(pr.weight) != null && (
                          <> → <b style={{ color:'#9DCE2C' }}>try {nextWeightKg(pr.weight)} kg next</b></>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ═══ PROGRESS TAB ═══ */}
            {activeTab === 'progress' && (
              <motion.div
                key="progress"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* Muscle map */}
                <div style={{ ...card, padding:'28px', marginBottom:'20px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'6px' }}>
                    🗺️ Muscle Map
                  </h3>
                  <p style={{ color:'var(--text-muted)', fontSize:'0.85rem', margin:'0 0 18px' }}>
                    Explore each muscle — its drive axis, movement pattern, best exercises and form cues.
                  </p>
                  <MuscleBodyMap />
                </div>

                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap:'20px', marginBottom:'20px' }}>

                  {/* Volume chart */}
                  <div style={{ ...card, padding:'28px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                      📈 Weekly Volume (kg)
                    </h3>
                    <div style={{ display:'flex', alignItems:'flex-end', gap:'12px', height:'120px' }}>
                      {[
                        { week:'W1', vol:12400, cal:1240 },
                        { week:'W2', vol:13800, cal:1380 },
                        { week:'W3', vol:11200, cal:1120 },
                        { week:'W4', vol:15600, cal:1560 },
                        { week:'W5', vol:14200, cal:1420 },
                        { week:'W6', vol:16800, cal:1680 },
                        { week:'W7', vol:18500, cal:1850 },
                        { week:'W8', vol:19200, cal:1920 },
                      ].map((d,i) => {
                        const max = 19200
                        const h = (d.vol/max)*100
                        return (
                          <div key={d.week} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', height:'100%', justifyContent:'flex-end' }}>
                            <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginBottom:'4px' }}>
                              {(d.vol/1000).toFixed(1)}k
                            </div>
                            <motion.div
                              initial={{ height:0 }}
                              animate={{ height:`${h}%` }}
                              transition={{ delay:i*0.08, duration:0.6, type:'spring' }}
                              style={{
                                width:'100%', borderRadius:'6px 6px 0 0',
                                background: i===7
                                  ? 'linear-gradient(180deg,#9DCE2C,#B5E04A)'
                                  : 'rgba(157, 206, 44,0.25)',
                                boxShadow: i===7 ? '0 0 20px rgba(157, 206, 44,0.4)' : 'none'
                              }}
                            />
                            <div style={{ color:'#4B5563', fontSize:'0.65rem', marginTop:'4px' }}>{d.week}</div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Body stats */}
                  <div style={{ ...card, padding:'24px' }}>
                    <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1rem', marginBottom:'16px' }}>
                      📊 Body Composition
                    </h3>
                    {/* Turn 13 — real profile values only. The old block
                        showed invented literals for everyone (72.4 kg,
                        14.2% fat, 58.8 kg muscle, visceral fat Level 5,
                        BMR 1,842 kcal). Unset fields show '–', and BMR is
                        Mifflin-St Jeor — the same formula as the coach. */}
                    {[
                      { label:'Body Weight',   val: userProfile?.weight != null ? `${userProfile.weight} kg` : '–', color:'#9DCE2C' },
                      { label:'Body Fat',      val: userProfile?.bodyFat != null ? `${userProfile.bodyFat}%` : '–', color:'#B5E04A' },
                      { label:'Muscle Mass',   val: userProfile?.muscleMass != null ? `${userProfile.muscleMass} kg` : '–', color:'#7B61FF' },
                      { label:'BMR',           val: (() => {
                        if (!userProfile?.weight || !userProfile?.height || !userProfile?.dob) return '–'
                        const age = new Date().getFullYear() - new Date(userProfile.dob).getFullYear()
                        const bmr = mifflinBmr({ gender: userProfile.gender, age, heightCm: userProfile.height, weightKg: userProfile.weight })
                        return bmr == null ? '–' : `${bmr.toLocaleString('en-GB')} kcal`
                      })(), color:'#7AA81E' },
                    ].map(s => (
                      <div key={s.label} style={{
                        display:'flex', justifyContent:'space-between',
                        alignItems:'center', padding:'10px 0',
                        borderBottom:'1px solid var(--border)'
                      }}>
                        <div>
                          <div style={{ color:'var(--text-faint)', fontSize:'0.82rem' }}>{s.label}</div>
                          <div style={{ color: s.color, fontWeight:700, fontSize:'0.95rem' }}>{s.val}</div>
                        </div>
                        <div style={{
                          background:'var(--border)',
                          border:'1px solid var(--border)',
                          borderRadius:'99px', padding:'3px 10px',
                          color:'var(--text-muted)',
                          fontSize:'0.72rem', fontWeight:700
                        }}>From your profile</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Workout frequency heatmap */}
                <div style={{ ...card, padding:'28px' }}>
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'20px' }}>
                    📅 Training Frequency — Last 12 Weeks
                  </h3>
                  {myWorkouts.length === 0 && (
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem', textAlign:'center', padding:'12px', gridColumn:'1 / -1' }}>
                      No workouts logged yet — finish a workout and it will appear here 💪
                    </div>
                  )}
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(12,1fr)', gap:'8px' }}>
                    {heatmapGrid.map((week, wi) => (
                      <div key={wi}>
                        <div style={{ color:'#4B5563', fontSize:'0.65rem', marginBottom:'6px', textAlign:'center' }}>W{wi+1}</div>
                        <div style={{ display:'flex', flexDirection:'column', gap:'4px' }}>
                          {week.map((cell, di) => {
                            const intensity = Math.min(1, cell.sessions / 2)
                            return (
                              <motion.div
                                key={di}
                                initial={{ opacity:0, scale:0 }}
                                animate={{ opacity:1, scale:1 }}
                                transition={{ delay:(wi*7+di)*0.005 }}
                                title={cell.future ? cell.label : (cell.trained ? `${cell.label}: ${cell.sessions} workout${cell.sessions === 1 ? '' : 's'}` : `${cell.label}: Rest`)}
                                style={{
                                  width:'100%', aspectRatio:'1',
                                  borderRadius:'4px',
                                  background: cell.future ? 'transparent'
                                    : !cell.trained ? 'var(--border)'
                                    : intensity >= 1 ? 'rgba(157, 206, 44,0.85)'
                                    : intensity > 0.4 ? 'rgba(157, 206, 44,0.5)'
                                    : 'rgba(157, 206, 44,0.22)',
                                  border: cell.future ? '1px dashed var(--border)' : 'none',
                                  cursor:'pointer',
                                  boxShadow: intensity >= 1 ? '0 0 6px rgba(157, 206, 44,0.4)' : 'none'
                                }}
                              />
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:'8px', marginTop:'14px' }}>
                    <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>Less</span>
                    {['var(--border)','rgba(157, 206, 44,0.2)','rgba(157, 206, 44,0.45)','rgba(157, 206, 44,0.8)'].map((bg,i) => (
                      <div key={i} style={{ width:'14px', height:'14px', borderRadius:'3px', background:bg }}/>
                    ))}
                    <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>More</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ═══ WORKOUT DETAIL MODAL ═══ */}
        <AnimatePresence>
          {selected && (
            <motion.div
              initial={{ opacity:0 }}
              animate={{ opacity:1 }}
              exit={{ opacity:0 }}
              style={{
                position:'fixed', inset:0, zIndex:200,
                background:'var(--shadow-color)',
                backdropFilter:'blur(16px)',
                display:'flex', alignItems:'center',
                justifyContent:'center', padding:'20px'
              }}
              onClick={e => e.target===e.currentTarget && setSelected(null)}
            >
              <motion.div
                initial={{ scale:0.8, opacity:0, y:60 }}
                animate={{ scale:1, opacity:1, y:0 }}
                exit={{ scale:0.8, opacity:0, y:60 }}
                transition={{ type:'spring', stiffness:280, damping:24 }}
                style={{
                  width:'100%', maxWidth:'780px',
                  maxHeight:'90vh', overflowY:'auto',
                  background:'rgba(10,10,18,0.99)',
                  backdropFilter:'blur(60px)',
                  border:`1px solid ${selected.color}35`,
                  borderRadius:'32px',
                  boxShadow:`0 60px 120px var(--shadow-color), 0 0 100px ${selected.glow}`,
                }}
              >
                <div style={{ height:'4px', background:`linear-gradient(90deg,${selected.color},${selected.color}60,transparent)`, borderRadius:'32px 32px 0 0' }}/>

                <div style={{ padding:'36px' }}>
                  {/* Header */}
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'28px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'18px' }}>
                      <motion.div
                        animate={{ rotate:[0,12,-12,0] }}
                        transition={{ duration:3, repeat:Infinity }}
                        style={{ fontSize:'4.5rem', filter:`drop-shadow(0 0 24px ${selected.color})` }}
                      >{selected.emoji}</motion.div>
                      <div>
                        <h2 style={{
                          fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1.8rem', color: 'var(--text-primary)',
                          margin:0, marginBottom:'8px', fontWeight:800
                        }}>{selected.name}</h2>
                        <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.88rem', maxWidth:'400px' }}>
                          {selected.description}
                        </p>
                        <div style={{ display:'flex', gap:'8px', marginTop:'10px', flexWrap:'wrap' }}>
                          <span style={{
                            background:`${selected.color}15`, border:`1px solid ${selected.color}30`,
                            borderRadius:'99px', padding:'3px 12px',
                            color:selected.color, fontSize:'0.75rem', fontWeight:700
                          }}>{selected.category}</span>
                          <span style={{
                            background:'var(--border)', borderRadius:'99px', padding:'3px 12px',
                            color:'var(--text-muted)', fontSize:'0.75rem'
                          }}>{selected.difficulty}</span>
                          <span style={{
                            background:'var(--border)', borderRadius:'99px', padding:'3px 12px',
                            color:'var(--text-muted)', fontSize:'0.75rem'
                          }}>🏃 {selected.equipment}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelected(null)}
                      style={{
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'50%', width:'40px', height:'40px',
                        color:'var(--text-muted)', cursor:'pointer', fontSize:'1.1rem',
                        display:'flex', alignItems:'center', justifyContent:'center',
                        flexShrink:0
                      }}>✕</button>
                  </div>

                  {/* Stats */}
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(5,1fr)', gap:'12px', marginBottom:'32px' }}>
                    {[
                      { label:'Duration',  val:selected.duration,         unit:'min',     color:selected.color, icon:'⏱' },
                      { label:'Calories (est.)',  val:kcalFor(selected),   unit:'kcal',    color:'#7AA81E',       icon:'🔥' },
                      { label:'Exercises', val:selected.exercises.length, unit:'moves',   color:'#7B61FF',       icon:'💪' },
                      { label:'Sets',      val:selected.exercises.reduce((a,e)=>a+e.sets,0), unit:'total', color:'#B5E04A', icon:'🔄' },
                      { label:'Muscles',   val:selected.muscles.length,   unit:'groups',  color:'#FFD700',       icon:'🎯' },
                    ].map(s => (
                      <div key={s.label} style={{
                        background:`${s.color}08`,
                        border:`1px solid ${s.color}20`,
                        borderRadius:'16px', padding:'16px 12px',
                        textAlign:'center'
                      }}>
                        <div style={{ fontSize:'1.3rem', marginBottom:'6px' }}>{s.icon}</div>
                        <div style={{
                          color:s.color, fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1.4rem', fontWeight:800
                        }}>{s.val}<span style={{ fontSize:'0.7rem', fontWeight:400 }}> {s.unit}</span></div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginTop:'2px' }}>{s.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Muscles targeted */}
                  <div style={{ marginBottom:'24px' }}>
                    <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:'10px' }}>
                      MUSCLES TARGETED
                    </div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:'8px' }}>
                      {selected.muscles.map(m => (
                        <span key={m} style={{
                          background:`${selected.color}12`,
                          border:`1px solid ${selected.color}30`,
                          borderRadius:'99px', padding:'5px 14px',
                          color:selected.color, fontSize:'0.8rem', fontWeight:600
                        }}>{m}</span>
                      ))}
                    </div>
                  </div>

                  {/* Exercise plan */}
                  <h3 style={{ fontFamily:"'Clash Display',sans-serif", color: 'var(--text-primary)', fontSize:'1.1rem', marginBottom:'16px', fontWeight:700 }}>
                    📋 Complete Exercise Plan
                  </h3>
                  {selected.exercises.map((ex, i) => (
                    <motion.div
                      key={ex.name}
                      initial={{ opacity:0, x:-20 }}
                      animate={{ opacity:1, x:0 }}
                      transition={{ delay:i*0.05 }}
                      style={{
                        display:'flex', alignItems:'center',
                        gap:'14px', padding:'14px 18px', marginBottom:'8px',
                        background:'var(--border)',
                        borderRadius:'14px',
                        border:'1px solid var(--border)',
                        cursor:'pointer',
                        transition:'all 0.2s'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background='var(--border)'}
                      onMouseLeave={e => e.currentTarget.style.background='var(--border)'}
                    >
                      <div style={{
                        width:'32px', height:'32px', borderRadius:'50%',
                        background:`${selected.color}18`,
                        border:`1px solid ${selected.color}35`,
                        display:'flex', alignItems:'center',
                        justifyContent:'center', color:selected.color,
                        fontWeight:800, fontSize:'0.78rem', flexShrink:0
                      }}>{i+1}</div>
                      <span style={{ fontSize:'1.4rem', flexShrink:0 }}>{ex.emoji}</span>
                      <div style={{ flex:1 }}>
                        <div style={{ color:'var(--text-primary)', fontSize:'0.9rem', fontWeight:600 }}>{ex.name}</div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>{ex.muscle} · 💡 {ex.tip}</div>
                        {(() => {
                          const w = detailWeights[i]
                          const reps = parseReps(ex.reps)
                          const oneRM = epley1RM(w, reps)
                          return (
                            <div style={{ display:'flex', alignItems:'center', gap:'6px', marginTop:'6px' }}>
                              <input type="number" min="0" step="0.5" placeholder="Your kg" aria-label={`${ex.name} working weight in kg`}
                                value={w || ''} onChange={e => setDetailWeights(p => ({ ...p, [i]: e.target.value }))}
                                style={{
                                  width:'76px', background:'var(--shadow-color)',
                                  border:'1px solid var(--border)', borderRadius:'8px',
                                  padding:'3px 8px', color:'var(--text-primary)', fontSize:'0.72rem', outline:'none',
                                  fontVariantNumeric:'tabular-nums'
                                }} />
                              {oneRM != null ? (
                                <span style={{ color:'#7AA81E', fontSize:'0.72rem', fontWeight:700, fontVariantNumeric:'tabular-nums' }}>
                                  est. 1RM {oneRM} kg{reps ? ` @ ${reps} reps` : ''}
                                </span>
                              ) : (
                                <span style={{ color:'#4B5563', fontSize:'0.68rem' }}>Enter weight for 1RM estimate</span>
                              )}
                            </div>
                          )
                        })()}
                      </div>
                      <div style={{ display:'flex', gap:'20px', textAlign:'center', flexShrink:0 }}>
                        {[
                          { label:'Sets', val:ex.sets, color:selected.color },
                          { label:'Reps', val:ex.reps, color: 'var(--text-primary)' },
                          { label:'Rest', val:`${ex.rest}s`, color:'#B5E04A' },
                        ].map(s => (
                          <div key={s.label}>
                            <div style={{ color:s.color, fontWeight:700, fontSize:'0.88rem' }}>{s.val}</div>
                            <div style={{ color:'#4B5563', fontSize:'0.65rem' }}>{s.label}</div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ))}

                  {/* Turn 20 — ability screening: workouts with advanced
                      moves name them and need a second tap to start. */}
                  {selected.advancedMoves?.length > 0 && (
                    <div style={{ marginTop:'16px', padding:'12px 14px', borderRadius:'12px', background:'rgba(255,176,32,0.08)', border:'1px solid rgba(255,176,32,0.35)', fontSize:'0.85rem', color:'var(--text-primary)' }}>
                      ⚠️ <b>Advanced moves inside:</b> {selected.advancedMoves.join(', ')}. These need experience and safe technique — only start if you can already do them safely, and skip any move you can&apos;t.
                    </div>
                  )}
                  {/* CTAs */}
                  <div style={{ display:'flex', gap:'12px', marginTop:'28px' }}>
                    <motion.button
                      whileHover={{ scale:1.03, boxShadow:`0 12px 40px ${selected.glow}` }}
                      whileTap={{ scale:0.97 }}
                      onClick={() => {
                        if (selected.advancedMoves?.length && !startArmed) { setStartArmed(true); return }
                        setStartArmed(false); startWorkout(selected)
                      }}
                      style={{
                        flex:1, padding:'16px',
                        background:`linear-gradient(135deg,${selected.color},${selected.color}80)`,
                        border:'none', borderRadius:'16px',
                        color:'#000', fontWeight:900, cursor:'pointer',
                        fontSize:'1rem', fontFamily:"'Clash Display',sans-serif",
                        letterSpacing:'0.02em',
                        boxShadow:`0 4px 24px ${selected.glow}` 
                      }}>{selected.advancedMoves?.length && !startArmed ? '⚠️ Advanced moves — tap again if you can do them safely' : '🚀 Start Workout'}</motion.button>

                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ═══ PR CELEBRATION BANNER ═══ */}
        <AnimatePresence>
          {prCelebration.length > 0 && (
            <div style={{
              position:'fixed', top:'20px', left:0, right:0, zIndex:400,
              display:'flex', justifyContent:'center', pointerEvents:'none',
              padding:'0 16px', boxSizing:'border-box'
            }}>
            <motion.div
              initial={{ opacity:0, y:-60, scale:0.9 }}
              animate={{ opacity:1, y:0, scale:1 }}
              exit={{ opacity:0, y:-60, scale:0.9 }}
              transition={{ type:'spring', stiffness:260, damping:20 }}
              style={{
                maxWidth:'560px', width:'100%', pointerEvents:'auto',
                background:'linear-gradient(135deg, rgba(20,16,10,0.98), rgba(60,40,8,0.98))',
                border:'1px solid rgba(122,168,30,0.55)',
                borderRadius:'20px', padding:'18px 26px',
                boxShadow:'0 0 60px rgba(122,168,30,0.45), 0 20px 60px var(--shadow-color)',
                textAlign:'center'
              }}
            >
              <div style={{ fontSize:'2rem', marginBottom:'6px' }}>🎉</div>
              <div style={{
                fontFamily:"'Clash Display',sans-serif", color:'#7AA81E',
                fontSize:'1.2rem', fontWeight:800, marginBottom:'8px'
              }}>New PR{prCelebration.length > 1 ? 's' : ''}!</div>
              {prCelebration.map(pr => (
                <div key={pr.name} style={{ color:'var(--text-primary)', fontSize:'0.88rem', marginBottom:'4px' }}>
                  <strong>{pr.name}</strong> — <span style={{ color:'#7AA81E', fontWeight:700, fontVariantNumeric:'tabular-nums' }}>
                    {pr.oneRM} kg est. 1RM
                  </span>
                  <span style={{ color:'var(--text-muted)', fontSize:'0.78rem' }}>
                    {' '}({pr.weight} kg × {pr.reps}{pr.prev ? `, prev ${pr.prev} kg` : ', first logged'})
                  </span>
                </div>
              ))}
              <button
                onClick={() => setPrCelebration([])}
                style={{
                  marginTop:'12px', background:'rgba(122,168,30,0.15)',
                  border:'1px solid rgba(122,168,30,0.4)', borderRadius:'99px',
                  padding:'8px 24px', color:'#7AA81E', cursor:'pointer',
                  fontSize:'0.82rem', fontWeight:700
                }}>Keep Going 💪</button>
            </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ═══ PLATE CALCULATOR MODAL ═══ */}
        <AnimatePresence>
          {showPlateCalc && (() => {
            const target = Number(plateTarget)
            const bar = Number(plateBar)
            const { plates, remainder } = calcPlates(target, bar)
            const valid = Number.isFinite(target) && target > 0 && Number.isFinite(bar) && bar >= 0
            const tooLight = valid && target < bar
            return (
              <motion.div
                initial={{ opacity:0 }}
                animate={{ opacity:1 }}
                exit={{ opacity:0 }}
                style={{
                  position:'fixed', inset:0, zIndex:300,
                  background:'var(--shadow-color)',
                  backdropFilter:'blur(16px)',
                  display:'flex', alignItems:'center', justifyContent:'center', padding:'20px'
                }}
                onClick={e => e.target === e.currentTarget && setShowPlateCalc(false)}
              >
                <motion.div
                  initial={{ scale:0.85, opacity:0, y:40 }}
                  animate={{ scale:1, opacity:1, y:0 }}
                  exit={{ scale:0.85, opacity:0, y:40 }}
                  transition={{ type:'spring', stiffness:280, damping:24 }}
                  style={{
                    width:'100%', maxWidth:'560px',
                    background:'rgba(10,10,18,0.99)',
                    border:'1px solid rgba(122,168,30,0.3)',
                    borderRadius:'28px', padding:'32px',
                    boxShadow:'0 40px 100px var(--shadow-color), 0 0 60px rgba(122,168,30,0.15)'
                  }}
                >
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'20px' }}>
                    <h2 style={{ fontFamily:"'Clash Display',sans-serif", color:'var(--text-primary)', fontSize:'1.4rem', margin:0, fontWeight:800 }}>
                      🏋️ Plate Calculator
                    </h2>
                    <button onClick={() => setShowPlateCalc(false)} style={{
                      background:'var(--border)', border:'1px solid var(--border)',
                      borderRadius:'50%', width:'36px', height:'36px',
                      color:'var(--text-muted)', cursor:'pointer', fontSize:'1rem'
                    }}>✕</button>
                  </div>

                  <div style={{ display:'flex', gap:'12px', marginBottom:'24px', flexWrap:'wrap' }}>
                    {[
                      { label:'Target weight (kg)', val:plateTarget, set:setPlateTarget },
                      { label:'Bar weight (kg)', val:plateBar, set:setPlateBar },
                    ].map(f => (
                      <div key={f.label} style={{ flex:1, minWidth:'140px' }}>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'6px' }}>
                          {f.label}
                        </div>
                        <input type="number" min="0" step="0.5" value={f.val}
                          onChange={e => f.set(e.target.value)}
                          style={{
                            width:'100%', boxSizing:'border-box',
                            background:'var(--shadow-color)', border:'1px solid var(--border)',
                            borderRadius:'12px', padding:'12px 14px',
                            color:'var(--text-primary)', fontSize:'1.05rem', outline:'none',
                            fontFamily:"'Clash Display',sans-serif", fontVariantNumeric:'tabular-nums'
                          }} />
                      </div>
                    ))}
                  </div>

                  {!valid ? (
                    <div style={{ color:'#FF6B6B', fontSize:'0.85rem', textAlign:'center', padding:'20px' }}>
                      Enter a valid target weight.
                    </div>
                  ) : tooLight ? (
                    <div style={{ color:'#FF6B6B', fontSize:'0.85rem', textAlign:'center', padding:'20px' }}>
                      Target is lighter than the bar — use dumbbells or just the bar ({bar} kg).
                    </div>
                  ) : (
                    <>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.75rem', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.05em', marginBottom:'12px', textAlign:'center' }}>
                        Load per side · {(target - bar) / 2} kg
                      </div>
                      {/* Bar visualisation */}
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'3px', marginBottom:'8px', minHeight:'120px' }}>
                        {plates.map((p, i) => (
                          <motion.div
                            key={i}
                            initial={{ scaleY:0 }}
                            animate={{ scaleY:1 }}
                            transition={{ delay:i*0.05, type:'spring', stiffness:300, damping:20 }}
                            title={`${p.kg} kg`}
                            style={{
                              width: p.kg >= 10 ? '26px' : p.kg >= 5 ? '20px' : '14px',
                              height: `${60 + p.kg * 2.4}px`,
                              maxHeight:'120px',
                              background:`linear-gradient(180deg, ${p.color}, ${p.color}88)`,
                              border:'1px solid rgba(255,255,255,0.25)',
                              borderRadius:'6px',
                              display:'flex', alignItems:'flex-start', justifyContent:'center',
                              boxShadow:`0 0 12px ${p.color}44`
                            }}
                          >
                            <span style={{
                              writingMode:'vertical-rl', color: p.kg === 5 ? '#111' : '#fff',
                              fontSize:'0.6rem', fontWeight:800, marginTop:'6px',
                              fontVariantNumeric:'tabular-nums'
                            }}>{p.kg}</span>
                          </motion.div>
                        ))}
                        {/* bar sleeve */}
                        <div style={{
                          width:'70px', height:'14px', borderRadius:'7px',
                          background:'linear-gradient(180deg,#9CA3AF,#4B5563)',
                          marginLeft:'4px'
                        }} />
                      </div>
                      {/* Plate list */}
                      <div style={{ display:'flex', flexWrap:'wrap', gap:'8px', justifyContent:'center', marginTop:'16px' }}>
                        {plates.length === 0 && (
                          <span style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>Just the bar — no plates needed.</span>
                        )}
                        {[...new Set(plates.map(p => p.kg))].map(kg => {
                          const count = plates.filter(p => p.kg === kg).length
                          return (
                            <span key={kg} style={{
                              background:'var(--border)', border:'1px solid var(--border)',
                              borderRadius:'99px', padding:'5px 14px',
                              color:'var(--text-primary)', fontSize:'0.8rem', fontWeight:600,
                              fontVariantNumeric:'tabular-nums'
                            }}>{count} × {kg} kg</span>
                          )
                        })}
                      </div>
                      {remainder > 0.001 && (
                        <div style={{ color:'#FFD700', fontSize:'0.8rem', textAlign:'center', marginTop:'12px' }}>
                          ⚠️ {remainder} kg per side can't be made with standard plates — add fractional plates or adjust target.
                        </div>
                      )}
                    </>
                  )}
                </motion.div>
              </motion.div>
            )
          })()}
        </AnimatePresence>
      </div>

  )
}
