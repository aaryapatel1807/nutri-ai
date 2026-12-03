// Turn 15 — real food photos (existing repo assets only, no invented URLs).
// Maps foods-db dish names to the six real recipe photos already in
// public/images/recipes/ (shot for the recipe-maker in Turn 10). Only exact
// dish matches are listed — a photo is never attached to a dish it does not
// depict. Dishes without a photo keep their (correct) food emoji.
export const RECIPE_PHOTOS = {
  'Dal Tadka (1 bowl)': '/images/recipes/dal-tadka.webp',
  'Paneer Butter Masala (1 bowl)': '/images/recipes/paneer-butter-masala.webp',
}

export function photoForFood(foodName) {
  return RECIPE_PHOTOS[foodName] || null
}
