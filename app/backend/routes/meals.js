const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const { normalizeMealInput } = require('../utils/nutrition')

// Parse ?date=YYYY-MM-DD + ?tzOffset= (the caller's LOCAL calendar day and
// their getTimezoneOffset() in minutes) into the matching UTC range.
// Without tzOffset the day is treated as a UTC day (backward compatible).
// The offset matters: a meal logged at 01:00 IST is 19:30 UTC the previous
// day, so a naive UTC-day filter would drop early-morning meals for every
// user east of UTC (and late-evening meals west of it). Local midnight as a
// UTC instant = Date.UTC(y,m,d) + tzOffset minutes.
function localDayRange(dateStr, tzOffset) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  // Date.UTC silently overflows (month 13 → next January), so validate ranges.
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  if (d > daysInMonth) return null
  const offset = Number(tzOffset)
  const offsetMs = Number.isFinite(offset) ? offset * 60000 : 0
  const start = new Date(Date.UTC(y, m - 1, d) + offsetMs)
  if (Number.isNaN(start.getTime())) return null
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return { start, end }
}

// GET /api/meals - get all meals for user; ?date=YYYY-MM-DD filters to that
// local calendar day (this is what lib/api meals.getByDate already called —
// the query used to be silently ignored, returning everything).
router.get('/', authMiddleware, async (req, res) => {
  try {
    const range = localDayRange(req.query.date, req.query.tzOffset)
    const meals = await prisma.meal.findMany({
      where: {
        userId: req.userId,
        ...(range ? { date: { gte: range.start, lt: range.end } } : {}),
      },
      orderBy: { date: 'desc' }
    })
    res.json(meals)
  } catch (err) {
    console.error('Failed to load meals:', err.message)
    res.status(500).json({ error: 'Failed to load meals' })
  }
})

// GET /api/meals/today - get today's meals with totals.
// The day is the caller's LOCAL calendar day (?date=YYYY-MM-DD, defaulting to
// the server's current UTC day). The old 30-hour trailing window disagreed
// with the frontend's local-day filter, so the same session showed different
// totals on different pages.
router.get('/today', authMiddleware, async (req, res) => {
  try {
    const range = localDayRange(req.query.date, req.query.tzOffset) || (() => {
      const now = new Date()
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
    })()

    const [meals, user] = await Promise.all([
      prisma.meal.findMany({
        where: {
          userId: req.userId,
          date: { gte: range.start, lt: range.end }
        },
        orderBy: { date: 'asc' }
      }),
      prisma.user.findUnique({
        where: { id: req.userId },
        select: { calorieGoal: true }
      })
    ])

    // Calculate totals
    const totals = meals.reduce((acc, meal) => ({
      totalCalories: acc.totalCalories + (meal.calories || 0),
      protein: acc.protein + (meal.protein || 0),
      carbs: acc.carbs + (meal.carbs || 0),
      fat: acc.fat + (meal.fat || 0),
    }), { totalCalories: 0, protein: 0, carbs: 0, fat: 0 })

    // Group by meal type
    const grouped = {
      Breakfast: meals.filter(m => m.mealType === 'Breakfast'),
      Lunch:     meals.filter(m => m.mealType === 'Lunch'),
      Dinner:    meals.filter(m => m.mealType === 'Dinner'),
      Snack:     meals.filter(m => m.mealType === 'Snack'),
    }

    res.set('Cache-Control', 'no-store, no-cache, must-revalidate')
    res.json({
      ...totals,
      // Turn 14 — no invented goal: null means "not onboarded yet", the
      // client renders "—". The old `|| 2000` silently showed a flat
      // 2,000 kcal goal for users who never set one.
      goalCalories: user?.calorieGoal ?? null,
      meals,
      grouped
    })
  } catch (err) {
    console.error("Failed to load today's meals:", err.message)
    res.status(500).json({ error: "Failed to load today's meals" })
  }
})

