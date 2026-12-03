// ─── NutriAI meal plans (Turn 12) ──────────────────────────────────────────
// Every dish's calories/macros are COMPUTED from lib/foods-db.js — the single
// source of truth. A dish lists its components as [food name, portion factor]
// and dish() sums the database values, so the same dish can never show two
// different calorie counts in different parts of the app. Plan headers
// (calories/protein/carbs/fat) are the rounded MEAN of the plan's 7 day-menus,
// recomputed from the actual meals — never typed by hand.
// Verification: lib/meal-plans.test.js asserts all 6 plans x 7 days exist and
// every day lands within 5% of its plan header on calories AND protein.

import { FOODS } from './foods-db.js'
import { photoForFood } from './recipe-photos.js'

const BY_NAME = new Map(FOODS.map((f) => [f.name, f]))

export const MEAL_PLAN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Build one meal from food-database components: parts = [[food name, portion factor]].
 * Macros are summed from the database and rounded, so the displayed numbers
 * always match the single source of truth. */
function dish(time, type, name, prep, parts) {
  let cal = 0, p = 0, c = 0, f = 0
  const ingredients = []
  for (const [foodName, factor] of parts) {
    const food = BY_NAME.get(foodName)
    if (!food) throw new Error(`meal-plans: unknown food "${foodName}" in dish "${name}"`)
    cal += food.kcal * factor; p += food.p * factor; c += food.c * factor; f += food.f * factor
    ingredients.push(factor === 1 ? foodName : `${factor}× ${foodName}`)
  }
  // Turn 15: photo is the first component's real photo when one exists
  // (lib/recipe-photos.js, existing repo assets only); otherwise null and
  // the UI keeps the food emoji. The emoji stays as the fallback.
  return { time, type, name, cal: Math.round(cal), p: Math.round(p), c: Math.round(c), f: Math.round(f), emoji: BY_NAME.get(parts[0][0]).emoji, photo: photoForFood(parts[0][0]), ingredients, prep }
}

/** Rounded mean of a plan's 7 day-menus — the plan header, recomputed from meals. */
function planHeader(meals) {
  const days = Object.values(meals)
  const avg = (k) => Math.round(days.reduce((a, d) => a + d.reduce((x, m) => x + m[k], 0), 0) / days.length)
  return { calories: avg('cal'), protein: avg('p'), carbs: avg('c'), fat: avg('f') }
}

/** Totals for one day-menu: { cal, p, c, f }. */
export function dayTotals(plan, day) {
  const meals = plan.meals?.[day] || []
  return meals.reduce((a, m) => ({ cal: a.cal + m.cal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }), { cal: 0, p: 0, c: 0, f: 0 })
}

