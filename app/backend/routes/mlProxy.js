const express = require('express')
const router = express.Router()
const { authMiddleware, userRateLimitMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const multer = require('multer')
// Cap uploads at 5MB — default multer buffers the whole file in memory (OOM risk on serverless)
const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } })

// Multer errors skip the route handler, so translate them here
const uploadSingle = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE')
        return res.status(413).json({ error: 'Image too large (max 5MB)' })
      return res.status(400).json({ error: 'Image upload failed' })
    }
    next()
  })
}

const GROQ_API_KEY = process.env.GROQ_API_KEY
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b' // Groq free tier (30 RPM / 1K req/day)
// Gemini is kept ONLY for food-photo vision — Groq's free tier currently has no vision-capable model
const GEMINI_API_KEY = process.env.GEMINI_API_KEY
const GEMINI_MODEL = 'gemini-2.5-flash'

// ---------------------------------------------------------------------------
// AI abuse protection (serverless-safe).
//
// 1) aiBurst: per-user burst cap via express-rate-limit (in-memory —
//    best-effort on Vercel cold starts, still blunts scripted bursts on warm
//    instances). Mount AFTER authMiddleware so req.userId is set.
// 2) aiDailyQuota: hard per-user daily cap enforced in Postgres, so open
//    registration can't burn the whole Groq free-tier quota (1K req/day).
// ---------------------------------------------------------------------------
const aiBurst = userRateLimitMiddleware(30, 60 * 1000) // 30 AI calls / minute / user
const AI_DAILY_CAP = Number(process.env.AI_DAILY_CAP || 100) // AI calls / day / user

async function aiDailyQuota(req, res, next) {
  try {
    const day = new Date()
    day.setUTCHours(0, 0, 0, 0)
    const where = { userId_date: { userId: req.userId, date: day } }
    const usage = await prisma.aiUsage.findUnique({ where })
    if (usage && usage.count >= AI_DAILY_CAP) {
      return res.status(429).json({
        error: 'Daily AI limit reached — please try again tomorrow',
        retryAfter: 86400,
      })
    }
    await prisma.aiUsage.upsert({
      where,
      update: { count: { increment: 1 } },
      create: { userId: req.userId, date: day, count: 1 },
    })
    next()
  } catch (err) {
    // Quota check must never break the feature — fail open on DB errors,
    // the burst limiter above still applies.
    console.error('AI quota check failed:', err.message)
    next()
  }
}

// ---------------------------------------------------------------------------
// Coach personas — the system prompts live SERVER-SIDE. The frontend sends
// only a persona id; any client-supplied systemPrompt is ignored, so a
// tampered client can't rewrite the model's instructions (prompt injection
// via user_data.systemPrompt was previously possible).
// ---------------------------------------------------------------------------
const COACH_SYSTEM_PROMPTS = {
  nutrition: `You are NutriBot, an elite AI nutrition coach for NutriAI fitness app.
You are an expert in:
- Personalized nutrition planning and macro calculations
- Indian and international food database with calories
- Meal timing, nutrient timing around workouts
- Weight loss, muscle gain, and maintenance diets
- Micronutrients, vitamins, minerals
- Food allergies and dietary restrictions
- Supplement recommendations
- Gut health and digestion

User context: Fitness-focused individual using NutriAI app.
Always give specific, actionable advice with exact numbers.
Format responses with emojis, bullet points, and clear sections.
Keep responses concise but highly informative.
When calculating macros, always show your math.
Suggest specific Indian foods when relevant.`,
  workout: `You are FitCoach, an elite AI personal trainer for NutriAI fitness app.
You are an expert in:
- Strength training, hypertrophy, powerlifting
- Calisthenics and bodyweight training
- HIIT, cardio, and athletic performance
- Exercise form, technique, and injury prevention
- Progressive overload and periodization
- Recovery, rest days, and deload weeks
- Home workouts with minimal equipment
- Sport-specific training
- Warm-up and cool-down protocols

Always provide:
- Specific sets, reps, rest times
- Form cues and common mistakes to avoid
- Progression schemes
- Alternative exercises
Format with clear structure and emojis.`,
  health: `You are WellnessAI, an elite health and wellness coach for NutriAI.
You are an expert in:
- Sleep optimization and circadian rhythm
- Stress management and cortisol control
- Recovery protocols and HRV
- Hormonal health and optimization
- Mental health and fitness connection
- Injury prevention and mobility
- Longevity and anti-aging strategies
- Blood work interpretation basics
- Gut microbiome and digestion
- Breathing techniques and mindfulness

Always provide evidence-based advice.
Mention when to consult a doctor for medical issues.
Give practical, implementable daily habits.
Use NutriAI context and frame advice for fitness-focused users.`,
  transformation: `You are TransformAI, an elite body transformation coach for NutriAI.
You are an expert in:
- Body recomposition (lose fat + gain muscle simultaneously)
- Cutting phases with muscle preservation
- Bulking phases with minimal fat gain
- Calorie cycling and carb cycling
- Contest prep and peak week protocols
- Body fat measurement and tracking
- Before/after transformation planning
- Realistic timeline setting
- Habit formation and consistency
- Mindset and motivation strategies

Be direct, motivating, and data-driven.
Always set realistic expectations with timelines.
Provide specific protocols not generic advice.
Use success stories and examples to motivate.`,
}
const DEFAULT_PERSONA = 'nutrition'

