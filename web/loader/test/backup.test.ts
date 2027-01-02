import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyImport, exportSettings as exportFrom, readImport as readFrom, type BackupSource } from '../src/backup.ts'
import { cardOrder, moveCard, parseLayout, type CardId } from '../../modules/extras/sidebar-layout/layout.ts'

let layout: string | null = null
const store = { get: (key: string) => (key === 'modranth:module:sidebar-layout:layout' ? layout : null) }
const exportSettings = (from: BackupSource) => exportFrom(from, store)
const readImport = (text: string, from: BackupSource) => readFrom(text, from, store)

const source = (): BackupSource => ({
  mode: 'auto',
  readable: true,
  modules: [
    { id: 'plain', on: true, options: [] },
    { id: 'sidebar-layout', on: true, options: [] },
    {
      id: 'full',
      on: false,
      options: [
        { spec: { kind: 'toggle', id: 'flag', title: 'Flag', default: false }, value: false },
        { spec: { kind: 'choice', id: 'pick', title: 'Pick', default: 'a', choices: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }, value: 'a' },
        { spec: { kind: 'colour', id: 'tint', title: 'Tint', default: '' }, value: '' },
      ],
    },
  ],
})

const file = (modules: unknown, rest: object = {}) => JSON.stringify({ modranth: 1, modules, ...rest })

test('an export read back into the same settings changes nothing', () => {
  assert.deepEqual(readImport(exportSettings(source()), source()), { changes: [], ignored: 0 })
})

test('valid values become changes and reach only the three setters', () => {
  const result = readImport(file({ plain: { on: false }, full: { on: true, options: { flag: true, pick: 'b', tint: '#12aBcd' } } }, { mode: 'ask' }), source())
  assert.ok('changes' in result)
  assert.equal(result.ignored, 0)
  const calls: unknown[][] = []
  applyImport(result.changes, {
    setMode: (...a) => calls.push(a),
    setModule: (...a) => calls.push(a),
    setOption: (...a) => calls.push(a),
  })
  assert.deepEqual(calls, [['ask'], ['plain', false], ['full', true], ['full', 'flag', true], ['full', 'pick', 'b'], ['full', 'tint', '#12aBcd']])
})

test('unknown names and values of the wrong kind are counted and left out', () => {
  const modules = '{"__proto__":{"on":true},"constructor":{"on":true},"gone":{"on":true},"plain":{"on":"off","later":1},"full":{"options":{"flag":"on","pick":"c","tint":"red;}<b>","toString":true}}}'
  assert.deepEqual(readImport(`{"modranth":1,"safeMode":true,"mode":"never","modules":${modules}}`, source()), { changes: [], ignored: 11 })
})

test('the card layout is exported, and only known cards are taken from a text', (t) => {
  t.after(() => { layout = null })
  const saved = (value: unknown, key = 'layout') => file({ 'sidebar-layout': { saved: { [key]: value } } })
  const change = (value: string) => ({ kind: 'option', module: 'sidebar-layout', option: 'layout', value })
  const arranged = '{"order":["project-cards-tools","dependencies-card"],"hidden":["project-cards-modpacks"]}'
  const plain = exportSettings(source())
  layout = arranged
  const text = exportSettings(source())
  assert.deepEqual(readImport(text, source()), { changes: [], ignored: 0 })
  assert.deepEqual(readImport(plain, source()), { changes: [change('{"order":[],"hidden":[]}')], ignored: 0 })
  layout = null
  assert.deepEqual(readImport(text, source()), { changes: [change(arranged)], ignored: 0 })
  assert.deepEqual(readImport(saved({ order: ['dependencies-card', 'dependencies-card', '"]{}'], hidden: [] }), source()), { changes: [change('{"order":["dependencies-card"],"hidden":[]}')], ignored: 1 })
  for (const bad of [null, 'x', [], { order: [] }, { order: [1], hidden: [] }]) assert.deepEqual(readImport(saved(bad), source()), { changes: [], ignored: 1 })
  assert.deepEqual(readImport(saved([], 'recent'), source()), { changes: [], ignored: 1 })
})

test('an order saved with only our three cards keeps the cards of the app in front, also after the next move', () => {
  const old = parseLayout({ order: ['project-cards-tools', 'dependencies-card'], hidden: [] })
  const app: CardId[] = ['compatibility', 'server', 'links', 'tags', 'creators', 'details']
  assert.deepEqual(cardOrder(old), [...app, 'project-cards-tools', 'dependencies-card', 'project-cards-modpacks'])
  const here: CardId[] = ['compatibility', 'tags', 'creators', 'details', 'project-cards-tools', 'dependencies-card']
  assert.deepEqual(cardOrder(moveCard(old, here, 'project-cards-tools', -1)), ['compatibility', 'server', 'links', 'tags', 'creators', 'project-cards-tools', 'details', 'dependencies-card', 'project-cards-modpacks'])
})

test('text that is not a settings export is refused as a whole', () => {
  const refused = (text: string, error: string, from = source()) => assert.deepEqual(readImport(text, from), { error })
  refused(' \n', 'empty')
  refused('{"modranth":1,"modules":{', 'invalid')
  refused('[]', 'invalid')
  refused('{"modules":{}}', 'invalid')
  refused('{"modranth":1,"modules":[]}', 'invalid')
  refused('['.repeat(60000), 'invalid')
  refused('{"modranth":2}', 'newer')
  refused(' '.repeat(70000), 'too long')
  refused(file({}), 'storage', { ...source(), readable: false })
})