export const MEAL_PLANS = [
  {
    id:1, name:'Muscle Building', emoji:'💪', duration:'8 weeks',
    calories:2575, protein:180, carbs:222, fat:113,
    difficulty:'Intermediate', goal:'Hypertrophy',
    color:'#FFB020', glow:'rgba(255,176,32,0.3)',
    tags:['High Protein', 'Calorie Surplus', 'Bulking'],
    description:'Optimized macros for maximum muscle growth with clean calorie surplus',
    meals:{
      Monday:[
        dish('7:00 AM', 'Breakfast', 'Protein Oatmeal Bowl', 10, [['Protein Oatmeal Bowl', 1]]),
        dish('10:00 AM', 'Snack', 'Greek Yogurt + Berries', 2, [['Greek Yogurt', 1], ['Mixed Fruit Bowl', 1]]),
        dish('1:00 PM', 'Lunch', 'Prawns Curry + Rice', 30, [['Prawns Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Smoothie Bowl', 8, [['Smoothie Bowl', 1]]),
        dish('7:00 PM', 'Dinner', 'Mince + Cheesy Veggies', 20, [['Chicken Keema (1 bowl)', 1], ['Grilled Veggies', 1.5], ['Cheese Slice (1)', 2]]),
        dish('9:00 PM', 'Night', 'Cottage Cheese + Walnuts (Light)', 2, [['Cottage Cheese Bowl', 0.5], ['Walnuts (30g)', 0.5]]),
      ],
      Tuesday:[
        dish('7:00 AM', 'Breakfast', 'Pancakes + Protein Shake', 12, [['Pancakes (3)', 1], ['Protein Shake', 1]]),
        dish('10:00 AM', 'Snack', 'Boiled Eggs + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 1]]),
        dish('1:00 PM', 'Lunch', 'Chicken Rice Power Bowl', 25, [['Grilled Chicken Breast', 1.5], ['Brown Rice (1 bowl)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Apple + Peanut Butter', 2, [['Apple', 1], ['Peanuts (30g)', 1]]),
        dish('7:00 PM', 'Dinner', 'Soya Chaap + Roti + Salad', 20, [['Soya Chaap (100g)', 2], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:00 PM', 'Night', 'Night Cheese', 1, [['Cheese Slice (1)', 2]]),
      ],
      Wednesday:[
        dish('7:00 AM', 'Breakfast', 'Eggs + Paneer Scramble', 12, [['Fried Eggs (2)', 1], ['Paneer Bhurji (1 bowl)', 1]]),
        dish('10:00 AM', 'Snack', 'Paneer Tikka Bites', 10, [['Paneer Tikka (100g)', 1]]),
        dish('1:00 PM', 'Lunch', 'Grilled Fish + Rice + Salad', 25, [['Grilled Fish (100g)', 2], ['Brown Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Trail Mix Bar', 0, [['Mixed Trail Mix (40g)', 1], ['Peanuts (30g)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Macher Jhol + Rice', 30, [['Macher Jhol (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:00 PM', 'Night', 'Milk + Peanut Butter', 2, [['Milk - Whole (1 glass)', 1], ['Peanut Butter Toast (2)', 0.25]]),
      ],
      Thursday:[
        dish('7:00 AM', 'Breakfast', 'Masala Dosa + Sambar + Curd', 20, [['Dosa - Masala (1)', 1], ['Sambar (1 bowl)', 1], ['Curd (1 bowl)', 1]]),
        dish('10:00 AM', 'Snack', 'Cheese Slices', 1, [['Cheese Slice (1)', 2]]),
        dish('1:00 PM', 'Lunch', 'Tandoori Chicken + Cheese', 20, [['Tandoori Chicken (leg)', 1.5], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Almonds + Walnuts', 1, [['Almonds (30g)', 1], ['Walnuts (30g)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Goan Fish Curry + Rice', 30, [['Goan Fish Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:00 PM', 'Night', 'Yogurt Protein Pudding', 5, [['Whey + Milk Shake', 0.5], ['Greek Yogurt', 1]]),
      ],
      Friday:[
        dish('7:00 AM', 'Breakfast', 'Fried Eggs + Paneer', 10, [['Fried Eggs (2)', 1], ['Paneer (100g)', 1]]),
        dish('10:00 AM', 'Snack', 'Protein Shake + Apple', 3, [['Protein Shake', 1], ['Apple', 1]]),
        dish('1:00 PM', 'Lunch', 'Soya Chaap + Dal + Roti', 25, [['Soya Chaap (100g)', 1.5], ['Dal Tadka (1 bowl)', 1], ['Roti (2 pieces)', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Sattu Sharbat', 5, [['Sattu Sharbat (1 glass)', 1.5]]),
        dish('7:00 PM', 'Dinner', 'Mince + Cheesy Veggies', 20, [['Chicken Keema (1 bowl)', 1], ['Grilled Veggies', 1.5], ['Cheese Slice (1)', 2]]),
        dish('9:00 PM', 'Night', 'Golden Milk', 5, [['Milk - Toned (1 glass)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Saturday:[
        dish('7:00 AM', 'Breakfast', 'Smoothie Bowl + Whey Shake', 8, [['Smoothie Bowl', 1], ['Protein Shake', 1]]),
        dish('10:00 AM', 'Snack', 'Boiled Eggs + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 1]]),
        dish('1:00 PM', 'Lunch', 'Grilled Fish + Rice + Salad', 25, [['Grilled Fish (100g)', 2], ['Brown Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Walnuts', 0, [['Walnuts (30g)', 1.5]]),
        dish('7:00 PM', 'Dinner', 'Meen Moilee + Rice', 30, [['Meen Moilee (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:00 PM', 'Night', 'Curd + Almonds', 2, [['Curd (1 bowl)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Sunday:[
        dish('7:00 AM', 'Breakfast', 'Boiled Eggs + Paneer', 8, [['Boiled Eggs (3)', 1], ['Paneer (100g)', 0.75]]),
        dish('10:00 AM', 'Snack', 'Sprouts Chaat', 5, [['Sprouts Chaat (1 bowl)', 1]]),
        dish('1:00 PM', 'Lunch', 'Chicken + Veg Pasta', 20, [['Whole Wheat Pasta (1 bowl)', 1.5], ['Grilled Chicken Breast', 1.5], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Pre-Workout', 'Banana + Almonds', 2, [['Banana', 1], ['Almonds (30g)', 1]]),
        dish('7:00 PM', 'Dinner', 'Mutton Yakhni + Rice', 30, [['Mutton Yakhni (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:00 PM', 'Night', 'Boiled Egg + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 0.5]]),
      ],
    }
  },
  {
    id:2, name:'Fat Loss Shred', emoji:'🔥', duration:'12 weeks',
    calories:1608, protein:163, carbs:95, fat:69,
    difficulty:'Advanced', goal:'Fat Loss',
    color:'#FF6B5E', glow:'rgba(255,107,94,0.3)',
    tags:['Calorie Deficit', 'High Protein', 'Low Carb'],
    description:'Aggressive fat loss while preserving lean muscle mass',
    meals:{
      Monday:[
        dish('7:00 AM', 'Breakfast', 'Protein Shake + Banana', 3, [['Protein Shake', 1], ['Banana', 1]]),
        dish('10:00 AM', 'Snack', 'Protein Shake', 1, [['Protein Shake', 1]]),
        dish('1:00 PM', 'Lunch', 'Tuna Lettuce Wraps', 10, [['Grilled Fish (100g)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Snack', 'Masala Chaas', 2, [['Masala Chaas (1 glass)', 1], ['Roasted Makhana (30g)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Chicken Curry + Cheese', 25, [['Chicken Curry (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Cottage Cheese + Walnuts (Light)', 2, [['Cottage Cheese Bowl', 0.5], ['Walnuts (30g)', 0.5]]),
      ],
      Tuesday:[
        dish('7:00 AM', 'Breakfast', 'Greek Yogurt + Berries', 3, [['Greek Yogurt', 1.5], ['Mixed Fruit Bowl', 0.5]]),
        dish('10:00 AM', 'Snack', 'Chicken Tikka Bites', 10, [['Chicken Tikka (100g)', 1]]),
        dish('1:00 PM', 'Lunch', 'Chicken Tikka + Salad', 15, [['Chicken Tikka (100g)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Snack', 'Papaya + Yogurt', 3, [['Papaya (1 cup)', 1], ['Greek Yogurt', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Fish Fry + Cheese', 20, [['Fish Fry (100g)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Night Cheese', 1, [['Cheese Slice (1)', 2]]),
      ],
      Wednesday:[
        dish('7:00 AM', 'Breakfast', 'Cottage Cheese Bowl', 2, [['Cottage Cheese Bowl', 1]]),
        dish('10:00 AM', 'Snack', 'Cottage Cheese Cup', 1, [['Cottage Cheese Bowl', 0.5]]),
        dish('1:00 PM', 'Lunch', 'Grilled Fish + Salad', 20, [['Grilled Fish (100g)', 2], ['Mixed Veg Salad', 0.5]]),
        dish('4:00 PM', 'Snack', 'Dhokla + Chutney', 5, [['Dhokla (2 pcs)', 2], ['Curd (1 bowl)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Prawns Curry + Cheese', 20, [['Prawns Curry (1 bowl)', 1], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Golden Milk', 5, [['Milk - Toned (1 glass)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Thursday:[
        dish('7:00 AM', 'Breakfast', 'Greek Yogurt + Nuts', 3, [['Greek Yogurt', 1], ['Almonds (30g)', 0.5], ['Walnuts (30g)', 0.5]]),
        dish('10:00 AM', 'Snack', 'Protein Shake + Apple', 3, [['Protein Shake', 1], ['Apple', 1]]),
        dish('1:00 PM', 'Lunch', 'Fish Curry + Cheese', 20, [['Fish Curry (1 bowl)', 1], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Cucumber + Chana', 3, [['Mixed Veg Salad', 0.5], ['Boiled Chana (1 bowl)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Grilled Chicken + Veggies', 20, [['Grilled Chicken Breast', 2], ['Grilled Veggies', 0.5]]),
        dish('9:00 PM', 'Night', 'Boiled Egg + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 0.5]]),
      ],
      Friday:[
        dish('7:00 AM', 'Breakfast', 'Boiled Eggs + Salad', 10, [['Boiled Eggs (3)', 1], ['Mixed Veg Salad', 0.5]]),
        dish('10:00 AM', 'Snack', 'Fruit Bowl + Yogurt', 3, [['Mixed Fruit Bowl', 1], ['Greek Yogurt', 0.5]]),
        dish('1:00 PM', 'Lunch', 'Chicken Keema + Cheese', 20, [['Chicken Keema (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Roasted Chana + Buttermilk', 2, [['Roasted Chana (30g)', 1], ['Buttermilk (1 glass)', 1]]),
        dish('7:00 PM', 'Dinner', 'Grilled Chicken + Salad', 20, [['Grilled Chicken Breast', 2], ['Mixed Veg Salad', 0.5]]),
        dish('9:00 PM', 'Night', 'Greek Yogurt', 1, [['Greek Yogurt', 1]]),
      ],
      Saturday:[
        dish('7:00 AM', 'Breakfast', 'Egg White Omelette + Eggs', 12, [['Omelette - Veg (2 eggs)', 1], ['Boiled Eggs (3)', 0.5]]),
        dish('10:00 AM', 'Snack', 'Masala Chaas', 2, [['Masala Chaas (1 glass)', 1], ['Roasted Makhana (30g)', 0.5]]),
        dish('1:00 PM', 'Lunch', 'Tuna Lettuce Wraps', 10, [['Grilled Fish (100g)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('4:00 PM', 'Snack', 'Roasted Makhana', 2, [['Roasted Makhana (30g)', 1.5]]),
        dish('7:00 PM', 'Dinner', 'Grilled Fish + Veggies', 20, [['Grilled Fish (100g)', 2.5], ['Grilled Veggies', 0.5]]),
        dish('9:00 PM', 'Night', 'Curd + Almonds', 2, [['Curd (1 bowl)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Sunday:[
        dish('7:00 AM', 'Breakfast', 'Boiled Eggs + Cheese + Salad', 10, [['Boiled Eggs (3)', 1], ['Cheese Slice (1)', 1], ['Mixed Veg Salad', 0.5]]),
        dish('10:00 AM', 'Snack', 'Protein Shake', 1, [['Protein Shake', 1]]),
        dish('1:00 PM', 'Lunch', 'Grilled Chicken + Salad', 20, [['Grilled Chicken Breast', 2], ['Mixed Veg Salad', 0.5]]),
        dish('4:00 PM', 'Snack', 'Guava + Roasted Chana', 2, [['Guava', 1], ['Roasted Chana (30g)', 1]]),
        dish('7:00 PM', 'Dinner', 'Chicken 65 + Cheese', 20, [['Chicken 65 (100g)', 0.75], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Haldi Doodh (Light)', 5, [['Milk - Toned (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
    }
  },
  {
    id:3, name:'Vegetarian Power', emoji:'🥦', duration:'6 weeks',
    calories:2380, protein:116, carbs:306, fat:82,
    difficulty:'Beginner', goal:'Maintenance + Health',
    color:'#B5E5F2', glow:'rgba(253,186,116,0.3)',
    tags:['Vegetarian', 'Plant Based', 'High Fiber'],
    description:'Complete plant-based nutrition with all essential amino acids',
    meals:{
      Monday:[
        dish('8:00 AM', 'Breakfast', 'Greek Yogurt Parfait + Oats', 5, [['Greek Yogurt Parfait', 1], ['Oats - Plain (40g)', 1]]),
        dish('11:00 AM', 'Snack', 'Guava + Roasted Chana', 2, [['Guava', 1], ['Roasted Chana (30g)', 1]]),
        dish('2:00 PM', 'Lunch', 'Tofu Stir Fry + Quinoa', 20, [['Tofu Stir Fry (1 bowl)', 1.5], ['Quinoa Bowl', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Sattu Sharbat', 5, [['Sattu Sharbat (1 glass)', 1.5]]),
        dish('8:00 PM', 'Dinner', 'Dum Aloo + Roti + Curd', 25, [['Dum Aloo (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Curd (1 bowl)', 1]]),
        dish('10:00 PM', 'Night', 'Haldi Doodh (Light)', 5, [['Milk - Toned (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
      Tuesday:[
        dish('8:00 AM', 'Breakfast', 'Greek Yogurt Parfait + Oats', 5, [['Greek Yogurt Parfait', 1], ['Oats - Plain (40g)', 1]]),
        dish('11:00 AM', 'Snack', 'Almonds + Masala Chai', 2, [['Almonds (30g)', 1], ['Masala Chai (1 cup)', 0.5]]),
        dish('2:00 PM', 'Lunch', 'Curd Rice + Paneer Tikka', 15, [['Curd Rice (1 bowl)', 1], ['Paneer Tikka (100g)', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Sattu Sharbat', 5, [['Sattu Sharbat (1 glass)', 1.5]]),
        dish('8:00 PM', 'Dinner', 'Khichdi + Curd + Paneer', 25, [['Khichdi (1 bowl)', 1.5], ['Curd (1 bowl)', 1], ['Paneer (100g)', 0.5]]),
        dish('10:00 PM', 'Night', 'Curd + Almonds', 2, [['Curd (1 bowl)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Wednesday:[
        dish('8:00 AM', 'Breakfast', 'Paneer Bhurji + Roti', 20, [['Paneer Bhurji (1 bowl)', 1], ['Roti (2 pieces)', 1]]),
        dish('11:00 AM', 'Snack', 'Cucumber + Chana', 3, [['Mixed Veg Salad', 0.5], ['Boiled Chana (1 bowl)', 0.5]]),
        dish('2:00 PM', 'Lunch', 'Dal Makhani + Paneer + Roti', 30, [['Dal Makhani (1 bowl)', 1], ['Paneer (100g)', 1], ['Roti (2 pieces)', 1]]),
        dish('5:00 PM', 'Snack', 'Smoothie Bowl', 8, [['Smoothie Bowl', 1]]),
        dish('8:00 PM', 'Dinner', 'Sai Bhaji + Roti + Curd', 25, [['Sai Bhaji (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Curd (1 bowl)', 1]]),
        dish('10:00 PM', 'Night', 'Greek Yogurt + Walnuts', 1, [['Greek Yogurt', 0.5], ['Walnuts (30g)', 0.5]]),
      ],
      Thursday:[
        dish('8:00 AM', 'Breakfast', 'Pesarattu + Curd', 15, [['Pesarattu (1)', 1], ['Curd (1 bowl)', 1], ['Roasted Chana (30g)', 1]]),
        dish('11:00 AM', 'Snack', 'Roasted Chana + Buttermilk', 2, [['Roasted Chana (30g)', 1], ['Buttermilk (1 glass)', 1]]),
        dish('2:00 PM', 'Lunch', 'Tomato Rice + Curd + Sprouts', 20, [['Tomato Rice (1 bowl)', 1], ['Curd (1 bowl)', 1], ['Sprouts Chaat (1 bowl)', 1]]),
        dish('5:00 PM', 'Snack', 'Dahi Bhalla', 5, [['Dahi Bhalla (2)', 1], ['Curd (1 bowl)', 0.5]]),
        dish('8:00 PM', 'Dinner', 'Thukpa + Paneer', 25, [['Thukpa (1 bowl)', 1.5], ['Paneer (100g)', 0.5], ['Mixed Veg Salad', 1]]),
        dish('10:00 PM', 'Night', 'Golden Milk', 5, [['Milk - Toned (1 glass)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Friday:[
        dish('8:00 AM', 'Breakfast', 'Smoothie Bowl + Whey Shake', 8, [['Smoothie Bowl', 1], ['Protein Shake', 1]]),
        dish('11:00 AM', 'Snack', 'Mango + Curd', 3, [['Mango (1 cup)', 1], ['Curd (1 bowl)', 1]]),
        dish('2:00 PM', 'Lunch', 'Paneer Tikka Roll + Salad', 15, [['Roll - Paneer Tikka', 1], ['Mixed Veg Salad', 1], ['Curd (1 bowl)', 0.5]]),
        dish('5:00 PM', 'Snack', 'Almonds + Walnuts', 1, [['Almonds (30g)', 1], ['Walnuts (30g)', 0.5]]),
        dish('8:00 PM', 'Dinner', 'Kala Chana + Roti + Salad', 25, [['Kala Chana (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('10:00 PM', 'Night', 'Paneer Cubes', 1, [['Paneer (100g)', 0.5]]),
      ],
      Saturday:[
        dish('8:00 AM', 'Breakfast', 'Pancakes + Protein Shake', 12, [['Pancakes (3)', 1], ['Protein Shake', 1]]),
        dish('11:00 AM', 'Snack', 'Fruit Bowl + Yogurt', 3, [['Mixed Fruit Bowl', 1], ['Greek Yogurt', 0.5]]),
        dish('2:00 PM', 'Lunch', 'Jhunka Bhakar + Curd', 25, [['Jhunka Bhakar (1 plate)', 1], ['Curd (1 bowl)', 1]]),
        dish('5:00 PM', 'Snack', 'Apple + Peanut Butter', 2, [['Apple', 1], ['Peanuts (30g)', 1]]),
        dish('8:00 PM', 'Dinner', 'Rajma + Rice + Salad', 30, [['Rajma Chawal (1 plate)', 1], ['Mixed Veg Salad', 1], ['Paneer (100g)', 0.5]]),
        dish('10:00 PM', 'Night', 'Turmeric Doodh', 5, [['Milk - Whole (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
      Sunday:[
        dish('8:00 AM', 'Breakfast', 'Protein Oatmeal Bowl', 10, [['Protein Oatmeal Bowl', 1]]),
        dish('11:00 AM', 'Snack', 'Trail Mix Bar', 0, [['Mixed Trail Mix (40g)', 1], ['Peanuts (30g)', 0.5]]),
        dish('2:00 PM', 'Lunch', 'Vangi Bath + Curd + Chana', 25, [['Vangi Bath (1 bowl)', 1], ['Curd (1 bowl)', 1], ['Boiled Chana (1 bowl)', 0.5]]),
        dish('5:00 PM', 'Snack', 'Sprouts Chaat', 5, [['Sprouts Chaat (1 bowl)', 1]]),
        dish('8:00 PM', 'Dinner', 'Chana Masala + Roti + Curd', 25, [['Chana Masala (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Curd (1 bowl)', 1]]),
        dish('10:00 PM', 'Night', 'Milk + Peanut Butter', 2, [['Milk - Whole (1 glass)', 1], ['Peanut Butter Toast (2)', 0.25]]),
      ],
    }
  },
  {
    id:4, name:'Keto Performance', emoji:'⚡', duration:'4 weeks',
    calories:1817, protein:164, carbs:34, fat:116,
    difficulty:'Advanced', goal:'Ketosis + Energy',
    color:'#FFD700', glow:'rgba(255,215,0,0.3)',
    tags:['Keto', 'Zero Carb', 'Fat Adapted'],
    description:'Ultra-low carb ketogenic diet for metabolic flexibility and mental clarity',
    meals:{
      Monday:[
        dish('9:00 AM', 'Breakfast', 'Masala Omelette + Cheese', 12, [['Omelette - Veg (2 eggs)', 1], ['Cheese Slice (1)', 1], ['Paneer (100g)', 0.5]]),
        dish('1:00 PM', 'Lunch', 'Chicken Keema + Cheese', 20, [['Chicken Keema (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Cottage Cheese Cup', 1, [['Cottage Cheese Bowl', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Tandoori Chicken + Salad', 20, [['Tandoori Chicken (leg)', 2], ['Mixed Veg Salad', 0.25]]),
        dish('9:00 PM', 'Night', 'Boiled Egg + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 0.5]]),
      ],
      Tuesday:[
        dish('9:00 AM', 'Breakfast', 'Fried Eggs + Paneer', 10, [['Fried Eggs (2)', 1], ['Paneer (100g)', 1]]),
        dish('1:00 PM', 'Lunch', 'Grilled Chicken + Salad', 20, [['Grilled Chicken Breast', 2], ['Mixed Veg Salad', 0.5]]),
        dish('4:00 PM', 'Snack', 'Boiled Eggs + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 1]]),
        dish('7:00 PM', 'Dinner', 'Mutton Rogan Josh + Cheese', 30, [['Mutton Rogan Josh (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Greek Yogurt + Walnuts', 1, [['Greek Yogurt', 0.5], ['Walnuts (30g)', 0.5]]),
      ],
      Wednesday:[
        dish('9:00 AM', 'Breakfast', 'Egg Bhurji + Cheese', 10, [['Egg Bhurji (2 eggs)', 1], ['Cheese Slice (1)', 2]]),
        dish('1:00 PM', 'Lunch', 'Chicken Tikka + Cheese', 15, [['Chicken Tikka (100g)', 2], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Cheese Slices', 1, [['Cheese Slice (1)', 2]]),
        dish('7:00 PM', 'Dinner', 'Chicken Curry + Cheese', 25, [['Chicken Curry (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('9:00 PM', 'Night', 'Night Cheese', 1, [['Cheese Slice (1)', 2]]),
      ],
      Thursday:[
        dish('9:00 AM', 'Breakfast', 'Boiled Eggs + Paneer', 8, [['Boiled Eggs (3)', 1], ['Paneer (100g)', 0.75]]),
        dish('1:00 PM', 'Lunch', 'Chicken Keema + Cheese', 20, [['Chicken Keema (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Almonds + Walnuts', 1, [['Almonds (30g)', 1], ['Walnuts (30g)', 0.5]]),
        dish('7:00 PM', 'Dinner', 'Grilled Chicken + Veggies', 20, [['Grilled Chicken Breast', 2], ['Grilled Veggies', 0.5]]),
        dish('9:00 PM', 'Night', 'Cottage Cheese + Walnuts (Light)', 2, [['Cottage Cheese Bowl', 0.5], ['Walnuts (30g)', 0.5]]),
      ],
      Friday:[
        dish('9:00 AM', 'Breakfast', 'Eggs + Paneer Scramble', 12, [['Fried Eggs (2)', 1], ['Paneer Bhurji (1 bowl)', 1]]),
        dish('1:00 PM', 'Lunch', 'Tandoori Chicken + Cheese', 20, [['Tandoori Chicken (leg)', 1.5], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Walnuts', 0, [['Walnuts (30g)', 1.5]]),
        dish('7:00 PM', 'Dinner', 'Grilled Chicken + Salad', 20, [['Grilled Chicken Breast', 2], ['Mixed Veg Salad', 0.5]]),
        dish('9:00 PM', 'Night', 'Paneer Cubes', 1, [['Paneer (100g)', 0.5]]),
      ],
      Saturday:[
        dish('9:00 AM', 'Breakfast', 'Fried Eggs + Paneer', 10, [['Fried Eggs (2)', 1], ['Paneer (100g)', 1]]),
        dish('1:00 PM', 'Lunch', 'Mutton Yakhni + Cheese', 25, [['Mutton Yakhni (1 bowl)', 1], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Protein Shake', 1, [['Protein Shake', 1]]),
        dish('7:00 PM', 'Dinner', 'Tandoori Chicken + Salad', 20, [['Tandoori Chicken (leg)', 2], ['Mixed Veg Salad', 0.25]]),
        dish('9:00 PM', 'Night', 'Walnuts + Almonds', 1, [['Walnuts (30g)', 0.5], ['Almonds (30g)', 0.5]]),
      ],
      Sunday:[
        dish('9:00 AM', 'Breakfast', 'Cheese Omelette', 12, [['Omelette - Veg (2 eggs)', 1], ['Cheese Slice (1)', 2], ['Fried Eggs (2)', 0.5]]),
        dish('1:00 PM', 'Lunch', 'Fish Curry + Cheese', 20, [['Fish Curry (1 bowl)', 1], ['Cheese Slice (1)', 1]]),
        dish('4:00 PM', 'Snack', 'Cheese Slices', 1, [['Cheese Slice (1)', 2]]),
        dish('7:00 PM', 'Dinner', 'Grilled Fish + Veggies', 20, [['Grilled Fish (100g)', 2.5], ['Grilled Veggies', 0.5]]),
        dish('9:00 PM', 'Night', 'Almonds + Cheese', 1, [['Almonds (30g)', 0.5], ['Cheese Slice (1)', 0.5]]),
      ],
    }
  },
  {
    id:5, name:'Indian Fusion', emoji:'🍛', duration:'4 weeks',
    calories:2289, protein:107, carbs:308, fat:73,
    difficulty:'Beginner', goal:'Balanced Health',
    color:'#9DCE2C', glow:'rgba(157,206,44,0.3)',
    tags:['Indian', 'Balanced', 'Cultural'],
    description:'Traditional Indian meals optimized for complete nutrition and fitness',
    meals:{
      Monday:[
        dish('7:30 AM', 'Breakfast', 'Egg Bhurji + Whole Wheat Toast', 12, [['Egg Bhurji (2 eggs)', 1], ['Bread - Whole Wheat (2)', 1]]),
        dish('10:30 AM', 'Snack', 'Roasted Chana + Buttermilk', 2, [['Roasted Chana (30g)', 1], ['Buttermilk (1 glass)', 1]]),
        dish('1:30 PM', 'Lunch', 'Curd Rice + Paneer Tikka', 15, [['Curd Rice (1 bowl)', 1], ['Paneer Tikka (100g)', 1], ['Mixed Veg Salad', 1]]),
        dish('4:30 PM', 'Snack', 'Sattu Sharbat', 5, [['Sattu Sharbat (1 glass)', 1.5]]),
        dish('7:30 PM', 'Dinner', 'Horse Gram + Rice + Salad', 25, [['Horse Gram - Kulthi (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:30 PM', 'Night', 'Haldi Doodh (Light)', 5, [['Milk - Toned (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
      Tuesday:[
        dish('7:30 AM', 'Breakfast', 'Upma + Sambar + Paneer', 18, [['Upma (1 bowl)', 1], ['Sambar (1 bowl)', 1], ['Paneer (100g)', 0.5]]),
        dish('10:30 AM', 'Snack', 'Guava + Roasted Chana', 2, [['Guava', 1], ['Roasted Chana (30g)', 1]]),
        dish('1:30 PM', 'Lunch', 'Chicken Kathi Roll + Salad', 15, [['Roll - Chicken Kathi', 1], ['Mixed Veg Salad', 1], ['Curd (1 bowl)', 0.5]]),
        dish('4:30 PM', 'Snack', 'Sprouts Chaat', 5, [['Sprouts Chaat (1 bowl)', 1]]),
        dish('7:30 PM', 'Dinner', 'Sai Bhaji + Roti + Curd', 25, [['Sai Bhaji (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Curd (1 bowl)', 1]]),
        dish('9:30 PM', 'Night', 'Turmeric Doodh', 5, [['Milk - Whole (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
      Wednesday:[
        dish('7:30 AM', 'Breakfast', 'Akki Roti + Curd + Eggs', 15, [['Akki Roti (2)', 1], ['Curd (1 bowl)', 1], ['Boiled Eggs (3)', 0.5]]),
        dish('10:30 AM', 'Snack', 'Jaljeera + Chana', 3, [['Jaljeera (1 glass)', 1], ['Roasted Chana (30g)', 1]]),
        dish('1:30 PM', 'Lunch', 'Mutton Yakhni + Cheese', 25, [['Mutton Yakhni (1 bowl)', 1], ['Cheese Slice (1)', 1]]),
        dish('4:30 PM', 'Snack', 'Dahi Bhalla', 5, [['Dahi Bhalla (2)', 1], ['Curd (1 bowl)', 0.5]]),
        dish('7:30 PM', 'Dinner', 'Dalma + Rice + Salad', 25, [['Dalma (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:30 PM', 'Night', 'Curd + Almonds', 2, [['Curd (1 bowl)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Thursday:[
        dish('7:30 AM', 'Breakfast', 'Besan Chilla + Curd', 12, [['Besan Chilla (2)', 1], ['Curd (1 bowl)', 1]]),
        dish('10:30 AM', 'Snack', 'Mango + Curd', 3, [['Mango (1 cup)', 1], ['Curd (1 bowl)', 1]]),
        dish('1:30 PM', 'Lunch', 'Paneer Tikka Roll + Salad', 15, [['Roll - Paneer Tikka', 1], ['Mixed Veg Salad', 1], ['Curd (1 bowl)', 0.5]]),
        dish('4:30 PM', 'Snack', 'Chana Chaat', 8, [['Boiled Chana (1 bowl)', 1], ['Mixed Veg Salad', 0.5]]),
        dish('7:30 PM', 'Dinner', 'Khichdi + Curd + Paneer', 25, [['Khichdi (1 bowl)', 1.5], ['Curd (1 bowl)', 1], ['Paneer (100g)', 0.5]]),
        dish('9:30 PM', 'Night', 'Golden Milk', 5, [['Milk - Toned (1 glass)', 1], ['Almonds (30g)', 0.5]]),
      ],
      Friday:[
        dish('7:30 AM', 'Breakfast', 'Poha + Sprouts Chaat', 15, [['Poha (1 bowl)', 1], ['Sprouts Chaat (1 bowl)', 1]]),
        dish('10:30 AM', 'Snack', 'Roasted Makhana', 2, [['Roasted Makhana (30g)', 1.5]]),
        dish('1:30 PM', 'Lunch', 'Tomato Rice + Curd + Sprouts', 20, [['Tomato Rice (1 bowl)', 1], ['Curd (1 bowl)', 1], ['Sprouts Chaat (1 bowl)', 1]]),
        dish('4:30 PM', 'Snack', 'Aloo Chaat', 8, [['Aloo Chaat (1 plate)', 1]]),
        dish('7:30 PM', 'Dinner', 'Goan Fish Curry + Rice', 30, [['Goan Fish Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:30 PM', 'Night', 'Kesar Badam Shake (Half)', 3, [['Kesar Badam Shake', 0.5]]),
      ],
      Saturday:[
        dish('7:30 AM', 'Breakfast', 'Paneer Bhurji + Roti', 20, [['Paneer Bhurji (1 bowl)', 1], ['Roti (2 pieces)', 1]]),
        dish('10:30 AM', 'Snack', 'Jaljeera + Makhana', 3, [['Jaljeera (1 glass)', 1], ['Roasted Makhana (30g)', 1]]),
        dish('1:30 PM', 'Lunch', 'Rajma Chawal + Salad', 40, [['Rajma Chawal (1 plate)', 1], ['Mixed Veg Salad', 1], ['Curd (1 bowl)', 0.5]]),
        dish('4:30 PM', 'Snack', 'Paneer Tikka Bites', 10, [['Paneer Tikka (100g)', 1]]),
        dish('7:30 PM', 'Dinner', 'Kala Chana + Roti + Salad', 25, [['Kala Chana (1 bowl)', 1.5], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('9:30 PM', 'Night', 'Badam Milk (Half)', 3, [['Badam Milk (1 glass)', 0.5]]),
      ],
      Sunday:[
        dish('7:30 AM', 'Breakfast', 'Paneer Bhurji + Roti', 20, [['Paneer Bhurji (1 bowl)', 1], ['Roti (2 pieces)', 1]]),
        dish('10:30 AM', 'Snack', 'Buttermilk + Dry Fruits', 3, [['Buttermilk (1 glass)', 1], ['Mixed Trail Mix (40g)', 0.5]]),
        dish('1:30 PM', 'Lunch', 'Chicken Biryani + Curd', 35, [['Biryani - Chicken (1 plate)', 1], ['Curd (1 bowl)', 1]]),
        dish('4:30 PM', 'Snack', 'Bhel Puri', 5, [['Bhel Puri (1 plate)', 1]]),
        dish('7:30 PM', 'Dinner', 'Gujarati Kadhi + Rice + Salad', 25, [['Gujarati Kadhi (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Paneer (100g)', 0.5]]),
        dish('9:30 PM', 'Night', 'Haldi Doodh (Light)', 5, [['Milk - Toned (1 glass)', 1], ['Dates (4)', 0.25]]),
      ],
    }
  },
  {
    id:6, name:'Intermittent Fasting 16:8', emoji:'⏰', duration:'8 weeks',
    calories:2312, protein:176, carbs:232, fat:80,
    difficulty:'Intermediate', goal:'Fat Loss + Longevity',
    color:'#A78BFA', glow:'rgba(167,139,250,0.3)',
    tags:['IF', 'Time Restricted', 'Autophagy'],
    description:'Eating window 12pm-8pm for metabolic health and sustainable fat loss',
    meals:{
      Monday:[
        dish('12:00 PM', 'Break Fast', 'Chicken Keema + Cheese', 20, [['Chicken Keema (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('2:30 PM', 'Lunch', 'Prawns Curry + Rice', 30, [['Prawns Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Greek Yogurt + Berries', 2, [['Greek Yogurt', 1], ['Mixed Fruit Bowl', 1]]),
        dish('7:30 PM', 'Dinner', 'Soya Chaap + Roti + Salad', 20, [['Soya Chaap (100g)', 2], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('7:45 PM', 'Dessert', 'Mishti Doi + Berries', 2, [['Mishti Doi (1 bowl)', 0.5], ['Mixed Fruit Bowl', 0.5]]),
      ],
      Tuesday:[
        dish('12:00 PM', 'Break Fast', 'Prawns Curry + Rice', 30, [['Prawns Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('2:30 PM', 'Lunch', 'Soya Chaap + Dal + Roti', 25, [['Soya Chaap (100g)', 1.5], ['Dal Tadka (1 bowl)', 1], ['Roti (2 pieces)', 1]]),
        dish('5:00 PM', 'Snack', 'Protein Shake + Apple', 3, [['Protein Shake', 1], ['Apple', 1]]),
        dish('7:30 PM', 'Dinner', 'Chicken Curry + Cheese', 25, [['Chicken Curry (1 bowl)', 1.25], ['Cheese Slice (1)', 1]]),
        dish('7:45 PM', 'Dessert', 'Kheer', 5, [['Kheer (1 bowl)', 0.5], ['Mixed Fruit Bowl', 0.5]]),
      ],
      Wednesday:[
        dish('12:00 PM', 'Break Fast', 'Massive Protein Smoothie', 5, [['Protein Smoothie', 1], ['Protein Shake', 1], ['Banana', 1]]),
        dish('2:30 PM', 'Lunch', 'Tandoori Chicken + Salad + Roti', 25, [['Tandoori Chicken (leg)', 1.5], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Boiled Eggs + Cheese', 8, [['Boiled Eggs (3)', 0.5], ['Cheese Slice (1)', 1]]),
        dish('7:30 PM', 'Dinner', 'Macher Jhol + Rice', 30, [['Macher Jhol (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('7:45 PM', 'Dessert', 'Rasmalai', 2, [['Rasmalai (2)', 0.5], ['Mixed Fruit Bowl', 0.5]]),
      ],
      Thursday:[
        dish('12:00 PM', 'Break Fast', 'Chicken Tikka + Salad', 15, [['Chicken Tikka (100g)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('2:30 PM', 'Lunch', 'Chicken Rice Power Bowl', 25, [['Grilled Chicken Breast', 1.5], ['Brown Rice (1 bowl)', 1.5], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Paneer Tikka Bites', 10, [['Paneer Tikka (100g)', 1]]),
        dish('7:30 PM', 'Dinner', 'Goan Fish Curry + Rice', 30, [['Goan Fish Curry (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('7:45 PM', 'Dessert', 'Gajar ka Halwa', 5, [['Gajar ka Halwa (1 bowl)', 0.5], ['Curd (1 bowl)', 0.25]]),
      ],
      Friday:[
        dish('12:00 PM', 'Break Fast', 'Massive Protein Smoothie', 5, [['Protein Smoothie', 1], ['Protein Shake', 1], ['Banana', 1]]),
        dish('2:30 PM', 'Lunch', 'Tandoori Chicken + Salad + Roti', 25, [['Tandoori Chicken (leg)', 1.5], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Cheese Slices', 1, [['Cheese Slice (1)', 2]]),
        dish('7:30 PM', 'Dinner', 'Soya Chaap + Roti + Salad', 20, [['Soya Chaap (100g)', 2], ['Roti (2 pieces)', 1], ['Mixed Veg Salad', 1]]),
        dish('7:45 PM', 'Dessert', 'Shrikhand + Fruit', 2, [['Shrikhand (1 bowl)', 0.5], ['Mixed Fruit Bowl', 0.5]]),
      ],
      Saturday:[
        dish('12:00 PM', 'Break Fast', 'Pancakes + Protein Shake', 12, [['Pancakes (3)', 1], ['Protein Shake', 1]]),
        dish('2:30 PM', 'Lunch', 'Grilled Fish + Rice + Salad', 25, [['Grilled Fish (100g)', 2], ['Brown Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Protein Shake', 1, [['Protein Shake', 1]]),
        dish('7:30 PM', 'Dinner', 'Mince + Cheesy Veggies', 20, [['Chicken Keema (1 bowl)', 1], ['Grilled Veggies', 1.5], ['Cheese Slice (1)', 2]]),
        dish('7:45 PM', 'Dessert', 'Dark Chocolate + Berries', 1, [['Brownie (1)', 0.5], ['Mixed Fruit Bowl', 1]]),
      ],
      Sunday:[
        dish('12:00 PM', 'Break Fast', 'Pancakes + Protein Shake', 12, [['Pancakes (3)', 1], ['Protein Shake', 1]]),
        dish('2:30 PM', 'Lunch', 'Chicken + Veg Pasta', 20, [['Whole Wheat Pasta (1 bowl)', 1.5], ['Grilled Chicken Breast', 1.5], ['Mixed Veg Salad', 1]]),
        dish('5:00 PM', 'Snack', 'Chicken Tikka Bites', 10, [['Chicken Tikka (100g)', 1]]),
        dish('7:30 PM', 'Dinner', 'Meen Moilee + Rice', 30, [['Meen Moilee (1 bowl)', 1.5], ['White Rice (1 bowl)', 1], ['Mixed Veg Salad', 1]]),
        dish('7:45 PM', 'Dessert', 'Kulfi + Fruit', 2, [['Kulfi (1)', 0.5], ['Mixed Fruit Bowl', 1]]),
      ],
    }
  },
].map((p) => {
  // Headers above are the solver's rounded weekly means; recompute them from
  // the emitted meals so the shipped data can never drift from its own header.
  const h = planHeader(p.meals)
  return { ...p, calories: h.calories, protein: h.protein, carbs: h.carbs, fat: h.fat }
})

export const MEAL_PLAN_MEAL_COUNT = MEAL_PLANS.reduce((a, p) => a + Object.values(p.meals).flat().length, 0)
