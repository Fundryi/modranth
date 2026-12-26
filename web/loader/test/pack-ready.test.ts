import assert from 'node:assert/strict'
import test from 'node:test'
import { compareEntries, newerVersions, stateOf, type Known, type State } from '../../modules/own/pack-ready/ready.ts'
import { loadersFor } from '../../modules/shared/content.ts'

const release = (version: string) => ({ version, version_type: 'release' })
const snapshot = (version: string) => ({ version, version_type: 'snapshot' })
const all = [snapshot('26w40a'), release('26.4.1'), release('26.4'), snapshot('26.4-pre-1'), snapshot('26w30a'), release('26.3'), release('1.21.11')]
const order = all.map((entry) => entry.version)
const both = ['fabric', 'neoforge']
const file = (version_number: string, game_versions: string[], loaders = ['fabric'], version_type = 'release') => ({ version_number, game_versions, loaders, version_type })
const state = (known: Partial<Known>, target = '26.4.1', loader = 'fabric', type = 'mod') => stateOf({ type, project: 'demo', loaders: loadersFor(loader, type) }, target, { order, asked: false, found: [], ...known })

test('only releases are offered, snapshots only to an instance that runs one', () => {
  assert.deepEqual(newerVersions(all, '26.3'), ['26.4.1', '26.4'])
  assert.deepEqual(newerVersions(all, '26w30a'), ['26w40a', '26.4.1', '26.4', '26.4-pre-1'])
  assert.deepEqual(newerVersions(all, '26.4.1'), [])
  assert.deepEqual(newerVersions(all, 'unheard'), [])
})

test('ready needs one file for the version and the loader together', () => {
  const project = { game_versions: ['26.3', '26.4', '26.4.1'], loaders: both }
  assert.deepEqual(state({ installed: file('1', ['26.3', '26.4.1']) }), { kind: 'ready', version: null })
  assert.deepEqual(state({ project }), { kind: 'looking' })
  assert.deepEqual(state({ project, asked: true, found: [file('3', ['26.4.1'], ['neoforge']), file('2', ['26.4'])] }), { kind: 'notYet', label: 'Not yet for your loader' })
  assert.deepEqual(state({ project, found: [file('3', ['26.4.1'])] }, '26.4.1', 'quilt'), { kind: 'ready', version: '3' })
  assert.deepEqual(state({ project, found: [file('4-beta', ['26.4.1'], ['fabric'], 'beta'), file('3', ['26.4.1'])] }), { kind: 'ready', version: '3' })
  assert.deepEqual(state({ project, found: [file('3', ['26.4.1'], ['datapack'])] }, '26.4.1', 'fabric', 'datapack'), { kind: 'ready', version: '3' })
})

test('the newest older version is named only when a file for the loader proves it', () => {
  const older = (loaders: string[]) => ({ project: { game_versions: ['1.21.11', '26.3'], loaders } })
  const named = { kind: 'notYet', label: 'Newest is for 26.3' }
  assert.deepEqual(state(older(['fabric'])), named)
  assert.deepEqual(state(older(both)), { kind: 'looking' })
  assert.deepEqual(state({ ...older(both), installed: file('1', ['26.3']) }), named)
  assert.deepEqual(state({ ...older(both), asked: true, found: [file('1', ['26.3'])] }), named)
  assert.deepEqual(state({ ...older(both), asked: true }), { kind: 'notYet', label: 'Not yet' })
  assert.deepEqual(state({ project: { game_versions: ['26.4.1'], loaders: both } }, '26.4'), { kind: 'notYet', label: 'Not for 26.4' })
})

test('what Modrinth does not know stays unknown', () => {
  assert.equal(state({}).kind, 'unknown')
  assert.equal(stateOf({ type: 'mod', project: null, loaders: ['fabric'] }, '26.4.1', { order, asked: false, found: [] }).kind, 'unknown')
})

test('what is not ready comes first, then the name counts', () => {
  const entry = (name: string, found: State) => ({ name, state: found })
  const sorted = [entry('b', { kind: 'ready', version: null }), entry('d', { kind: 'unknown', label: '' }), entry('a', { kind: 'looking' }), entry('z', { kind: 'notYet', label: '' }), entry('c', { kind: 'notYet', label: '' })].sort(compareEntries)
  assert.equal(sorted.map((found) => found.name).join(''), 'czdab')
})
