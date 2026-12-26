import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, defineTexts, inEnglish, listed, setLanguage, useLanguages } from '../src/texts.ts'

const strings = defineTexts('t', {
  undo: 'Undo',
  updated: '{count, plural, one {# project} other {# projects}} updated',
  needs: '{mod} needs {needed}. It is not installed.',
  left: '{count, plural, =0 {Nothing left} other {{all, plural, one {# of one mod} other {# of {all} mods}}}}',
})
const german = { 't.undo': 'Rückgängig', 't.updated': '{count, plural, one {# Projekt} other {# Projekte}} aktualisiert', 't.needs': '{needed} fehlt, {mod} braucht es.' }
const make = (text: string, values: Record<string, unknown>, locale = 'en-GB') => compile(text, locale)(values).join('')

test('counts and choices follow the rules of the language', () => {
  assert.equal(strings.updated({ count: 1 }), '1 project updated')
  assert.equal(strings.updated({ count: 1200 }), '1,200 projects updated')
  assert.equal(strings.left({ count: 0, all: 3 }), 'Nothing left')
  const polish = '{n, plural, one {# mod} few {# mody} many {# modów} other {# moda}}'
  assert.deepEqual([1, 3, 5, 22].map((n) => make(polish, { n }, 'pl-PL')), ['1 mod', '3 mody', '5 modów', '22 mody'])
  assert.equal(make('{kind, select, pack {packs} other {mods}}', { kind: 'pack' }), 'packs')
})

test('quotes stay readable and a translation can have a {name} after one', () => {
  assert.equal(make("d'{name}, d''{name}", { name: 'Ana' }), "d'Ana, d'Ana")
})

test('a broken text says what is wrong', () => {
  for (const text of ['{', '{name', 'a } b', '{n, plural, one {x}}', '{n, date}', '{n, plural, other {x}']) assert.throws(() => compile(text, 'en-GB'), text)
})

test('the language of the app is used, a missing or broken text stays English', () => {
  useLanguages({ 'de-DE': { ...german, 't.left': '{count, plural, one {x}}' } })
  assert.equal(setLanguage('de-CH'), true)
  assert.equal(setLanguage('de-DE'), false)
  assert.equal(strings.undo, 'Rückgängig')
  assert.equal(strings.updated({ count: 1200 }), '1.200 Projekte aktualisiert')
  assert.deepEqual(strings.needs.parts({ mod: { tag: 'b' }, needed: 'Fabric API' }), ['Fabric API', ' fehlt, ', { tag: 'b' }, ' braucht es.'])
  assert.equal(strings.left({ count: 0, all: 3 }), 'Nothing left')
  assert.equal(listed(['A', 'B', 'C']), 'A, B und C')
  assert.equal(inEnglish(() => strings.undo), 'Undo')
  assert.equal(strings.undo, 'Rückgängig')
  useLanguages({ 'de-DE': german, 'zh-CN': {} })
  assert.equal(setLanguage('zh-TW'), false)
  assert.equal(setLanguage('DE-at'), true)
  assert.equal(setLanguage('xx-XX'), true)
  assert.equal(strings.undo, 'Undo')
  assert.equal(listed(['A', 'B', 'C']), 'A, B and C')
  useLanguages({})
})

test('a text without a translation keeps the plural of English', () => {
  useLanguages({ 'ru-RU': { 't.undo': 'Отменить' } })
  assert.equal(setLanguage('ru-RU'), true)
  assert.equal(strings.updated({ count: 21 }), '21 projects updated')
  useLanguages({})
})