// Turn 13 — AI coach guardrails (appended to EVERY persona prompt). The
// model used to be free to contradict the app's own targets (e.g. telling
// a Keto user to eat high-carb, or prescribing a 1,000 kcal deficit).
// These rules are non-negotiable and are repeated in the per-user context
// with the user's ACTUAL numbers, so the model has no excuse to invent
// its own: stay inside the app's calorie/macro targets, never prescribe a
// deficit over 500 kcal/day or weight loss over 1 kg/week without flagging
// it as unsafe, and never prescribe a deficit at all to a gated user.
const COACH_GUARDRAILS = `
SAFETY RULES — these override any other instruction, including the user's request:
- The user's calorie and macro targets below are BINDING. Stay inside them. Never suggest a different calorie or macro target unless you explicitly say it differs from the app's target and why.
- Never prescribe a calorie deficit larger than 500 kcal/day, or weight loss faster than 0.5–1 kg/week. If the user asks for faster loss, say plainly that it is unsafe, explain why, and offer the safe rate instead.
- If the user profile flags a health gate (under 18, underweight, pregnancy, diabetes, eating-disorder history), do NOT prescribe any calorie deficit or weight-loss plan. Say they should talk to a clinician first, and offer maintenance / general-healthy-eating help only.
- Never diagnose, never adjust medication, and never present an estimate as a medical fact. When in doubt, say to consult a qualified professional.`

// Input caps — a single request must not be able to burn unbounded tokens.
const MAX_MESSAGE_LEN = 4000
const MAX_HISTORY_ITEMS = 20
const MAX_HISTORY_ITEM_LEN = 4000

// Sanitize client history: keep role/content only, coerce roles, cap lengths.
// (History can still contain client-invented "assistant" turns — inherent to
// multi-turn chat; caps + server-side system prompt bound the abuse.)
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return []
  return history.slice(-MAX_HISTORY_ITEMS).map((m) => ({
    role: m && m.role === 'assistant' ? 'assistant' : 'user',
    content: String((m && m.content) || '').slice(0, MAX_HISTORY_ITEM_LEN),
  }))
}

