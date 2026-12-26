import assert from 'node:assert/strict'
import test from 'node:test'
import { compare, shortVersions, toEntries, type ListedItem } from '../../modules/own/compare-instances/compare.ts'

const mod = (id: string, version: string, enabled = true, project_type = 'mod'): ListedItem => ({
  id: `${id}.jar`,
  file_name: `${id}-${version}.jar${enabled ? '' : '.disabled'}`,
  project_type,
  enabled,
  project: { id, title: id },
  version: { id: `${id}-${version}`, version_number: version },
})
const file = (file_name: string): ListedItem => ({ id: file_name, file_name, project_type: 'mod', enabled: !file_name.endsWith('.disabled') })
const names = (list: Array<{ name: string }>) => list.map(({ name }) => name)

test('two instances are compared by project, and files without one by their name', () => {
  const here = toEntries([mod('lantern', '1.0'), mod('chain', '2.0'), mod('quiet', '1.0', false), mod('mine', '1.0'), file('own.jar.disabled')])
  const there = toEntries([mod('lantern', '1.0'), mod('chain', '2.1'), mod('quiet', '1.0'), mod('glow', '1.0', true, 'shaderpack'), mod('Zinc', '1.0'), file('own.jar'), file('other.jar')])
  const found = compare(here, there, 'en-GB')
  assert.equal(found.same, 1)
  assert.deepEqual(names(found.missing), ['other.jar', 'Zinc', 'glow'])
  assert.equal(found.missing.at(-1)?.type, 'shader')
  assert.deepEqual(names(found.versions.map((pair) => pair.here)), ['chain'])
  assert.deepEqual(names(found.states.map((pair) => pair.here)), ['own.jar', 'quiet'])
  assert.deepEqual(names(found.only), ['mine'])
})

test('only the part of two version numbers that differs is shown', () => {
  assert.deepEqual(shortVersions('mc26.4-0.27.0-fabric', 'mc26.4-0.27.1-fabric'), ['0.27.0', '0.27.1'])
  assert.deepEqual(shortVersions('1.0.0-beta.1', '1.0.0-beta.2'), ['1.0.0-beta.1', '1.0.0-beta.2'])
  assert.deepEqual(shortVersions('26.3-1.1.7-FABRIC', '26.4-1.1.8-FABRIC'), ['26.3-1.1.7', '26.4-1.1.8'])
  assert.deepEqual(shortVersions('7', '8'), ['7', '8'])
})
