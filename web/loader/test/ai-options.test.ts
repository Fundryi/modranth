import assert from 'node:assert/strict'
import test from 'node:test'
import { isEmpty, linesOf, plainValue, setLines, withCustomPreset, withVersion } from '../../ai/options.ts'

test('single lines of options.txt are set, added and taken out, the rest stays as it is', () => {
  const file = 'version:4700\r\nfov:0.5\r\nnote without a value\r\nkey_key.jump:key.keyboard.space:CONTROL\r\n'
  assert.equal(linesOf(file).get('key_key.jump'), 'key.keyboard.space:CONTROL')
  assert.equal(setLines(file, new Map([['fov', '$&'], ['gamma', '1.0'], ['key_key.jump', null]])), 'version:4700\r\nfov:$&\r\nnote without a value\r\ngamma:1.0\r\n')
  assert.equal(setLines('a:1', new Map([['b', '2']])), 'a:1\nb:2\n')
  assert.equal(setLines('a:1\na:2\n', new Map([['a', '3']])), 'a:1\na:3\n')
})

test('the game never takes a file for one of an old version', () => {
  const made = withVersion('renderClouds:"false"', null)
  assert.ok(Number(linesOf(made).get('version')) > 10000)
  assert.ok(isEmpty(setLines(made, new Map([['renderClouds', null]]))))
  assert.equal(linesOf(withVersion('fov:1.0\n', 'version:4700\nfov:0.5\n')).get('version'), '4700')
  assert.equal(withVersion('fov:1.0\n', 'fov:0.5\n'), 'fov:1.0\n')
})

test('a value the game writes in its own way is still the same value', () => {
  assert.equal(plainValue('1'), plainValue('1.0'))
  assert.equal(plainValue('false'), plainValue('"false"'))
  assert.notEqual(plainValue('"fast"'), plainValue('"false"'))
})

test('a graphics preset of the game does not overwrite a single setting at the next start', () => {
  const now = 'graphicsPreset:"fancy"\nrenderClouds:"true"\nfov:0.5\n'
  const off = now.replace('"true"', '"false"')
  const custom = off.replace('"fancy"', '"custom"')
  assert.equal(withCustomPreset(off, now, '26.4.1'), custom)
  assert.equal(withCustomPreset(now.replace('0.5', '1.0'), now, '26.4.1'), now.replace('0.5', '1.0'))
  assert.equal(withCustomPreset(off.replace('"fancy"', '"fast"'), now, '26.4.1'), off.replace('"fancy"', '"fast"'))
  assert.equal(withCustomPreset(now, custom, '26.4.1'), now)
  assert.equal(linesOf(withCustomPreset('renderClouds:"false"\n', null, '26.4.1')).get('graphicsPreset'), '"custom"')
  assert.equal(withCustomPreset('renderClouds:"false"\n', null, '1.21.4'), 'renderClouds:"false"\n')
})
