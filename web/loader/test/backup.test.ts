import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyImport, exportSettings, readImport, type BackupSource } from '../src/backup.ts'

const source = (): BackupSource => ({
  mode: 'auto',
  readable: true,
  modules: [
    { id: 'plain', on: true, options: [] },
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