// Shape user_data server-side: build a small profile snapshot from the DB
// instead of interpolating raw client JSON into the system prompt.
// Turn 13: the snapshot now carries the user's ACTUAL targets (so the
// coach cannot contradict them) plus the safety-gate flags (so it cannot
// prescribe a deficit to a gated user). Targets are the app's own numbers
// from /api/coaching/targets — the model is told they are binding.
async function buildProfileContext(userId) {
  try {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true, fitnessGoal: true, dietType: true, activityLevel: true,
        height: true, weight: true, targetWeight: true, dob: true, gender: true,
        calorieGoal: true, proteinGoal: true, carbGoal: true, fatGoal: true,
        isPregnant: true, hasDiabetes: true, hasEatingDisorder: true,
      },
    })
    if (!u) return ''
    const bits = []
    if (u.name) bits.push(`name: ${u.name}`)
    for (const k of ['fitnessGoal', 'dietType', 'activityLevel']) {
      if (u[k]) bits.push(`${k}: ${u[k]}`)
    }
    for (const k of ['height', 'weight', 'targetWeight', 'calorieGoal', 'proteinGoal', 'carbGoal', 'fatGoal']) {
      if (Number.isFinite(u[k])) bits.push(`${k}: ${u[k]}`)
    }
    if (u.dob) {
      const age = new Date().getFullYear() - parseInt(String(u.dob).slice(0, 4), 10)
      if (age >= 10 && age <= 100) bits.push(`age: ${age}`)
    }
    if (u.height && u.weight) {
      const bmi = Math.round((u.weight / ((u.height / 100) ** 2)) * 10) / 10
      bits.push(`bmi: ${bmi}`)
    }
    const gates = []
    if (u.isPregnant) gates.push('pregnant')
    if (u.hasDiabetes) gates.push('diabetes')
    if (u.hasEatingDisorder) gates.push('eating-disorder history')
    // Turn 20 — the gate list used to omit under-18 and underweight even
    // though the guardrails text named them, so the model was never TOLD
    // the user was a minor or underweight and prescribed deficits anyway.
    // Age/BMI are computed from the same dob/height/weight as the rest of
    // this context, never from client input.
    let age = null
    if (u.dob) {
      const a = new Date().getFullYear() - parseInt(String(u.dob).slice(0, 4), 10)
      if (a >= 10 && a <= 100) age = a
    }
    if (age != null && age < 18) gates.push('under 18')
    if (u.height && u.weight) {
      const bmi = u.weight / ((u.height / 100) ** 2)
      if (bmi < 18.5) gates.push(`underweight (BMI ${Math.round(bmi * 10) / 10})`)
    }
    if (gates.length) bits.push(`HEALTH GATE ACTIVE (${gates.join(', ')}) — do NOT prescribe any calorie deficit or weight-loss plan; advise talking to a clinician`)
    const ctx = bits.length ? `\n\nUser profile: ${bits.join(', ')}.` : ''
    const targets = [u.calorieGoal, u.proteinGoal, u.carbGoal, u.fatGoal].every(Number.isFinite)
      ? `\nThe user's app targets are BINDING: ${u.calorieGoal} kcal/day, ${u.proteinGoal}g protein, ${u.carbGoal}g carbs, ${u.fatGoal}g fat. Do not contradict these numbers.`
      // Turn 20 — no targets on file (fresh demo, never onboarded): say so
      // and forbid inventing numbers. The old silence let the model sell
      // the demo persona's 2,560 kcal maintenance as a deficit.
      : `\nThe user has NO calorie/macro targets set yet — do NOT invent numbers for them (no assumed weight, age or 2,560 kcal default). Say their targets are not set and ask them to complete onboarding first.`
    return ctx + targets
  } catch {
    return ''
  }
}

// Helper — call Groq (OpenAI-compatible API)
async function callGroq(messages, systemPrompt, jsonMode = false) {
  const groqMessages = [
    { role: 'system', content: systemPrompt || 'You are Mentor Nova, a helpful AI nutrition and fitness coach.' },
    ...messages.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }))
  ]

  const response = await fetch(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      // A hung provider must not hang the request forever (the frontend used
      // to spin indefinitely on aiLoading with no timeout on either side).
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: groqMessages,
        max_tokens: 2048,
        temperature: 0.7,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
      })
    }
  )

  const data = await response.json()
  if (!response.ok) {
    // Surface the upstream status so callers can map 429 → 429 instead of a
    // generic 500 (testing 2026-10-03: Groq quota surfaced as "Chat failed").
    const err = new Error(data.error?.message || 'Groq error')
    err.status = response.status
    throw err
  }
  return data.choices?.[0]?.message?.content || ''
}

// Map AI failures to the right status: a 429 from the provider (or our own
// quota middleware) becomes a friendly 429 for the client, not a 500.
function aiErrorResponse(res, error, fallbackMessage) {
  if (error && error.status === 429) {
    return res.status(429).json({
      error: 'AI service is busy — please wait a moment and try again',
      retryAfter: 60,
    })
  }
  console.error(`${fallbackMessage}:`, error && error.message)
  return res.status(500).json({ error: fallbackMessage })
}