// GET /api/meals/weekly - get last 7 days nutrition
router.get('/weekly', authMiddleware, async (req, res) => {
  try {
    const now = new Date()
    const sevenDaysAgo = new Date(now)
    sevenDaysAgo.setDate(now.getDate() - 7)
    sevenDaysAgo.setHours(0, 0, 0, 0)

    const [meals, user] = await Promise.all([
      prisma.meal.findMany({
        where: {
          userId: req.userId,
          date: { gte: sevenDaysAgo }
        },
        orderBy: { date: 'asc' }
      }),
      prisma.user.findUnique({
        where: { id: req.userId },
        select: { calorieGoal: true }
      })
    ])

    const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
    const days = []
    // Turn 14 — no invented goal (see /today above): null, not 2000.
    const goal = user?.calorieGoal ?? null

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(now.getDate() - i)
      const dateStr = d.toISOString().split('T')[0]
      
      const dayMeals = meals.filter(m => m.date.toISOString().split('T')[0] === dateStr)
      
      days.push({
        day:     dayNames[d.getDay()],
        cal:     Math.round(dayMeals.reduce((a, m) => a + m.calories, 0)),
        protein: Math.round(dayMeals.reduce((a, m) => a + m.protein, 0)),
        carbs:   Math.round(dayMeals.reduce((a, m) => a + m.carbs, 0)),
        fat:     Math.round(dayMeals.reduce((a, m) => a + m.fat, 0)),
        goal:    goal
      })
    }
    res.json(days)
  } catch (err) {
    console.error('Failed to load weekly meals:', err.message)
    res.status(500).json({ error: 'Failed to load weekly meals' })
  }
})

// POST /api/meals - log a new meal
//
// Turn 21 — idempotency (duplicate-logging bug). The frontend used to fire
// one POST per click with no in-flight lock, and this handler created a row
// per POST unconditionally — so a double-click, a retry after a lost
// response, or a slow network logged the same meal twice, three times, …
// A client now sends one Idempotency-Key per *intended* submission and
// reuses it only when retrying that same submission. A repeat delivery of
// the same (user, key) returns the original meal with 200 + the replay
// header instead of creating a second row. A new key — including logging
// the same food again on purpose — always creates a new row. Without a key
// (old clients) behaviour is unchanged: one POST, one row.
// Two concurrent deliveries of the same key race on the UNIQUE(userId, key)
// row: the loser gets P2002 inside the transaction (which rolls its meal
// back) and is served the winner's meal, so even a true race creates one.
router.post('/', authMiddleware, async (req, res) => {
  try {
    const normalized = normalizeMealInput(req.body)
    if (normalized.error)
      return res.status(400).json({ error: normalized.error })

    const rawKey = req.headers['idempotency-key']
    const key = typeof rawKey === 'string' ? rawKey.trim() : ''
    if (rawKey !== undefined && (key.length < 1 || key.length > 128))
      return res.status(400).json({ error: 'Idempotency-Key must be 1–128 characters' })

    const hasIdempotency = key.length > 0 && prisma.mealIdempotency
    if (hasIdempotency) {
      const existing = await prisma.mealIdempotency.findUnique({
        where: { userId_key: { userId: req.userId, key } },
        include: { meal: true },
      })
      if (existing?.meal) {
        res.set('X-Idempotency-Replayed', 'true')
        return res.status(200).json(existing.meal)
      }
    }

    let meal
    try {
      meal = await prisma.$transaction(async (tx) => {
        const created = await tx.meal.create({
          data: { userId: req.userId, ...normalized.value }
        })
        if (hasIdempotency) {
          await tx.mealIdempotency.create({
            data: { userId: req.userId, key, mealId: created.id }
          })
        }
        return created
      })
    } catch (err) {
      // Lost race on the same key: the other delivery already stored its
      // meal (our row rolled back with the transaction). Serve theirs.
      if (hasIdempotency && err?.code === 'P2002') {
        const existing = await prisma.mealIdempotency.findUnique({
          where: { userId_key: { userId: req.userId, key } },
          include: { meal: true },
        })
        if (existing?.meal) {
          res.set('X-Idempotency-Replayed', 'true')
          return res.status(200).json(existing.meal)
        }
      }
      throw err
    }

    // Auto award badges after logging meal
    await checkAndAwardBadges(req.userId)

    res.status(201).json(meal)
  } catch (err) {
    console.error('Create meal error:', err.message)
    res.status(500).json({ error: 'Failed to log meal' })
  }
})

