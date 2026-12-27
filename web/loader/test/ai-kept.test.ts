import assert from 'node:assert/strict'
import test from 'node:test'
import { adopt, expect, locate, settle, stateOf, type Entry, type Mod } from '../../ai/kept.ts'

const mod = (project: string, version: number, enabled = true): Mod => ({ file: `mods/${project}-${version}.jar`, name: project, project, version: String(version), versionId: `${project}${version}`, enabled })
const planned = (one: Mod): Mod => ({ ...one, file: null })
const states = (entries: Entry[], mods: Mod[]) => locate(entries, mods).map((found, i) => stateOf(entries[i] as Entry, found))

test('a removed mod is not mistaken for the other file of the same project', () => {
  const [old, removed] = [mod('foo', 1, false), mod('foo', 2)]
  const entries = settle(expect([], [old, removed], removed, null), [old])
  assert.deepEqual(entries, [{ was: removed, now: null, beside: [{ file: old.file, project: 'foo', hash: undefined }] }])
  assert.deepEqual(states(entries, [old]), ['ours'])
  assert.deepEqual(settle(expect(entries, [old], null, planned(removed)), [old, removed]), [])
})

test('of two removed files of one project each comes back as itself', () => {
  const [one, two] = [mod('foo', 1), mod('foo', 2)]
  let entries = settle(expect([], [one, two], one, null), [two])
  entries = settle(expect(entries, [two], two, null), [])
  entries = settle(expect(entries, [], null, planned(two)), [two])
  assert.deepEqual(states(entries, [two]), ['ours'])
  assert.deepEqual(settle(expect(entries, [two], null, planned(one)), [one, two]), [])
})

test('what the user did during or after a change belongs to the user', () => {
  const [target, own] = [mod('foo', 1), mod('bar', 1)]
  const off = { ...target, enabled: false }
  const entries = settle(expect([], [target], target, off), [off, own])
  assert.deepEqual(entries, [{ was: target, now: off }])
  assert.deepEqual(states(entries, [mod('foo', 2, false), own]), ['users'])
  assert.deepEqual(states(entries, []), ['users'])
  const added = settle(expect([], [], null, planned(mod('new', 1))), [mod('new', 1)])
  assert.deepEqual(states(added, [mod('new', 2)]), ['users'])
})

test('a change that was cut off is known, whether it happened or not', () => {
  const [before, after] = [mod('foo', 1), mod('foo', 2)]
  const entries = expect([], [before], before, planned(after))
  assert.deepEqual(settle(entries, [before]), [])
  assert.deepEqual(settle(entries, [after]), [{ was: before, now: after }])
  const again = expect(settle(entries, [after]), [after], after, null)
  assert.deepEqual(states(again, [after]), ['ours'])
})

test('another file with the same name or version belongs to the user, a renamed one is still the same', () => {
  const [on, off] = [{ ...mod('foo', 1), hash: 'a' }, { ...mod('foo', 1, false), hash: 'a' }]
  const entries = settle(expect([], [on], on, off), [off])
  assert.deepEqual(states(entries, [{ ...off, hash: 'b' }]), ['users'])
  assert.deepEqual(states(entries, [{ ...off, file: 'mods/renamed.jar' }]), ['ours'])
  assert.deepEqual(states(entries, [{ ...on, file: 'mods/renamed.jar' }]), ['back'])
})

test('what an update brought along is known after a cut, what the user added is not taken for it', () => {
  const [before, after, dep, own] = [mod('foo', 1), mod('foo', 2), mod('dep', 1), mod('own', 1)]
  const cut = expect([], [before], before, planned(after)).map((entry) => ({ ...entry, brings: ['dep'] }))
  assert.deepEqual(settle(adopt(cut, [before]), [before]), [])
  assert.deepEqual(settle(adopt(cut, [after, dep, own]), [after, dep, own]), [{ was: before, now: after }, { was: null, now: dep, by: 'foo' }])
})
