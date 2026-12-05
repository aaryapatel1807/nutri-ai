'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion'
import api, { ml } from '../../lib/api'
import { FOODS } from '../../lib/foods-db'
import { nextIdempotencyKey, isAlreadyDeletedError } from '../../lib/meal-sync'

// Recipes whose dish exists in the food database use the database's macros
// (one serving = the database serving), so the same dish never shows two
// different calorie counts in different parts of the app.
const normName = n => (n || '').toLowerCase().replace(/\s*\([^)]*\)\s*/g, '').trim()
const DB_BY_NAME = new Map(FOODS.map(f => [normName(f.name), f]))
const withDbMacros = r => {
  const db = DB_BY_NAME.get(normName(r.name))
  if (!db) return r
  return { ...r, calories: db.kcal, protein: db.p, carbs: db.c, fat: db.f, dbServing: db.serving }
}
import useIsMobile from '../../lib/useIsMobile'
import ScenicBackdrop from '@/components/shared/ScenicBackdrop'

const RECIPES_RAW = [
  {
    id:1, name:'Paneer Butter Masala', image:'/images/recipes/paneer-butter-masala.webp', emoji:'🧀', time:30, calories:380,
    protein:16, carbs:14, fat:28, difficulty:'Medium', cuisine:'Indian',
    tags:['Vegetarian','High Protein','Gluten Free'],
    color:'#FF6B5E', glow:'rgba(255,107,94,0.3)',
    ingredients:['200g Paneer','2 Tomatoes','1 Onion','50ml Cream','Butter','Spices'],
    steps:['Sauté onions until golden','Add tomato puree and spices','Add paneer cubes','Finish with cream']
  },
  {
    id:2, name:'Grilled Chicken Bowl', image:'/images/recipes/grilled-chicken-bowl.webp', emoji:'🍗', time:25, calories:380,
    protein:42, carbs:22, fat:12, difficulty:'Easy', cuisine:'Western',
    tags:['High Protein','Low Carb','Keto'],
    color:'#FFB020', glow:'rgba(255,176,32,0.3)',
    ingredients:['200g Chicken','Brown Rice','Broccoli','Olive Oil','Garlic','Lemon'],
    steps:['Marinate chicken 30 mins','Grill 6 mins each side','Steam broccoli','Assemble bowl']
  },
  {
    id:3, name:'Quinoa Power Bowl', image:'/images/recipes/quinoa-power-bowl.webp', emoji:'🥗', time:20, calories:340,
    protein:14, carbs:48, fat:11, difficulty:'Easy', cuisine:'Healthy',
    tags:['Vegan','High Fiber','Antioxidants'],
    color:'#7B61FF', glow:'rgba(123,97,255,0.3)',
    ingredients:['1 cup Quinoa','Chickpeas','Spinach','Cherry Tomatoes','Tahini','Lemon'],
    steps:['Cook quinoa 15 mins','Roast chickpeas','Prepare tahini dressing','Assemble and serve']
  },
  {
    id:4, name:'Dal Tadka', image:'/images/recipes/dal-tadka.webp', emoji:'🍲', time:35, calories:180,
    protein:9, carbs:24, fat:6, difficulty:'Easy', cuisine:'Indian',
    tags:['Vegan','High Fiber','Budget'],
    color:'#FFD700', glow:'rgba(255,215,0,0.3)',
    ingredients:['1 cup Yellow Dal','Tomatoes','Onion','Ghee','Cumin','Turmeric'],
    steps:['Pressure cook dal','Prepare tadka','Combine and simmer','Garnish with coriander']
  },
  {
    id:5, name:'Salmon Teriyaki', image:'/images/recipes/salmon-teriyaki.webp', emoji:'🐟', time:20, calories:310,
    protein:35, carbs:18, fat:10, difficulty:'Medium', cuisine:'Japanese',
    tags:['Omega-3','High Protein','Heart Healthy'],
    color:'#22D3EE', glow:'rgba(34,211,238,0.3)',
    ingredients:['180g Salmon','Teriyaki Sauce','Sesame Seeds','Spring Onion','Ginger','Rice'],
    steps:['Marinate salmon','Pan sear 4 mins each side','Glaze with sauce','Serve with rice']
  },
  {
    id:6, name:'Avocado Egg Toast', image:'/images/recipes/avocado-egg-toast.webp', emoji:'🥑', time:10, calories:280,
    protein:12, carbs:24, fat:18, difficulty:'Easy', cuisine:'Western',
    tags:['Healthy Fats','Quick','Breakfast'],
    color:'#B5E5F2', glow:'rgba(253,186,116,0.3)',
    ingredients:['2 Eggs','1 Avocado','Sourdough Bread','Cherry Tomatoes','Chili Flakes','Lime'],
    steps:['Toast sourdough','Mash avocado with lime','Poach or fry eggs','Top and season']
  },
]

const RECIPES = RECIPES_RAW.map(withDbMacros)

const FILTERS = ['All','Indian','Western','Japanese','Healthy','Vegan','High Protein','Quick']

