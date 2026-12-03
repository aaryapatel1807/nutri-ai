// Meal-plan consistency tests (Turn 12) — run with: npx vitest run lib/meal-plans.test.js
// Every day-menu must hit its plan header within 5% on calories AND protein,
// and every meal's macros must recompute exactly from lib/foods-db.js via its
// ingredient list (the single source of truth — no invented nutrition data).
import { describe, it, expect } from 'vitest'
import { FOODS } from './foods-db.js'
import { MEAL_PLANS, MEAL_PLAN_DAYS, MEAL_PLAN_MEAL_COUNT, dayTotals } from './meal-plans.js'

const BY_NAME = new Map(FOODS.map((f) => [f.name, f]))

// Ingredients are emitted as "Name" or "1.5× Name" — parse back to DB entries.
function parseIngredient(text) {
  const m = /^([\d.]+)×\s*(.+)$/.exec(text)
  if (m) return { name: m[2], factor: Number(m[1]) }
  return { name: text, factor: 1 }
}

function recomputeMeal(meal) {
  let cal = 0, p = 0, c = 0, f = 0
  for (const ing of meal.ingredients) {
    const { name, factor } = parseIngredient(ing)
    const food = BY_NAME.get(name)
    expect(food, `meal "${meal.name}" ingredient "${name}" must exist in foods-db`).toBeTruthy()
    cal += food.kcal * factor; p += food.p * factor
    c += food.c * factor; f += food.f * factor
  }
  return { cal: Math.round(cal), p: Math.round(p), c: Math.round(c), f: Math.round(f) }
}

describe('meal plans: complete 6x7 coverage', () => {
  it('has 6 plans with all 7 days, 5-6 meals per day', () => {
    expect(MEAL_PLANS).toHaveLength(6)
    for (const plan of MEAL_PLANS) {
      expect(Object.keys(plan.meals).sort()).toEqual([...MEAL_PLAN_DAYS].sort())
      for (const day of MEAL_PLAN_DAYS) {
        const meals = plan.meals[day]
        expect(meals.length, `${plan.name} ${day} should have meals`).toBeGreaterThanOrEqual(5)
        for (const meal of meals) {
          expect(meal.cal).toBeGreaterThan(0)
          expect(meal.p).toBeGreaterThanOrEqual(0)
          expect(meal.ingredients.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('counts its meals honestly', () => {
    const counted = MEAL_PLANS.reduce((a, p) => a + Object.values(p.meals).flat().length, 0)
    expect(counted).toBe(42 * 5 + 28) // 5-meal plans x2 (keto, IF) + 6-meal plans x4
    expect(MEAL_PLAN_MEAL_COUNT).toBe(counted)
    expect(counted).toBe(238)
  })
})

describe('meal plans: every day within 5% of its header (kcal + protein)', () => {
  for (const plan of MEAL_PLANS) {
    it(`${plan.name}: header is the mean of its 7 days`, () => {
      const days = MEAL_PLAN_DAYS.map((d) => dayTotals(plan, d))
      const mean = (k) => Math.round(days.reduce((a, t) => a + t[k], 0) / days.length)
      expect(plan.calories).toBe(mean('cal'))
      expect(plan.protein).toBe(mean('p'))
      expect(plan.carbs).toBe(mean('c'))
      expect(plan.fat).toBe(mean('f'))
    })

    for (const day of MEAL_PLAN_DAYS) {
      it(`${plan.name} ${day}: within 5% on kcal and protein`, () => {
        const t = dayTotals(plan, day)
        const kcalDev = Math.abs(t.cal - plan.calories) / plan.calories
        const pDev = Math.abs(t.p - plan.protein) / plan.protein
        expect(kcalDev, `${day} kcal ${t.cal} vs header ${plan.calories}`).toBeLessThanOrEqual(0.05)
        expect(pDev, `${day} protein ${t.p}g vs header ${plan.protein}g`).toBeLessThanOrEqual(0.05)
      })
    }
  }
})

describe('meal plans: one calorie per dish (single source of truth)', () => {
  it('every meal recomputes from foods-db via its ingredients', () => {
    for (const plan of MEAL_PLANS) {
      for (const day of MEAL_PLAN_DAYS) {
        for (const meal of plan.meals[day]) {
          const again = recomputeMeal(meal)
          expect(meal.cal, `${plan.name} ${day} "${meal.name}" kcal`).toBe(again.cal)
          expect(meal.p, `${plan.name} ${day} "${meal.name}" protein`).toBe(again.p)
          expect(meal.c, `${plan.name} ${day} "${meal.name}" carbs`).toBe(again.c)
          expect(meal.f, `${plan.name} ${day} "${meal.name}" fat`).toBe(again.f)
        }
      }
    }
  })

  it('keto days stay under 50g carbs', () => {
    const keto = MEAL_PLANS.find((p) => p.name === 'Keto Performance')
    for (const day of MEAL_PLAN_DAYS) {
      expect(dayTotals(keto, day).c, `keto ${day} carbs`).toBeLessThanOrEqual(50)
    }
  })

  it('no dish repeats more than twice in a plan week', () => {
    for (const plan of MEAL_PLANS) {
      const counts = new Map()
      for (const day of MEAL_PLAN_DAYS) {
        for (const meal of plan.meals[day]) counts.set(meal.name, (counts.get(meal.name) || 0) + 1)
      }
      for (const [name, n] of counts) {
        expect(n, `${plan.name} repeats "${name}" ${n}x in one week`).toBeLessThanOrEqual(2)
      }
    }
  })
})