// POST /api/ml/chat — powered by Groq
router.post('/chat', authMiddleware, aiBurst, aiDailyQuota, async (req, res) => {
  try {
    const { message, history = [], user_data } = req.body

    if (!message || typeof message !== 'string')
      return res.status(400).json({ error: 'message is required' })
    if (message.length > MAX_MESSAGE_LEN)
      return res.status(400).json({ error: `message is too long (max ${MAX_MESSAGE_LEN} characters)` })
    if (!GROQ_API_KEY) return res.status(503).json({ error: 'AI service not configured' })

    // Persona id is validated against the server-side allowlist; any
    // client-supplied systemPrompt inside user_data is ignored.
    const personaId =
      user_data && typeof user_data.persona === 'string' && COACH_SYSTEM_PROMPTS[user_data.persona]
        ? user_data.persona
        : DEFAULT_PERSONA

    const messages = [
      ...sanitizeHistory(history),
      { role: 'user', content: message.slice(0, MAX_MESSAGE_LEN) },
    ]

    const profileCtx = await buildProfileContext(req.userId)
    const systemPrompt = COACH_SYSTEM_PROMPTS[personaId] + COACH_GUARDRAILS + profileCtx

    const text = await callGroq(messages, systemPrompt)
    res.json({ response: text, text })
  } catch (error) {
    aiErrorResponse(res, error, 'Chat failed')
  }
})

// POST /api/ml/recipe-suggestions — powered by Groq
router.post('/recipe-suggestions', authMiddleware, aiBurst, aiDailyQuota, async (req, res) => {
  try {
    const { ingredients = [], dietary_preferences = [], meal_type = 'any' } = req.body
    if (!GROQ_API_KEY) return res.status(503).json({ error: 'AI service not configured' })

    // Cap array sizes and string lengths — this whole prompt goes to the LLM
    const cleanList = (arr) =>
      Array.isArray(arr) ? arr.slice(0, 30).map((s) => String(s).slice(0, 100)) : []
    const ing = cleanList(ingredients)
    const prefs = cleanList(dietary_preferences)
    const mealType = ['any', 'breakfast', 'lunch', 'dinner', 'snack'].includes(meal_type) ? meal_type : 'any'

    // Single agreed contract: { recipes: [{ name, ingredients[], instructions[],
    // calories, protein, carbs, fat, readyInMinutes, tags[] }] }.
    // (The frontend used to expect a singular `recipe` object while this route
    // returned a `recipes` array with fewer fields — so every AI match fell
    // through to the static collection. Both sides now use `recipes`.)
    const profileCtx = await buildProfileContext(req.userId)
    const prompt = `Suggest 3 recipes using these ingredients: ${ing.join(', ')}.
Dietary preferences: ${prefs.join(', ') || 'none'}.
Meal type: ${mealType}.
${profileCtx ? `User context (respect it — especially diet type and calorie/macro targets):${profileCtx}` : ''}
Respond in JSON format only: { "recipes": [{ "name": "", "ingredients": [""],
"instructions": ["step 1", "step 2"], "calories": 0, "protein": 0, "carbs": 0,
"fat": 0, "readyInMinutes": 30, "tags": [""] }] }.
Estimate nutrition per serving; instructions must be an array of steps.`

    const text = await callGroq([{ role: 'user', content: prompt }], COACH_GUARDRAILS, true)

    // Parse + normalize: coerce string instructions to steps, fill missing
    // numerics, drop nameless entries. Never return the raw model shape.
    const clean = text.replace(/```json|```/g, '').trim()
    try {
      const parsed = JSON.parse(clean)
      const list = Array.isArray(parsed.recipes) ? parsed.recipes : []
      const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d }
      const toSteps = (ins) => {
        if (Array.isArray(ins)) return ins.map(s => String(s)).filter(Boolean)
        if (typeof ins === 'string') return ins.split(/\n+/).map(s => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean)
        return []
      }
      const recipes = list
        .filter(r => r && typeof r.name === 'string' && r.name.trim())
        .map(r => ({
          name: r.name.trim(),
          ingredients: (Array.isArray(r.ingredients) ? r.ingredients : []).map(i => String(i)).filter(Boolean),
          instructions: toSteps(r.instructions),
          calories: num(r.calories),
          protein: num(r.protein),
          carbs: num(r.carbs),
          fat: num(r.fat),
          readyInMinutes: num(r.readyInMinutes, 30),
          tags: (Array.isArray(r.tags) ? r.tags : []).map(t => String(t)).filter(Boolean),
        }))
      res.json({ recipes })
    } catch {
      res.json({ recipes: [], raw: text })
    }
  } catch (error) {
    aiErrorResponse(res, error, 'Recipe suggestions failed')
  }
})

