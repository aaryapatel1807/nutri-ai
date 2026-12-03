const express = require('express')
const router = express.Router()
const { authMiddleware } = require('../middleware/auth.middleware')
const { prisma } = require('../prisma.config')
const { validateWeight } = require('../utils/limits')

// GET /api/weight - get all weight logs for the user
router.get('/', authMiddleware, async (req, res) => {
  try {
    const logs = await prisma.weightLog.findMany({
      where: { userId: req.userId },
      orderBy: { date: 'desc' },
      take: 90 // last 90 entries
    })
    res.json(logs)
  } catch (err) {
    console.error('Get weight logs error:', err.message)
    res.status(500).json({ error: 'Failed to fetch weight logs' })
  }
})

// GET /api/weight/latest - get the most recent weight log
router.get('/latest', authMiddleware, async (req, res) => {
  try {
    const log = await prisma.weightLog.findFirst({
      where: { userId: req.userId },
      orderBy: { date: 'desc' }
    })
    res.json(log || null)
  } catch (err) {
    console.error('Get latest weight error:', err.message)
    res.status(500).json({ error: 'Failed to fetch latest weight' })
  }
})

// GET /api/weight/history - get last 30 days of weight logs
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const logs = await prisma.weightLog.findMany({
      where: { userId: req.userId, date: { gte: thirtyDaysAgo } },
      orderBy: { date: 'asc' }
    })
    res.json(logs)
  } catch (err) {
    console.error('Get weight history error:', err.message)
    res.status(500).json({ error: 'Failed to fetch weight history' })
  }
})

// POST /api/weight - log a new weight entry
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { weight } = req.body
    // Turn 11: was "any positive number" — 999999 kg passed and poisoned
    // TDEE/readiness/forecast. Frontend (LogWeight, onboarding) already
    // enforces 30–300 kg; the backend now does too.
    const { value: kg, error } = validateWeight(weight)
    if (error) return res.status(400).json({ error })

    const log = await prisma.weightLog.create({
      data: { userId: req.userId, weight: kg }
    })

    // Optionally update user's current weight field too
    await prisma.user.update({
      where: { id: req.userId },
      data: { weight: kg }
    })

    res.status(201).json(log)
  } catch (err) {
    console.error('Log weight error:', err.message)
    res.status(500).json({ error: 'Failed to log weight' })
  }
})

// PATCH /api/weight/:id - correct a weight log entry (Turn 14: the delete
// endpoint existed since Turn 4 but no UI called it, and there was no edit
// at all — a typo'd weigh-in could never be fixed). Same 30–300 kg bounds
// as POST; if the edited entry is the latest, the user's current weight
// follows it so coach/TDEE never read a stale number.
router.patch('/:id', authMiddleware, async (req, res) => {
  try {
    const log = await prisma.weightLog.findUnique({ where: { id: req.params.id } })
    if (!log) return res.status(404).json({ error: 'Log not found' })
    if (log.userId !== req.userId) return res.status(403).json({ error: 'Not authorized' })

    const { value: kg, error } = validateWeight(req.body?.weight)
    if (error) return res.status(400).json({ error })

    const updated = await prisma.weightLog.update({
      where: { id: req.params.id },
      data: { weight: kg },
    })
    await syncCurrentWeight(req.userId)
    res.json(updated)
  } catch (err) {
    console.error('Update weight log error:', err.message)
    res.status(500).json({ error: 'Failed to update weight log' })
  }
})

// DELETE /api/weight/:id - delete a weight log entry
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const log = await prisma.weightLog.findUnique({ where: { id: req.params.id } })
    if (!log) return res.status(404).json({ error: 'Log not found' })
    if (log.userId !== req.userId) return res.status(403).json({ error: 'Not authorized' })

    await prisma.weightLog.delete({ where: { id: req.params.id } })
    // If the deleted entry was the latest, the user's current weight must
    // fall back to the new latest — otherwise the coach keeps reading a
    // weight the user just deleted.
    await syncCurrentWeight(req.userId)
    res.json({ message: 'Weight log deleted' })
  } catch (err) {
    console.error('Delete weight log error:', err.message)
    res.status(500).json({ error: 'Failed to delete weight log' })
  }
})

// Point User.weight at the newest remaining log (or leave it when the user
// has no logs left — deleting history must not zero the profile weight).
async function syncCurrentWeight(userId) {
  const latest = await prisma.weightLog.findFirst({
    where: { userId },
    orderBy: { date: 'desc' },
    select: { weight: true },
  })
  if (latest) {
    await prisma.user.update({ where: { id: userId }, data: { weight: latest.weight } })
  }
}

module.exports = router
