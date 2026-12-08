// Frontend test for Turn 24 — meals.log must send the Idempotency-Key
// header. Run with: npx vitest run lib/api-meals.test.js
//
// 6 Dec 2026 the live meal logger failed every save: the backend's CORS
// preflight did not allow `Idempotency-Key`, so the browser refused to
// send POST /api/meals at all. The header is the whole point of Turn 21
// (one key per intended submission = no duplicate rows), so this pins
// that meals.log actually puts it on the request — if a refactor drops
// it, duplicates return; if the server stops allowing it, saves fail
// silently in the browser while direct API calls keep passing.
import { describe, it, expect, vi, afterEach } from 'vitest'
import api, { meals } from './api.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('meals.log idempotency header (Turn 24)', () => {
  it('sends the Idempotency-Key header when a key is given', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'm1' } })
    await meals.log(
      { name: 'Dal Makhani', calories: 320, protein: 12, carbs: 22, fat: 18, mealType: 'Breakfast' },
      { idempotencyKey: 'key-abc-123' }
    )
    expect(post).toHaveBeenCalledWith(
      '/api/meals',
      expect.objectContaining({ name: 'Dal Makhani' }),
      { headers: { 'Idempotency-Key': 'key-abc-123' } }
    )
  })

  it('sends no custom header when no key is given (old callers unchanged)', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'm1' } })
    await meals.log({ name: 'Oats', calories: 150 })
    expect(post).toHaveBeenCalledWith('/api/meals', expect.anything(), undefined)
  })
})
