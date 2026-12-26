import assert from 'node:assert/strict'
import test from 'node:test'
import { expect, locate, settle, stateOf, type Entry, type Mod } from '../../ai/kept.ts'

const mod = (project: string, version: number, enabled = true): Mod => ({ file: `mods/${project}-${version}.jar`, name: project, project, version: String(version), versionId: `${project}${version}`, enabled })
const planned = (one: Mod): Mod => ({ ...one, file: null })
const states = (entries: Entry[], mods: Mod[]) => locate(entries, mods).map((found, i) => stateOf(entries[i] as Entry, found))

test('a removed mod is not mistaken for the other file of the same project', () => {
  const [old, removed] = [mod('foo', 1, false), mod('foo', 2)]
  const entries = settle(expect([], [old, removed], removed, null), [old])
  assert.deepEqual(entries, [{ was: removed, now: null, beside: [old.file] }])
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