export default function RecipeMaker() {
  const isMobile = useIsMobile()
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('All')
  const [selected, setSelected] = useState(null)
  const [ingredients, setIngredients] = useState('')
  const [aiMode, setAiMode] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiResult, setAiResult] = useState(null)
  const [aiNotice, setAiNotice] = useState(null) // 'unavailable' when AI failed and we show a collection pick instead
  const [urlInput, setUrlInput] = useState('')
  const [urlLoading, setUrlLoading] = useState(false)
  const [urlError, setUrlError] = useState('')
  const [hoveredId, setHoveredId] = useState(null)
  const [aiHint, setAiHint] = useState('')
  const [saveState, setSaveState] = useState({}) // recipe key -> 'saving' | 'saved' | error msg
  const [myRecipes, setMyRecipes] = useState([])
  const [myRecipesError, setMyRecipesError] = useState('')
  const [mealPlanMsg, setMealPlanMsg] = useState('')
  // Turn 21 (audit) — in-flight locks for the two meal/recipe mutations
  // on this page (see handleAddToMealPlan / handleDeleteSaved).
  const [mealPlanBusy, setMealPlanBusy] = useState(false)
  const [deletingRecipeIds, setDeletingRecipeIds] = useState(new Set())
  const mealPlanInFlightRef = useRef(false)
  const mealPlanKeyRef = useRef(null)
  const [cookStep, setCookStep] = useState(0) // cooking-mode step index in the detail modal
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const filtered = RECIPES.filter(r => {
    const matchSearch = r.name.toLowerCase().includes(search.toLowerCase())
    const matchFilter = activeFilter === 'All' ||
      r.cuisine === activeFilter ||
      r.tags.includes(activeFilter) ||
      (activeFilter === 'Quick' && r.time <= 20)
    return matchSearch && matchFilter
  })

  const handleMouseMove = (e) => {
    mouseX.set(e.clientX)
    mouseY.set(e.clientY)
  }

  // Real ingredient-match %: share of the recipe's ingredients that mention
  // something the user typed. Returns null when it can't be computed.
  const matchPct = (recipeIngredients, userInput) => {
    const mine = String(userInput || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean)
    const theirs = (recipeIngredients || []).map(i => String(i).toLowerCase())
    if (!mine.length || !theirs.length) return null
    const hits = theirs.filter(ing => mine.some(m => ing.includes(m) || m.includes(ing))).length
    return Math.round((hits / theirs.length) * 100)
  }

  // Best honest fallback: the collection recipe closest to the user's ingredients
  const bestCollectionPick = (userInput) => {
    let best = RECIPES[0], bestScore = -1
    for (const r of RECIPES) {
      const score = matchPct(r.ingredients, userInput) ?? 0
      if (score > bestScore) { bestScore = score; best = r }
    }
    return { ...best, _ai: false, _match: bestScore > 0 ? bestScore : null }
  }

  // Saved recipes (real backend CRUD): load once for the "My recipes" section.
  const loadMyRecipes = async () => {
    try {
      const res = await api.get('/api/recipes')
      setMyRecipes(Array.isArray(res.data) ? res.data : [])
      setMyRecipesError('')
    } catch (e) {
      setMyRecipesError('Could not load your saved recipes.')
    }
  }
  useEffect(() => { loadMyRecipes() }, [])

  // Save any displayed recipe (AI, imported, or collection) to the backend.
  // The Recipe model stores ingredients/instructions as strings.
  const recipeKey = (r) => r._savedId || `${r.name}-${r.time || ''}`
  const handleSaveRecipe = async (r) => {
    const key = recipeKey(r)
    setSaveState(s => ({ ...s, [key]: 'saving' }))
    try {
      const res = await api.post('/api/recipes', {
        title: r.name,
        ingredients: (r.ingredients || []).join('\n'),
        instructions: (r.steps || []).join('\n'),
        calories: r.calories || 0,
        protein: r.protein || 0,
        carbs: r.carbs || 0,
        fat: r.fat || 0,
      })
      setSaveState(s => ({ ...s, [key]: 'saved' }))
      if (res.data?.id) setAiResult(prev => (prev && recipeKey(prev) === key ? { ...prev, _savedId: res.data.id } : prev))
      loadMyRecipes()
    } catch (e) {
      setSaveState(s => ({ ...s, [key]: e.response?.data?.error || 'Save failed — try again.' }))
    }
  }
  const handleDeleteSaved = async (id) => {
    // Turn 21 (audit) — same class as the meal-logger rollback: a repeat
    // delete answers 404, which used to surface as "Could not delete"
    // even though the recipe was already gone. 404 = already deleted.
    if (!id || deletingRecipeIds.has(id)) return
    setDeletingRecipeIds(prev => new Set(prev).add(id))
    try {
      await api.delete(`/api/recipes/${id}`)
      loadMyRecipes()
    } catch (e) {
      if (isAlreadyDeletedError(e)) loadMyRecipes()
      else setMyRecipesError('Could not delete that recipe.')
    } finally {
      setDeletingRecipeIds(prev => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }
  // Log a recipe as today's meal (real backend write, confirmed before UI claims it).
  // Turn 21 (audit) — this POSTed straight to /api/meals with no lock and
  // no idempotency key: the same double-click that duplicated meals in the
  // logger duplicated them here. One in-flight request, one key per recipe
  // (reused only when retrying that same add after a failure).
  const handleAddToMealPlan = async (r) => {
    if (mealPlanInFlightRef.current) return
    mealPlanInFlightRef.current = true
    setMealPlanBusy(true)
    setMealPlanMsg('')
    try {
      const payload = {
        name: r.name, calories: r.calories || 0, protein: r.protein || 0,
        carbs: r.carbs || 0, fat: r.fat || 0, mealType: 'Lunch',
        // Turn 20 — AI recipes are estimates, not food-DB facts.
        source: r._ai ? 'ai-recipe' : 'manual',
      }
      const keyed = nextIdempotencyKey(mealPlanKeyRef.current, JSON.stringify(payload))
      mealPlanKeyRef.current = keyed
      await api.post('/api/meals', payload, { headers: { 'Idempotency-Key': keyed.key } })
      mealPlanKeyRef.current = null
      setMealPlanMsg(`Added “${r.name}” to today's meals.`)
    } catch (e) {
      setMealPlanMsg('Could not add to meals — please try again.')
    } finally {
      mealPlanInFlightRef.current = false
      setMealPlanBusy(false)
    }
  }
  const openRecipe = (r) => { setSelected(r); setAiMode(false); setCookStep(0); setMealPlanMsg('') }

  const handleAIMatch = async () => {
    if (!ingredients.trim()) { setAiHint('Type at least one ingredient first.'); return }
    setAiHint('')
    setAiLoading(true)
    setAiResult(null)
    try {
      // Agreed contract: { recipes: [...] }. 30s timeout on both sides.
      const res = await ml.recipe({
        ingredients: ingredients.split(',').map(i => i.trim()),
        dietary_preferences: [], // could be pulled from user profile
        meal_type: 'any'
      }, { timeout: 30000 })

      const first = res.data?.recipes?.[0]
      if (first && first.name) {
        setAiResult({
          id: 'ai-' + Date.now(),
          name: first.name,
          emoji: '✨',
          time: first.readyInMinutes || 30,
          calories: first.calories || 0,
          protein: first.protein || 0,
          carbs: first.carbs || 0,
          fat: first.fat || 0,
          difficulty: 'Medium',
          cuisine: 'AI Personalized',
          tags: (first.tags && first.tags.length) ? first.tags : ['AI Generated'],
          color: '#7B61FF',
          glow: 'rgba(123, 97, 255,0.3)',
          ingredients: first.ingredients || [],
          steps: first.instructions || [],
          _ai: true,
          _match: matchPct(first.ingredients, ingredients)
        })
        setAiNotice(null)
      } else {
        // Empty AI result — show the closest collection recipe, labelled honestly
        setAiResult(bestCollectionPick(ingredients))
        setAiNotice('unavailable')
      }
    } catch (err) {
      console.error('AI Match error:', err)
      setAiResult(bestCollectionPick(ingredients))
      setAiNotice(err.code === 'ECONNABORTED' ? 'timeout' : 'unavailable')
    } finally {
      setAiLoading(false)
    }
  }

  // Import a recipe from a web URL: the backend fetches the page and the AI
  // extracts ingredients, steps and nutrition. The result reuses the same
  // result card UI as the AI ingredient matcher below.
  const handleUrlImport = async () => {
    if (!urlInput.trim()) return
    setUrlLoading(true)
    setUrlError('')
    setAiResult(null)
    try {
      const res = await api.post('/api/recipes/import', { url: urlInput.trim() })
      const r = res.data
      setAiResult({
        id: 'url-' + Date.now(),
        name: r.title || 'Imported Recipe',
        emoji: '🌐',
        time: 30,
        calories: r.calories || 0,
        protein: r.protein || 0,
        carbs: r.carbs || 0,
        fat: r.fat || 0,
        difficulty: 'Imported',
        cuisine: 'Web Import',
        tags: ['Imported', 'From URL'],
        color: '#7B61FF',
        glow: 'rgba(123, 97, 255,0.3)',
        ingredients: r.ingredients || [],
        steps: r.instructions || [],
        _ai: false,
        _imported: true,
        _match: null,
      })
      setAiNotice(null)
    } catch (err) {
      setUrlError(err.response?.data?.error || 'Could not import that recipe URL.')
    } finally {
      setUrlLoading(false)
    }
  }

  const card = (glowColor = 'rgba(123, 97, 255,0.1)') => ({
    background: 'var(--glass-bg)',
    backdropFilter: 'blur(26px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(26px) saturate(1.6)',
    border: '1px solid var(--glass-border)',
    borderRadius: '24px',
    boxShadow: `0 8px 40px var(--shadow-color), 0 0 0 1px var(--border)`,
    overflow: 'hidden',
  })

  return (
      <div style={{ width:'100%', position:'relative', zIndex:1 }} onMouseMove={handleMouseMove}>
      <ScenicBackdrop />

        {/* AMBIENT GLOW BG */}
        <div style={{
          position:'fixed', inset:0, pointerEvents:'none', zIndex:0,
          background:`
            radial-gradient(600px circle at 20% 30%, rgba(123, 97, 255,0.04) 0%, transparent 60%),
            radial-gradient(400px circle at 80% 70%, rgba(123,97,255,0.04) 0%, transparent 60%)
          `
        }}/>

        <div style={{ position:'relative', zIndex:1 }}>

          {/* HEADER */}
          <motion.div
            initial={{ opacity:0, y:-20 }}
            animate={{ opacity:1, y:0 }}
            style={{ marginBottom:'32px' }}
          >
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:'16px' }}>
              <div>
                <h1 style={{
                  fontFamily:"'Clash Display',sans-serif",
                  fontSize:'2.2rem', fontWeight:800,
                  margin:0, marginBottom:'6px',
                  background:'linear-gradient(135deg, var(--text-primary) 0%, #7B61FF 100%)',
                  WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent'
                }}>
                  Recipe Intelligence 👨‍🍳
                </h1>
                <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.9rem' }}>
                  AI-powered recipe matching from your ingredients
                </p>
              </div>
              <motion.button
                whileHover={{ scale:1.05, boxShadow:'0 0 30px rgba(123, 97, 255,0.4)' }}
                whileTap={{ scale:0.95 }}
                onClick={() => setAiMode(!aiMode)}
                style={{
                  padding:'12px 24px',
                  background: aiMode
                    ? 'linear-gradient(135deg,#7B61FF,#22D3EE)'
                    : 'rgba(123, 97, 255,0.1)',
                  border:'1px solid rgba(123, 97, 255,0.4)',
                  borderRadius:'14px',
                  color: aiMode ? '#000' : '#7B61FF',
                  fontWeight:700, cursor:'pointer',
                  fontSize:'0.9rem', fontFamily:"'Satoshi',sans-serif",
                  display:'flex', alignItems:'center', gap:'8px',
                  transition:'all 0.3s'
                }}>
                🤖 {aiMode ? 'Browse Recipes' : 'AI Match Mode'}
              </motion.button>
            </div>
          </motion.div>

          <AnimatePresence mode="wait">
            {aiMode ? (
              /* AI INGREDIENT MATCHER */
              <motion.div
                key="ai"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* IMPORT FROM URL */}
                <div style={{
                  ...card(),
                  padding:'24px',
                  marginBottom:'24px',
                  border:'1px solid rgba(123, 97, 255,0.15)',
                }}>
                  <div style={{ display:'flex', alignItems:'center', gap:'12px', marginBottom:'14px' }}>
                    <span style={{ fontSize:'1.6rem' }}>🔗</span>
                    <div>
                      <div style={{
                        fontFamily:"'Clash Display',sans-serif",
                        color:'var(--text-primary)', fontSize:'1rem', fontWeight:700
                      }}>Import from URL</div>
                      <div style={{ color:'var(--text-muted)', fontSize:'0.78rem' }}>
                        Paste a recipe link and AI extracts the full recipe
                      </div>
                    </div>
                  </div>
                  <div style={{ display:'flex', gap:'10px', flexWrap:'wrap' }}>
                    <input
                      placeholder="https://example.com/best-dal-recipe"
                      value={urlInput}
                      onChange={e => setUrlInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleUrlImport()}
                      style={{
                        flex:1, minWidth:'220px',
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'12px', padding:'12px 16px',
                        color:'var(--text-primary)', fontSize:'0.9rem',
                        outline:'none', fontFamily:"'Satoshi',sans-serif"
                      }}
                    />
                    <motion.button
                      whileHover={{ scale:1.03 }}
                      whileTap={{ scale:0.97 }}
                      onClick={handleUrlImport}
                      disabled={urlLoading || !urlInput.trim()}
                      style={{
                        padding:'12px 24px',
                        background:'linear-gradient(135deg,#7B61FF,#22D3EE)',
                        border:'none', borderRadius:'12px',
                        color:'#000', fontWeight:700, cursor:'pointer',
                        fontSize:'0.9rem', fontFamily:"'Satoshi',sans-serif",
                        opacity: urlInput.trim() ? 1 : 0.5
                      }}>
                      {urlLoading ? 'Importing…' : '📥 Import'}
                    </motion.button>
                  </div>
                  {urlError && (
                    <div style={{
                      marginTop:'12px', padding:'10px 14px',
                      background:'rgba(91,61,240,0.08)',
                      border:'1px solid rgba(91,61,240,0.3)',
                      borderRadius:'12px', color:'#5B3DF0', fontSize:'0.82rem'
                    }}>{urlError}</div>
                  )}
                </div>

                <div style={{
                  ...card(),
                  padding:'40px',
                  marginBottom:'24px',
                  background:'linear-gradient(135deg, var(--bg-card), rgba(123, 97, 255,0.03))',
                  border:'1px solid rgba(123, 97, 255,0.15)',
                }}>
                  {/* Animated orbs */}
                  <div style={{ position:'relative' }}>
                    <div style={{
                      position:'absolute', top:'-20px', right:'-20px',
                      width:'200px', height:'200px', borderRadius:'50%',
                      background:'radial-gradient(circle, rgba(123, 97, 255,0.08) 0%, transparent 70%)',
                      pointerEvents:'none'
                    }}/>
                    <div style={{
                      position:'absolute', bottom:'-40px', left:'30%',
                      width:'150px', height:'150px', borderRadius:'50%',
                      background:'radial-gradient(circle, rgba(123,97,255,0.08) 0%, transparent 70%)',
                      pointerEvents:'none'
                    }}/>

                    <div style={{ textAlign:'center', marginBottom:'32px' }}>
                      <motion.div
                        animate={{ rotate:[0,5,-5,0], scale:[1,1.05,1] }}
                        transition={{ duration:4, repeat:Infinity }}
                        style={{ fontSize:'4rem', marginBottom:'12px' }}
                      >🧠</motion.div>
                      <h2 style={{
                        fontFamily:"'Clash Display',sans-serif",
                        fontSize:'1.6rem', color: 'var(--text-primary)', margin:0, marginBottom:'8px'
                      }}>What's in your kitchen?</h2>
                      <p style={{ color:'var(--text-muted)', margin:0, fontSize:'0.9rem' }}>
                        Type your available ingredients and AI finds the perfect recipe
                      </p>
                    </div>

                    <div style={{ width:'100%', margin:'0' }}>
                      <div style={{ position:'relative', marginBottom:'16px' }}>
                        <textarea
                          placeholder="e.g. paneer, tomatoes, onion, garlic, cream..."
                          value={ingredients}
                          onChange={e => setIngredients(e.target.value)}
                          rows={3}
                          style={{
                            width:'100%', boxSizing:'border-box',
                            background:'var(--border)',
                            border:'1px solid rgba(123, 97, 255,0.2)',
                            borderRadius:'16px', padding:'16px 20px',
                            color:'var(--text-primary)', fontSize:'0.95rem',
                            outline:'none', resize:'none',
                            fontFamily:"'Satoshi',sans-serif",
                            lineHeight:1.6,
                            boxShadow:'inset 0 0 20px var(--shadow-color)'
                          }}
                        />
                        <div style={{
                          position:'absolute', bottom:'12px', right:'12px',
                          color:'#374151', fontSize:'0.75rem'
                        }}>{ingredients.length} chars</div>
                      </div>

                      {/* Quick tags */}
                      <div style={{ display:'flex', flexWrap:'wrap', gap:'8px', marginBottom:'20px' }}>
                        {['paneer','chicken','dal','rice','eggs','spinach','tomatoes'].map(ing => (
                          <motion.button
                            key={ing}
                            whileHover={{ scale:1.05 }}
                            whileTap={{ scale:0.95 }}
                            onClick={() => setIngredients(p => p ? `${p}, ${ing}` : ing)}
                            style={{
                              background:'var(--border)',
                              border:'1px solid var(--border)',
                              borderRadius:'99px', padding:'5px 14px',
                              color:'var(--text-muted)', cursor:'pointer',
                              fontSize:'0.8rem',
                              fontFamily:"'Satoshi',sans-serif"
                            }}>+ {ing}</motion.button>
                        ))}
                      </div>

                      <motion.button
                        whileHover={{ scale:1.02, boxShadow:'0 8px 40px rgba(123, 97, 255,0.4)' }}
                        whileTap={{ scale:0.98 }}
                        onClick={handleAIMatch}
                        disabled={aiLoading || !ingredients.trim()}
                        style={{
                          width:'100%', padding:'16px',
                          background:'linear-gradient(135deg,#7B61FF,#22D3EE)',
                          border:'none', borderRadius:'16px',
                          color:'#000', fontWeight:800,
                          fontSize:'1rem', cursor:'pointer',
                          fontFamily:"'Clash Display',sans-serif",
                          letterSpacing:'0.02em',
                          opacity: ingredients.trim() ? 1 : 0.5,
                          transition:'all 0.3s'
                        }}>
                        {aiLoading ? (
                          <motion.span
                            animate={{ opacity:[1,0.5,1] }}
                            transition={{ duration:1, repeat:Infinity }}
                          >🧠 Analyzing ingredients...</motion.span>
                        ) : '✨ Find My Recipe'}
                      </motion.button>
                      {aiHint && (
                        <div style={{ color:'#FFB020', fontSize:'0.82rem', marginTop:'10px', textAlign:'center' }}>{aiHint}</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* AI RESULT */}
                <AnimatePresence>
                  {aiResult && (
                    <motion.div
                      initial={{ opacity:0, scale:0.95, y:20 }}
                      animate={{ opacity:1, scale:1, y:0 }}
                      exit={{ opacity:0, scale:0.95 }}
                      style={{
                        ...card(aiResult.glow),
                        padding:'32px',
                        border:`1px solid ${aiResult.color}40`,
                        boxShadow:`0 0 60px ${aiResult.glow}, 0 8px 40px var(--shadow-color)` 
                      }}
                    >
                      <div style={{ display:'flex', alignItems:'center', gap:'12px', marginBottom:'20px', flexWrap:'wrap' }}>
                        <div style={{
                          background:`${aiResult.color}20`,
                          border:`1px solid ${aiResult.color}40`,
                          borderRadius:'99px', padding:'4px 14px',
                          color: aiResult.color, fontSize:'0.78rem', fontWeight:700
                        }}>{aiResult._ai ? '🤖 AI RECOMMENDED' : aiResult._imported ? '🌐 IMPORTED FROM URL' : '📚 Closest match from our collection'}</div>
                        {aiResult._match != null && (
                          <div style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>{aiResult._match}% ingredient match</div>
                        )}
                      </div>
                      {(aiNotice === 'unavailable' || aiNotice === 'timeout') && (
                        <div style={{
                          background:'rgba(255,180,0,0.08)', border:'1px solid rgba(255,180,0,0.3)',
                          borderRadius:'12px', padding:'10px 14px', marginBottom:'16px',
                          color:'var(--text-muted)', fontSize:'0.8rem'
                        }}>
                          {aiNotice === 'timeout'
                            ? '⚠️ The AI took too long to respond — showing the closest recipe from our collection instead. Try again in a moment.'
                            : '⚠️ AI matching is unavailable right now — showing the closest recipe from our collection instead.'}
                        </div>
                      )}
                      <div style={{ display:'flex', gap:'24px', flexWrap:'wrap' }}>
                        <div style={{ fontSize:'5rem' }}>{aiResult.emoji}</div>
                        <div style={{ flex:1 }}>
                          <h2 style={{
                            fontFamily:"'Clash Display',sans-serif",
                            fontSize:'1.8rem', color: 'var(--text-primary)', margin:0, marginBottom:'8px'
                          }}>{aiResult.name}</h2>
                          <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginBottom:'16px' }}>
                            {aiResult.tags.map(t => (
                              <span key={t} style={{
                                background:'var(--border)',
                                borderRadius:'99px', padding:'3px 12px',
                                color:'var(--text-muted)', fontSize:'0.75rem'
                              }}>{t}</span>
                            ))}
                          </div>
                          <div style={{ display:'flex', gap:'20px', flexWrap:'wrap' }}>
                            {[
                              { label:'Calories', val:`${aiResult.calories} kcal`, color:aiResult.color },
                              { label:'Protein',  val:`${aiResult.protein}g`,      color:'#15B2CF' },
                              { label:'Time',     val:`${aiResult.time} min`,      color:'#22D3EE' },
                            ].map(s => (
                              <div key={s.label}>
                                <div style={{ color: s.color, fontFamily:"'Clash Display',sans-serif", fontSize:'1.4rem', fontWeight:700 }}>{s.val}</div>
                                <div style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>{s.label}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div style={{ alignSelf:'center', display:'flex', flexDirection:'column', gap:'8px' }}>
                        <motion.button
                          whileHover={{ scale:1.05 }}
                          whileTap={{ scale:0.95 }}
                          onClick={() => openRecipe(aiResult)}
                          style={{
                            background:`linear-gradient(135deg, ${aiResult.color}, ${aiResult.color}99)`,
                            border:'none', borderRadius:'14px',
                            padding:'12px 24px', color:'#000',
                            fontWeight:700, cursor:'pointer',
                            fontFamily:"'Satoshi',sans-serif", fontSize:'0.9rem',
                            boxShadow:`0 4px 20px ${aiResult.glow}`
                          }}>View Recipe →</motion.button>
                        <motion.button
                          whileHover={{ scale:1.03 }}
                          whileTap={{ scale:0.97 }}
                          disabled={saveState[recipeKey(aiResult)] === 'saving' || saveState[recipeKey(aiResult)] === 'saved'}
                          onClick={() => handleSaveRecipe(aiResult)}
                          style={{
                            background:'transparent',
                            border:`1px solid ${aiResult.color}60`,
                            borderRadius:'14px', padding:'10px 24px', color:aiResult.color,
                            fontWeight:700, cursor:'pointer',
                            fontFamily:"'Satoshi',sans-serif", fontSize:'0.85rem',
                          }}>
                          {saveState[recipeKey(aiResult)] === 'saving' ? 'Saving…' : saveState[recipeKey(aiResult)] === 'saved' ? '✓ Saved' : '♡ Save recipe'}
                        </motion.button>
                        {typeof saveState[recipeKey(aiResult)] === 'string' && saveState[recipeKey(aiResult)] !== 'saving' && saveState[recipeKey(aiResult)] !== 'saved' && (
                          <div style={{ color:'#FF6B5E', fontSize:'0.75rem', textAlign:'center' }}>{saveState[recipeKey(aiResult)]}</div>
                        )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>

            ) : (
              /* RECIPE BROWSER */
              <motion.div
                key="browse"
                initial={{ opacity:0, y:20 }}
                animate={{ opacity:1, y:0 }}
                exit={{ opacity:0, y:-20 }}
              >
                {/* SEARCH + FILTERS */}
                <div style={{ marginBottom:'24px' }}>
                  <div style={{ position:'relative', marginBottom:'16px' }}>
                    <span style={{
                      position:'absolute', left:'16px', top:'50%',
                      transform:'translateY(-50%)', fontSize:'1.1rem'
                    }}>🔍</span>
                    <input
                      placeholder="Search recipes..."
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      style={{
                        width:'100%', boxSizing:'border-box',
                        background:'var(--bg-card)',
                        backdropFilter:'blur(20px)',
                        border:'1px solid var(--border)',
                        borderRadius:'14px', padding:'14px 16px 14px 48px',
                        color:'var(--text-primary)', fontSize:'0.95rem', outline:'none',
                        fontFamily:"'Satoshi',sans-serif",
                        transition:'border-color 0.2s',
                      }}
                      onFocus={e => e.target.style.borderColor='rgba(123, 97, 255,0.4)'}
                      onBlur={e => e.target.style.borderColor='var(--border)'}
                    />
                  </div>
                  <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
                    {FILTERS.map(f => (
                      <motion.button
                        key={f}
                        whileHover={{ scale:1.05 }}
                        whileTap={{ scale:0.95 }}
                        onClick={() => setActiveFilter(f)}
                        style={{
                          padding:'7px 18px', borderRadius:'99px',
                          border: activeFilter===f ? 'none' : '1px solid var(--border)',
                          background: activeFilter===f
                            ? 'linear-gradient(135deg,#7B61FF,#22D3EE)'
                            : 'var(--bg-card)',
                          color: activeFilter===f ? '#000' : 'var(--text-muted)',
                          fontWeight: activeFilter===f ? 700 : 400,
                          cursor:'pointer', fontSize:'0.82rem',
                          fontFamily:"'Satoshi',sans-serif",
                          transition:'all 0.2s',
                          backdropFilter:'blur(10px)'
                        }}>{f}</motion.button>
                    ))}
                  </div>
                </div>

                {/* RECIPE GRID */}
                <div style={{
                  display:'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)',
                  gap:'20px'
                }}>
                  {filtered.map((recipe, i) => (
                    <motion.div
                      key={recipe.id}
                      initial={{ opacity:0, y:30 }}
                      animate={{ opacity:1, y:0 }}
                      transition={{ delay: i * 0.07 }}
                      whileHover={{ y:-8, scale:1.02 }}
                      onHoverStart={() => setHoveredId(recipe.id)}
                      onHoverEnd={() => setHoveredId(null)}
                      onClick={() => openRecipe(recipe)}
                      style={{
                        ...card(recipe.glow),
                        cursor:'pointer',
                        transition:'box-shadow 0.3s',
                        boxShadow: hoveredId===recipe.id
                          ? `0 20px 60px ${recipe.glow}, 0 0 0 1px ${recipe.color}30` 
                          : '0 8px 32px var(--shadow-color)',
                      }}
                    >
                      {/* Card top accent */}
                      <div style={{
                        height:'3px',
                        background:`linear-gradient(90deg, ${recipe.color}, transparent)`,
                        marginBottom:'0'
                      }}/>

                      {/* Photo header (generated food photography); the emoji
                          only remains as a fallback for recipes without one. */}
                      {recipe.image ? (
                        <img src={recipe.image} alt={recipe.name}
                          style={{ width:'100%', height:180, objectFit:'cover', display:'block' }} />
                      ) : (
                        <div style={{ padding:'24px 24px 0' }}>
                          <motion.div
                            animate={hoveredId===recipe.id ? { scale:1.2, rotate:[-5,5,-5] } : { scale:1, rotate:0 }}
                            transition={{ duration:0.4 }}
                            style={{
                              fontSize:'3.5rem', display:'inline-block',
                              filter: hoveredId===recipe.id ? `drop-shadow(0 0 20px ${recipe.color})` : 'none',
                              transition:'filter 0.3s'
                            }}
                          >{recipe.emoji}</motion.div>
                        </div>
                      )}

                      <div style={{ padding:'24px' }}>

                        <h3 style={{
                          fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1.05rem', color: 'var(--text-primary)',
                          margin:0, marginBottom:'10px', fontWeight:700
                        }}>{recipe.name}</h3>

                        <div style={{ display:'flex', flexWrap:'wrap', gap:'6px', marginBottom:'16px' }}>
                          {recipe.tags.slice(0,2).map(t => (
                            <span key={t} style={{
                              background:`${recipe.color}15`,
                              border:`1px solid ${recipe.color}30`,
                              borderRadius:'99px', padding:'3px 10px',
                              color: recipe.color, fontSize:'0.72rem', fontWeight:600
                            }}>{t}</span>
                          ))}
                          <span style={{
                            background:'var(--border)',
                            borderRadius:'99px', padding:'3px 10px',
                            color:'var(--text-muted)', fontSize:'0.72rem'
                          }}>⏱ {recipe.time}m</span>
                        </div>

                        {/* Macro pills */}
                        <div style={{
                          display:'grid', gridTemplateColumns:'1fr 1fr 1fr',
                          gap:'8px', marginBottom:'16px'
                        }}>
                          {[
                            { label:'Cal',  val:recipe.calories, color:'#FF6B5E' },
                            { label:'Prot', val:`${recipe.protein}g`, color:'#15B2CF' },
                            { label:'Carb', val:`${recipe.carbs}g`,   color:'#FFB020' },
                          ].map(m => (
                            <div key={m.label} style={{
                              background:'var(--border)',
                              borderRadius:'10px', padding:'8px 6px',
                              textAlign:'center',
                              border:'1px solid var(--border)'
                            }}>
                              <div style={{ color:m.color, fontWeight:700, fontSize:'0.85rem' }}>{m.val}</div>
                              <div style={{ color:'var(--text-muted)', fontSize:'0.68rem', marginTop:'2px' }}>{m.label}</div>
                            </div>
                          ))}
                        </div>

                        <motion.div
                          animate={hoveredId===recipe.id ? { opacity:1, y:0 } : { opacity:0, y:6 }}
                          style={{
                            display:'flex', alignItems:'center',
                            justifyContent:'center', gap:'6px',
                            color: recipe.color, fontSize:'0.82rem', fontWeight:700
                          }}
                        >View Recipe ↗</motion.div>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* MY RECIPES — real saved recipes from the backend */}
                <div style={{ marginTop:'40px' }}>
                  <h2 style={{ fontFamily:"'Clash Display',sans-serif", fontSize:'1.4rem', color:'var(--text-primary)', margin:'0 0 16px' }}>
                    ♡ My recipes
                  </h2>
                  {myRecipesError && (
                    <div style={{ color:'#FF6B5E', fontSize:'0.85rem', marginBottom:'12px' }}>
                      {myRecipesError}{' '}
                      <button onClick={loadMyRecipes} style={{ background:'none', border:'none', color:'#7B61FF', fontWeight:700, cursor:'pointer', padding:0, textDecoration:'underline' }}>Retry</button>
                    </div>
                  )}
                  {myRecipes.length === 0 && !myRecipesError ? (
                    <div style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>
                      Nothing saved yet — use AI Match or open a recipe and tap Save.
                    </div>
                  ) : (
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap:'16px' }}>
                      {myRecipes.map(r => (
                        <div key={r.id} style={{ ...card(), padding:'20px' }}>
                          <div style={{ fontWeight:700, color:'var(--text-primary)', marginBottom:'6px' }}>{r.title}</div>
                          <div style={{ color:'var(--text-muted)', fontSize:'0.8rem', marginBottom:'14px' }}>
                            {r.calories != null ? `${Math.round(r.calories)} kcal` : '—'}
                            {r.protein != null ? ` · ${Math.round(r.protein)}g protein` : ''}
                          </div>
                          <div style={{ display:'flex', gap:'8px' }}>
                            <button onClick={() => openRecipe({
                              name: r.title, emoji:'♡', time: 30,
                              calories: r.calories || 0, protein: r.protein || 0,
                              carbs: r.carbs || 0, fat: r.fat || 0,
                              tags: ['Saved'], color:'#7B61FF', glow:'rgba(123,97,255,0.3)',
                              ingredients: String(r.ingredients || '').split('\n').filter(Boolean),
                              steps: String(r.instructions || '').split('\n').filter(Boolean),
                              _savedId: r.id,
                            })} style={{ flex:1, padding:'9px', borderRadius:'10px', border:'1px solid var(--border)', background:'var(--border)', color:'var(--text-primary)', cursor:'pointer', fontSize:'0.82rem', fontWeight:600 }}>View</button>
                            <button onClick={() => handleDeleteSaved(r.id)} disabled={deletingRecipeIds.has(r.id)} style={{ padding:'9px 14px', borderRadius:'10px', border:'1px solid rgba(239,68,68,0.3)', background:'transparent', color:'#EF4444', cursor: deletingRecipeIds.has(r.id) ? 'wait' : 'pointer', fontSize:'0.82rem', opacity: deletingRecipeIds.has(r.id) ? 0.5 : 1 }}>{deletingRecipeIds.has(r.id) ? 'Deleting…' : 'Delete'}</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* RECIPE DETAIL MODAL */}
        <AnimatePresence>
          {selected && (
            <motion.div
              initial={{ opacity:0 }}
              animate={{ opacity:1 }}
              exit={{ opacity:0 }}
              style={{
                position:'fixed', inset:0, zIndex:200,
                background:'var(--shadow-color)',
                backdropFilter:'blur(12px)',
                display:'flex', alignItems:'flex-start',
                justifyContent:'center', padding:'20px', overflowY:'auto'
              }}
              onClick={e => e.target===e.currentTarget && setSelected(null)}
            >
              <motion.div
                initial={{ scale:0.85, opacity:0, y:40 }}
                animate={{ scale:1, opacity:1, y:0 }}
                exit={{ scale:0.85, opacity:0, y:40 }}
                transition={{ type:'spring', stiffness:300, damping:25 }}
                style={{
                  width:'100%', maxWidth:'680px',
                  maxHeight:'calc(100dvh - 40px)', overflowY:'auto', margin:'auto',
                  background:'var(--card-solid)',
                  backdropFilter:'blur(40px)',
                  border:`1px solid ${selected.color}30`,
                  borderRadius:'28px',
                  boxShadow:`0 40px 100px var(--shadow-color), 0 0 80px ${selected.glow}`,
                }}
              >
                {/* Modal top accent */}
                <div style={{
                  height:'4px',
                  background:`linear-gradient(90deg, ${selected.color}, ${selected.color}40, transparent)`,
                  borderRadius:'28px 28px 0 0'
                }}/>

                <div style={{ padding:'32px' }}>
                  {/* Header */}
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'24px' }}>
                    {selected.image && (
                      <img src={selected.image} alt={selected.name}
                        style={{ width:'100%', height:220, objectFit:'cover', display:'block',
                          borderRadius:'16px', marginBottom:'20px' }} />
                    )}
                    <div style={{ display:'flex', alignItems:'center', gap:'16px' }}>
                      {!selected.image && (
                      <motion.div
                        animate={{ rotate:[0,10,-10,0] }}
                        transition={{ duration:3, repeat:Infinity }}
                        style={{
                          fontSize:'4rem',
                          filter:`drop-shadow(0 0 20px ${selected.color})`
                        }}
                      >{selected.emoji}</motion.div>
                      )}
                      <div>
                        <h2 style={{
                          fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1.6rem', color: 'var(--text-primary)',
                          margin:0, marginBottom:'6px'
                        }}>{selected.name}</h2>
                        <div style={{ display:'flex', gap:'8px', flexWrap:'wrap' }}>
                          {selected.tags.map(t => (
                            <span key={t} style={{
                              background:`${selected.color}15`,
                              border:`1px solid ${selected.color}30`,
                              borderRadius:'99px', padding:'3px 10px',
                              color:selected.color, fontSize:'0.72rem', fontWeight:600
                            }}>{t}</span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelected(null)}
                      style={{
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'50%', width:'36px', height:'36px',
                        color:'var(--text-muted)', cursor:'pointer',
                        fontSize:'1rem', display:'flex',
                        alignItems:'center', justifyContent:'center',
                        flexShrink:0
                      }}>✕</button>
                  </div>

                  {/* Stats row */}
                  <div style={{
                    display:'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)',
                    gap:'12px', marginBottom:'28px'
                  }}>
                    {[
                      { label:'Calories', val:`${selected.calories}`, unit:'kcal', color:selected.color, icon:'🔥' },
                      { label:'Protein',  val:`${selected.protein}`,  unit:'g',    color:'#15B2CF',       icon:'💪' },
                      { label:'Carbs',    val:`${selected.carbs}`,    unit:'g',    color:'#FFB020',       icon:'⚡' },
                      { label:'Time',     val:`${selected.time}`,     unit:'min',  color:'#22D3EE',       icon:'⏱' },
                    ].map(s => (
                      <div key={s.label} style={{
                        background:`${s.color}08`,
                        border:`1px solid ${s.color}20`,
                        borderRadius:'16px', padding:'16px',
                        textAlign:'center'
                      }}>
                        <div style={{ fontSize:'1.4rem', marginBottom:'6px' }}>{s.icon}</div>
                        <div style={{
                          color: s.color,
                          fontFamily:"'Clash Display',sans-serif",
                          fontSize:'1.4rem', fontWeight:700
                        }}>{s.val}<span style={{ fontSize:'0.75rem' }}>{s.unit}</span></div>
                        <div style={{ color:'var(--text-muted)', fontSize:'0.72rem', marginTop:'2px' }}>{s.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Two column */}
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'20px' }}>
                    {/* Ingredients */}
                    <div>
                      <h3 style={{
                        fontFamily:"'Clash Display',sans-serif",
                        color: 'var(--text-primary)', fontSize:'1rem',
                        marginBottom:'14px', fontWeight:600
                      }}>🥬 Ingredients</h3>
                      {selected.ingredients.map((ing, i) => (
                        <motion.div
                          key={ing}
                          initial={{ opacity:0, x:-10 }}
                          animate={{ opacity:1, x:0 }}
                          transition={{ delay: i*0.06 }}
                          style={{
                            display:'flex', alignItems:'center', gap:'10px',
                            padding:'8px 12px', marginBottom:'6px',
                            background:'var(--border)',
                            borderRadius:'10px',
                            border:'1px solid var(--border)'
                          }}
                        >
                          <span style={{
                            width:'6px', height:'6px', borderRadius:'50%',
                            background:selected.color, flexShrink:0
                          }}/>
                          <span style={{ color:'var(--text-faint)', fontSize:'0.85rem' }}>{ing}</span>
                        </motion.div>
                      ))}
                    </div>

                    {/* Steps — cooking mode shows one step at a time */}
                    <div>
                      <h3 style={{
                        fontFamily:"'Clash Display',sans-serif",
                        color: 'var(--text-primary)', fontSize:'1rem',
                        marginBottom:'14px', fontWeight:600
                      }}>📋 Steps</h3>
                      {selected.steps.map((step, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity:0, x:10 }}
                          animate={{ opacity:1, x:0 }}
                          transition={{ delay: i*0.06 }}
                          style={{
                            display: (cookStep === 0 || cookStep - 1 === i) ? 'flex' : 'none',
                            gap:'12px',
                            marginBottom:'10px',
                            opacity: cookStep > 0 && cookStep - 1 !== i ? 0.4 : 1,
                          }}
                        >
                          <div style={{
                            width:'24px', height:'24px', borderRadius:'50%',
                            background:`${selected.color}20`,
                            border:`1px solid ${selected.color}40`,
                            display:'flex', alignItems:'center', justifyContent:'center',
                            color:selected.color, fontSize:'0.75rem', fontWeight:700,
                            flexShrink:0
                          }}>{i+1}</div>
                          <p style={{ color:'var(--text-muted)', fontSize:'0.83rem', margin:0, lineHeight:1.5 }}>{step}</p>
                        </motion.div>
                      ))}
                      {cookStep > 0 && (
                        <div style={{ display:'flex', gap:'8px', alignItems:'center', marginTop:'8px' }}>
                          <button onClick={() => setCookStep(s => Math.max(1, s - 1))} disabled={cookStep <= 1}
                            style={{ padding:'8px 14px', borderRadius:'10px', border:'1px solid var(--border)', background:'var(--border)', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.8rem' }}>← Previous</button>
                          <span style={{ color:'var(--text-muted)', fontSize:'0.8rem' }}>Step {cookStep} of {selected.steps.length}</span>
                          {cookStep < selected.steps.length ? (
                            <button onClick={() => setCookStep(s => Math.min(selected.steps.length, s + 1))}
                              style={{ padding:'8px 14px', borderRadius:'10px', border:'none', background:selected.color, color:'#000', cursor:'pointer', fontSize:'0.8rem', fontWeight:700 }}>Next →</button>
                          ) : (
                            <button onClick={() => setCookStep(0)}
                              style={{ padding:'8px 14px', borderRadius:'10px', border:'1px solid var(--border)', background:'var(--border)', color:'var(--text-muted)', cursor:'pointer', fontSize:'0.8rem' }}>Show all steps</button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* CTA — all wired: cooking mode, save, log as a meal */}
                  {mealPlanMsg && (
                    <div style={{ marginTop:'16px', fontSize:'0.82rem', color: mealPlanMsg.startsWith('Could not') ? '#FF6B5E' : '#9DCE2C' }}>{mealPlanMsg}</div>
                  )}
                  <div style={{ display:'flex', gap:'12px', marginTop:'28px', flexWrap:'wrap' }}>
                    <motion.button
                      whileHover={{ scale:1.03, boxShadow:`0 8px 30px ${selected.glow}` }}
                      whileTap={{ scale:0.97 }}
                      onClick={() => setCookStep(s => s === 0 ? 1 : 0)}
                      style={{
                        flex:1, padding:'14px',
                        background:`linear-gradient(135deg, ${selected.color}, ${selected.color}80)`,
                        border:'none', borderRadius:'14px',
                        color:'#000', fontWeight:800, cursor:'pointer',
                        fontSize:'0.95rem', fontFamily:"'Clash Display',sans-serif"
                      }}>{cookStep === 0 ? '🍽️ Start Cooking' : '📋 Show all steps'}</motion.button>
                    <motion.button
                      whileHover={{ scale:1.03 }}
                      whileTap={{ scale:0.97 }}
                      disabled={saveState[recipeKey(selected)] === 'saving' || saveState[recipeKey(selected)] === 'saved'}
                      onClick={() => handleSaveRecipe(selected)}
                      style={{
                        padding:'14px 20px',
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'14px', color:'var(--text-muted)',
                        cursor:'pointer', fontSize:'0.9rem'
                      }}>
                      {saveState[recipeKey(selected)] === 'saving' ? 'Saving…' : saveState[recipeKey(selected)] === 'saved' ? '✓ Saved' : '♡ Save'}
                    </motion.button>
                    <motion.button
                      whileHover={{ scale:1.03 }}
                      whileTap={{ scale:0.97 }}
                      onClick={() => handleAddToMealPlan(selected)}
                      disabled={mealPlanBusy}
                      style={{
                        padding:'14px 20px',
                        background:'var(--border)',
                        border:'1px solid var(--border)',
                        borderRadius:'14px', color:'var(--text-muted)',
                        cursor: mealPlanBusy ? 'wait' : 'pointer', fontSize:'0.9rem',
                        opacity: mealPlanBusy ? 0.6 : 1
                      }}>{mealPlanBusy ? 'Adding meal…' : "+ Add to today's meals"}</motion.button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  )
}
