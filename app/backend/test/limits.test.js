// Turn 11 tests for the shared input bounds (utils/limits.js) — no DB.
// These are the validators the routes enforce; the frontend mirrors them.
// Run: node --test test/limits.test.js
const { describe, it } = require('node:test')
const assert = require('node:assert')
const {
  validateWeight,
  validateWaterAmountMl,
  validatePostContent,
  POST_MAX_LENGTH,
  POST_MAX_LIKES,
} = require('../utils/limits')

describe('validateWeight (30–300 kg)', () => {
  it('accepts the bounds and a normal weight', () => {
    assert.equal(validateWeight(30).value, 30)
    assert.equal(validateWeight(70).value, 70)
    assert.equal(validateWeight(300).value, 300)
    assert.equal(validateWeight('82.5').value, 82.5)
  })
  it('rejects absurd, zero and negative weights', () => {
    for (const bad of [0, -5, 29.9, 300.1, 999999, NaN, 'abc', undefined, null]) {
      assert.ok(validateWeight(bad).error, `expected rejection for ${bad}`)
    }
  })
})

describe('validateWaterAmountMl (10–5000 ml per entry)', () => {
  it('accepts a glass and the max entry', () => {
    assert.equal(validateWaterAmountMl(250).value, 250)
    assert.equal(validateWaterAmountMl(5000).value, 5000)
    assert.equal(validateWaterAmountMl(250.4).value, 250)
  })
  it('rejects absurd, zero and negative amounts', () => {
    for (const bad of [0, -100, 5, 5001, 999999, NaN, 'lots', undefined]) {
      assert.ok(validateWaterAmountMl(bad).error, `expected rejection for ${bad}`)
    }
  })
})

describe('validatePostContent (280 chars)', () => {
  it('accepts a normal post and exactly 280 chars', () => {
    assert.equal(validatePostContent('  PR today!  ').value, 'PR today!')
    assert.equal(validatePostContent('x'.repeat(POST_MAX_LENGTH)).value.length, POST_MAX_LENGTH)
  })
  it('rejects blank, over-long and non-string content', () => {
    assert.ok(validatePostContent('').error)
    assert.ok(validatePostContent('   ').error)
    assert.ok(validatePostContent('x'.repeat(POST_MAX_LENGTH + 1)).error)
    assert.ok(validatePostContent(42).error)
    assert.ok(validatePostContent(null).error)
  })
  it('like cap is a sane bound', () => {
    assert.equal(POST_MAX_LIKES, 10000)
  })
})