// DELETE /api/meals/:id - delete a meal. Idempotent (Turn 21): deleting an
// entry that is already gone returns 200 alreadyDeleted instead of 404.
// The old 404 made the frontend treat a repeat delete as a failure and
// silently restore the entry (the "automatic undo" bug) — a second tap on
// the same delete button, or a retried request, resurrected a meal the
// server had already deleted. Scoped to the caller's own meals either way.
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    // Verify meal belongs to this user before deleting
    const meal = await prisma.meal.findFirst({
      where: { id: req.params.id, userId: req.userId }
    })
    if (!meal) return res.json({ success: true, alreadyDeleted: true })

    await prisma.meal.delete({ where: { id: req.params.id } })
    res.json({ success: true })
  } catch (err) {
    console.error('Failed to delete meal:', err.message)
    res.status(500).json({ error: 'Failed to delete meal' })
  }
})

// Helper: auto award badges after meal log. Criteria are computed from real
// logged data (UTC calendar days, same convention as /api/stats streak).
const { awardBadge, checkLegend } = require('../utils/badges')

async function checkAndAwardBadges(userId) {
  try {
    const mealCount = await prisma.meal.count({ where: { userId } })
    if (mealCount >= 1) await awardBadge(userId, 'First Bite')

    // Meal-day streak (consecutive UTC days ending today or yesterday).
    const mealDates = await prisma.meal.findMany({
      where: { userId },
      select: { date: true },
      orderBy: { date: 'desc' },
    })
    const uniqueDays = [...new Set(mealDates.map(m => m.date.toISOString().split('T')[0]))]
    let streak = 0
    if (uniqueDays.length > 0) {
      const todayStr = new Date().toISOString().split('T')[0]
      const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0]
      if (uniqueDays[0] === todayStr || uniqueDays[0] === yesterdayStr) {
        streak = 1
        for (let i = 0; i < uniqueDays.length - 1; i++) {
          const diffDays = Math.round(Math.abs(new Date(uniqueDays[i]) - new Date(uniqueDays[i + 1])) / 86400000)
          if (diffDays === 1) streak++
          else break
        }
      }
    }
    if (streak >= 7) await awardBadge(userId, 'Week Warrior')
    if (streak >= 30) await awardBadge(userId, 'Monthly Monster')

    // Protein King: 200g+ protein on each of the last 7 UTC calendar days
    // (today + previous 6, consecutive — not just any 7 days in a window).
    const today = new Date()
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
      return d.toISOString().split('T')[0]
    })
    const weekStart = new Date(`${last7Days[6]}T00:00:00.000Z`)
    const weekMeals = await prisma.meal.findMany({
      where: { userId, date: { gte: weekStart } },
      select: { date: true, protein: true },
    })
    const proteinByDay = {}
    for (const m of weekMeals) {
      const day = m.date.toISOString().split('T')[0]
      proteinByDay[day] = (proteinByDay[day] || 0) + (m.protein || 0)
    }
    if (last7Days.every(d => (proteinByDay[d] || 0) >= 200)) {
      await awardBadge(userId, 'Protein King')
    }

    await checkLegend(userId)
  } catch (err) {
    console.error('Badge check error:', err.message)
  }
}

module.exports = router
// Test hooks (do not affect use as Express middleware).
module.exports.localDayRange = localDayRange
