import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keep, toQuery, type FilterType, type Memory } from '../../modules/own/discover-memory/memory.ts'

const types: FilterType[] = [
  { id: 'game_version', query_param: 'v', options: [{ id: '26.4', method: 'or', value: 'versions:26.4', query_value: '26.4' }] },
  { id: 'category_mod_categories', query_param: 'f', options: [{ id: 'library', method: 'and', value: 'categories:library' }] },
]
const before: Memory = { filters: keep([{ type: 'game_version', option: '26.4' }], types, false, undefined, false), sort: 'downloads', count: 50 }

test('a filter of an instance is neither stored nor lost', () => {
  const kept = keep([{ type: 'game_version', option: '1.0' }, { type: 'category_mod_categories', option: 'library', negative: true }], types, false, before, true)
  assert.deepEqual(kept.map(({ option }) => option), ['26.4', 'library'])
  assert.deepEqual(toQuery({ ...before, filters: kept }, false, true, []), [['f', 'categories!=library'], ['s', 'downloads'], ['m', '50']])
})

test('a filter the kind of project does not have is dropped', () => {
  assert.deepEqual(keep([{ type: 'category_shader_style', option: 'fantasy' }, { type: 'category_mod_categories', option: 'gone' }], types, false, undefined, false), [])
})
