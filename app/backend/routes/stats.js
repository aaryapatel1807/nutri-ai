const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')

// GET /api/stats - get full user statistics
//
// Turn 19 (P0-4) — ONE streak definition, computed here and read by every
// surface (dashboard + workout page): an "active day" is a day the user
// logged a meal OR completed a workout. It used to count meal dates only
// here, while the workout page counted workout days — the two disagreed
// (dashboard "2-day streak" vs workout page "5-day streak" for the same
// user). Both pages now read this one number.
router.get('/', authMiddleware, async (req, res) => {
  try {
    const [user, totalMeals, totalWorkouts, totalBadges, mealDates, workoutDates] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.userId } }),
      prisma.meal.count({ where: { userId: req.userId } }),
      prisma.workout.count({ where: { userId: req.userId } }),
      prisma.userBadge.count({ where: { userId: req.userId } }),
      // Active days: every unique day with a meal…
      prisma.meal.findMany({
        where: { userId: req.userId },
        select: { date: true },
        orderBy: { date: 'desc' }
      }),
      // …or a completed workout.
      prisma.workout.findMany({
        where: { userId: req.userId },
        select: { completedAt: true },
        orderBy: { completedAt: 'desc' }
      }),
    ])

    // Group dates by day (YYYY-MM-DD) to count unique days
    const uniqueDays = [...new Set([
      ...mealDates.map(m => m.date.toISOString().split('T')[0]),
      ...workoutDates.map(w => w.completedAt.toISOString().split('T')[0]),
    ])].sort().reverse()
    
    let streak = 0
    if (uniqueDays.length > 0) {
      const todayStr = new Date().toISOString().split('T')[0]
      const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0]
      
      // Start checking from the most recent entry
      let currentIdx = 0
      
      // If the most recent log isn't today or yesterday, streak is broken
      if (uniqueDays[0] !== todayStr && uniqueDays[0] !== yesterdayStr) {
        streak = 0
      } else {
        streak = 1
        for (let i = 0; i < uniqueDays.length - 1; i++) {
          const current = new Date(uniqueDays[i])
          const previous = new Date(uniqueDays[i + 1])
          const diffTime = Math.abs(current - previous)
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
          
          if (diffDays === 1) {
            streak++
          } else {
            break
          }
        }
      }
    }

    res.json({
      totalMeals,
      totalWorkouts,
      totalBadges,
      streak,
      memberSince: user?.createdAt,
      // Turn 14 — no invented goals: null means "not onboarded yet".
      calorieGoal: user?.calorieGoal ?? null,
      proteinGoal: user?.proteinGoal ?? null,
      carbGoal:    user?.carbGoal    ?? null,
      fatGoal:     user?.fatGoal     ?? null,
    })
  } catch (err) {
    console.error('Failed to load stats:', err.message)
    res.status(500).json({ error: 'Failed to load stats' })
  }
})

module.exports = router