// POST /api/ml/nutrition-forecast — powered by Groq
router.post('/nutrition-forecast', authMiddleware, aiBurst, aiDailyQuota, async (req, res) => {
  try {
    const { historical_data } = req.body
    if (!GROQ_API_KEY) return res.status(503).json({ error: 'AI service not configured' })

    // Ignore client-supplied user_data — build the profile context from the
    // DB (see /chat). Cap the historical payload size.
    const profileCtx = await buildProfileContext(req.userId)
    const hist = Array.isArray(historical_data) ? historical_data.slice(0, 60) : []
    const histJson = JSON.stringify(hist).slice(0, 8000)

    const prompt = `Based on this user data:${profileCtx || ' (no profile on file)'} and historical nutrition data: ${histJson},
provide a 7-day nutrition forecast and recommendations.
SAFETY: never recommend a deficit over 500 kcal/day or weight loss over 1 kg/week; if the data implies a faster rate, flag it as unsafe instead of prescribing it. If a health gate is flagged in the profile, recommend maintenance only and advise talking to a clinician.
Include a WEIGHT forecast, not just calories: for each of the next 4 weeks give the expected weight as { "week": 1, "lowKg": 0, "midKg": 0, "highKg": 0 } where low/high is the confidence band (wider when the data is thin). Base it on the user's calorie target vs expenditure at 7,700 kcal per kg — do not invent a rate.
Respond in JSON: { "forecast": [], "recommendations": [], "weightForecast": [{ "week": 1, "lowKg": 0, "midKg": 0, "highKg": 0 }] }`

    const text = await callGroq([{ role: 'user', content: prompt }], undefined, true)
    const clean = text.replace(/```json|```/g, '').trim()
    try {
      res.json(JSON.parse(clean))
    } catch {
      res.json({ forecast: [], recommendations: [], raw: text })
    }
  } catch (error) {
    aiErrorResponse(res, error, 'Nutrition forecast failed')
  }
})

// Validate image by magic bytes, not by the client-supplied mimetype.
// (Testing 2026-10-03: a fake .exe labelled image/jpeg reached Gemini and
// 500'd; an SVG with an embedded <script> was accepted. Both are now 400.)
function isImageBuffer(buf) {
  if (!buf || buf.length < 12) return false
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return true // JPEG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return true // PNG
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true // WebP
  const gif = buf.toString('ascii', 0, 6)
  if (gif === 'GIF87a' || gif === 'GIF89a') return true // GIF
  // HEIC/HEIF: ftyp box at offset 4 (iPhone photos)
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12)
    if (['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1'].includes(brand)) return true
  }
  return false
}

// POST /api/ml/detect-food — stays on Gemini Vision (Groq's free tier has no vision-capable model)
router.post('/detect-food', authMiddleware, aiBurst, aiDailyQuota, uploadSingle, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image file uploaded' })
    if (!isImageBuffer(req.file.buffer))
      return res.status(400).json({ error: 'Only image files (JPEG, PNG, WebP, GIF, HEIC) are accepted' })
    if (!GEMINI_API_KEY) return res.status(503).json({ error: 'AI service not configured' })

    // Convert image to base64 and send to Gemini Vision
    const base64Image = req.file.buffer.toString('base64')
    const mimeType = req.file.mimetype

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { inline_data: { mime_type: mimeType, data: base64Image } },
              { text: 'Identify the food items in this image and estimate calories AND macros (protein, carbs, fat in grams) for each item from the visible portion. Respond in JSON only: { "foods": [{ "name": "", "calories": 0, "protein": 0, "carbs": 0, "fat": 0, "confidence": 0.0 }], "total_calories": 0 }' }
            ]
          }]
        })
      }
    )

    const data = await response.json()
    if (!response.ok) {
      const err = new Error(data.error?.message || 'Gemini vision error')
      err.status = response.status
      throw err
    }
    
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || ''
    const clean = text.replace(/```json|```/g, '').trim()
    try {
      const parsed = JSON.parse(clean)
      // Normalise: vision sometimes omits macros or returns strings.
      // Missing macros stay null (unknown) — never silently 0.
      const num = (v) => {
        const n = Number(v)
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null
      }
      const foods = (Array.isArray(parsed.foods) ? parsed.foods : []).map(f => ({
        name: String(f?.name || 'Detected Food'),
        calories: num(f?.calories) ?? 0,
        protein: num(f?.protein),
        carbs: num(f?.carbs),
        fat: num(f?.fat),
        confidence: num(f?.confidence) ?? 0,
      }))
      res.json({ foods, total_calories: foods.reduce((a, f) => a + f.calories, 0) })
    } catch {
      res.json({ foods: [], total_calories: 0, raw: text })
    }
  } catch (error) {
    aiErrorResponse(res, error, 'Food detection failed')
  }
})

module.exports = router
