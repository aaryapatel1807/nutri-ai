// Find candidate duplicate meal rows created by the pre-Turn-21
// duplicate-logging bug — REPORT ONLY, it never deletes anything.
//
// Usage (needs the production DATABASE_URL):
//   DATABASE_URL=... node scripts/find-duplicate-meals.js [--user <id>]
//
// A "candidate" is a group of rows for one user with the same food name,
// meal type and identical nutrition, created within 60 seconds of each
// other — the signature of one submission posted several times (double
// click / retry / slow network). Intentional repeats are NOT flagged:
// the same food logged minutes or hours apart, or with different numbers,
// never appears here.
//
// Why report-only: two identical rows 20 seconds apart can also be a user
// logging two bowls on purpose. Deleting on name+nutrition alone would
// destroy real history, so a human reviews this output and decides per
// group (e.g. keep the earliest row, delete the rest) before any repair.
const { PrismaClient } = require('@prisma/client')

const WINDOW_MS = 60 * 1000

async function main() {
  const userFilter = process.argv.includes('--user')
    ? process.argv[process.argv.indexOf('--user') + 1]
    : null
  const prisma = new PrismaClient()
  try {
    const meals = await prisma.meal.findMany({
      where: userFilter ? { userId: userFilter } : {},
      select: { id: true, userId: true, name: true, mealType: true, calories: true, protein: true, carbs: true, fat: true, createdAt: true },
      orderBy: [{ userId: 'asc' }, { createdAt: 'asc' }],
    })
    const groups = new Map()
    for (const m of meals) {
      const k = [m.userId, m.name, m.mealType, m.calories, m.protein, m.carbs, m.fat].join('|')
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(m)
    }
    let flagged = 0
    for (const [k, rows] of groups) {
      // Split into bursts: a new burst starts when the gap from the
      // previous row exceeds the window.
      let burst = [rows[0]]
      const bursts = []
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].createdAt - rows[i - 1].createdAt <= WINDOW_MS) burst.push(rows[i])
        else { bursts.push(burst); burst = [rows[i]] }
      }
      bursts.push(burst)
      for (const b of bursts) {
        if (b.length < 2) continue
        flagged++
        const [userId, name, mealType, calories] = k.split('|')
        console.log(`\nCandidate duplicate group (${b.length} rows) — user ${userId}`)
        console.log(`  ${name} · ${mealType} · ${calories} kcal`)
        for (const r of b) console.log(`    ${r.id}  createdAt ${r.createdAt.toISOString()}`)
        console.log('  Suggested repair (manual, after confirming with the user): keep the earliest row, delete the rest.')
      }
    }
    console.log(`\nScanned ${meals.length} meals, ${flagged} candidate duplicate group(s). Nothing was deleted.`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
