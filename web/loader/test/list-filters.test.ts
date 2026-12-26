import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spansOf, startsOf } from '../../modules/own/list-filters/spans.ts'

test('puts a date into every span it falls into, counted in whole days', () => {
  const starts = startsOf(new Date(2026, 2, 30, 15))
  const spans = (day: number, hour = 0) => spansOf(new Date(2026, 2, day, hour).getTime(), starts)
  assert.deepEqual(spans(30), ['today', 'week', 'month'])
  assert.deepEqual(spans(29, 23), ['week', 'month'])
  assert.deepEqual(spans(24), ['week', 'month'])
  assert.deepEqual(spans(23, 23), ['month'])
  assert.deepEqual(spans(1), ['month'])
  assert.deepEqual(spans(0, 23), ['older'])
  assert.deepEqual(spansOf(Number.NaN, starts), [])
})
