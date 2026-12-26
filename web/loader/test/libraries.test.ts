import assert from 'node:assert/strict'
import test from 'node:test'
import type { Need } from '../../modules/shared/needs.ts'
import { usageOf, type LibraryItem } from '../../modules/own/libraries/usage.ts'

const mod = (id: string, categories: string[] = [], enabled = true, project_type = 'mod'): LibraryItem => ({ id, project_type, file_name: `${id}.jar`, enabled, project: { id, title: id, categories }, version: { id: `${id}-1`, version_number: '1' } })
const usage = (items: LibraryItem[], needs: Record<string, Array<[project: string, type: string]>>) => {
  const known = new Map<string, Need[]>(items.flatMap((item) => (item.version ? [[item.version.id, (needs[item.id] ?? []).map(([project, type]) => ({ project, type, version: null }))]] : [])))
  const { neededBy, unused, unclear } = usageOf({ items, versions: new Map(), needs: known, has: (item, project) => item.project?.id === project })
  return { neededBy: Object.fromEntries([...neededBy].map(([id, users]) => [id, users.map((user) => user.id)])), unused: unused.map((item) => item.id), unclear: unclear.map((item) => item.id) }
}
const lib = (id: string) => mod(id, ['library'])

test('a library is needed by the mods that require it, also when they are off', () => {
  assert.deepEqual(usage([lib('core'), mod('a'), mod('b', [], false)], { a: [['core', 'required']], b: [['core', 'required']] }), { neededBy: { core: ['a', 'b'] }, unused: [], unclear: [] })
})

test('in a chain only the last library is left over', () => {
  assert.deepEqual(usage([lib('base'), lib('middle')], { middle: [['base', 'required']] }), { neededBy: { base: ['middle'] }, unused: ['middle'], unclear: [] })
  assert.deepEqual(usage([lib('base')], {}).unused, ['base'])
})

test('optional, embedded and resource pack needs keep a library, an incompatible mod does not', () => {
  for (const type of ['optional', 'embedded']) assert.deepEqual(usage([lib('core'), mod('a')], { a: [['core', type]] }), { neededBy: {}, unused: [], unclear: [] })
  assert.deepEqual(usage([lib('core'), mod('pack', [], true, 'resourcepack')], { pack: [['core', 'required']] }).unused, [])
  assert.deepEqual(usage([lib('core'), mod('a')], { a: [['core', 'incompatible']] }).unused, ['core'])
})

test('a mod people also pick for itself is not left over, a mod from elsewhere is named', () => {
  const outside: LibraryItem = { id: 'own', project_type: 'mod', file_name: 'own.jar', enabled: true }
  assert.deepEqual(usage([mod('viewer', ['library', 'utility']), mod('plain'), mod('1eAoo2KR', ['library', 'utility']), outside], {}), { neededBy: {}, unused: ['1eAoo2KR'], unclear: ['own'] })
})
