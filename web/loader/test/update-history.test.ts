import assert from 'node:assert/strict'
import test from 'node:test'
import type { Item } from '../../modules/shared/content.ts'
import { begin, confirm, happened, stateOf, trim, type Entry } from '../../modules/own/update-history/history.ts'

const item = (project: string, version: string, more: Partial<Item> = {}): Item => ({ id: `mods/${project}-${version}.jar`, project_type: 'mod', file_name: `${project}-${version}.jar`, enabled: true, project: { id: project, title: project }, version: { id: `${project}${version}`, version_number: version }, ...more })
const pick = (project: string, from: string, to: string) => ({ id: `mods/${project}-${from}.jar`, projectId: project, version: { id: `${project}${to}` } })
const always = () => true

test('an entry holds only the mods that really changed', () => {
  const before = [item('a', '1'), item('b', '1'), item('c', '1', { locked: true })]
  const begun = begin([], before, [pick('a', '1', '2'), pick('b', '1', '2'), pick('c', '1', '2')], 5, false)
  assert.deepEqual(happened(begun), [])
  assert.equal(confirm(begun, before, 6), begun)
  const [entry] = happened(confirm(begun, [item('a', '2'), item('b', '1')], 6))
  assert.deepEqual(entry, { at: 5, mods: [{ project: 'a', title: 'a', from: { id: 'a1', number: '1' }, to: { id: 'a2', number: '2' } }] })
})

test('a second try replaces the one that did not work', () => {
  const now = [item('a', '1')]
  const second = begin(begin([], now, [pick('a', '1', '2')], 1, false), now, [pick('a', '1', '2')], 2, false)
  assert.deepEqual(second.map((entry) => entry.at), [2])
  assert.equal(begin(second, now, [pick('a', '1', '1')], 3, false), second)
})

test('the oldest entries go first', () => {
  const entries = (start: number, count: number, mods = 1): Entry[] => Array.from({ length: count }, (_, i) => ({ at: start - i, mods: Array.from({ length: mods }, () => ({ project: 'a', title: 'a', from: { id: 'a1', number: '1' }, to: { id: 'a2', number: '2' } })) }))
  assert.deepEqual(trim({ x: { closed: 7, entries: entries(100, 12) } }, 100), { x: { closed: 7, entries: entries(100, 10) } })
  const many = trim(Object.fromEntries(Array.from({ length: 22 }, (_, i) => [`i${i}`, { entries: entries(100 + i, 1) }])), 200)
  assert.equal(Object.keys(many).length, 20)
  assert.ok(!many.i0 && !many.i1 && many.i21)
  assert.equal(trim({ x: { entries: entries(100, 10, 900) } }, 100).x?.entries.length, 4)
})

test('updates that never happened push nothing out and are not confirmed late', () => {
  const HOUR = 60 * 60 * 1000
  const entry = (at: number, mods: number, number: string | null): Entry => ({ at, mods: Array.from({ length: mods }, () => ({ project: 'a', title: 'a', from: { id: 'a1', number: '1' }, to: { id: 'a2', number } })) })
  const real = Array.from({ length: 10 }, (_, i) => entry(100 - i, 1, '2'))
  const waiting = [entry(300, 3000, null), entry(200, 3000, null)]
  assert.deepEqual(trim({ x: { entries: [...waiting, ...real] } }, 300).x?.entries, [...waiting, ...real])
  assert.deepEqual(trim({ x: { entries: [...waiting, ...real] } }, 300 + 2 * HOUR).x?.entries, real)
  assert.deepEqual(confirm([entry(200, 1, null), ...real], [item('a', '2')], 200 + 2 * HOUR), real)
  const others = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`i${i}`, { entries: [entry(500 - i, i === 20 ? 3000 : 1, '2')] }]))
  assert.equal(trim({ ...others, i0: { entries: [entry(500, 1, '2'), entry(1, 3000, '2')] } }, 500).i0?.entries.length, 2)
})

test('which mods can go back', () => {
  const mod = { project: 'a', title: 'a', from: { id: 'a1', number: '1' }, to: { id: 'a2', number: '2' } }
  assert.equal(stateOf(mod, [item('a', '2')], always), 'can')
  assert.equal(stateOf(mod, [item('a', '3', { enabled: false })], always), 'can')
  assert.equal(stateOf(mod, [item('a', '1')], always), 'back')
  assert.equal(stateOf(mod, [], always), 'gone')
  assert.equal(stateOf(mod, [item('a', '2'), item('a', '1')], always), 'twice')
  assert.equal(stateOf(mod, [item('a', '2', { locked: true })], always), 'frozen')
  assert.equal(stateOf(mod, [item('a', '2')], () => false), 'fixed')
})
