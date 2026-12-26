import assert from 'node:assert/strict'
import test from 'node:test'
import type { Item } from '../../modules/shared/content.ts'
import { idle, readInstalled, type ContentFile, type Instance } from '../../modules/own/discover-installed/installed.ts'

const file = (project: string, more: Partial<ContentFile> = {}): ContentFile => ({ enabled: true, locked: false, project_type: 'mod', source_kind: 'local', metadata: { project_id: project }, ...more })
const instance = (more: Partial<Instance> = {}): Instance => ({ id: 'demo', install_stage: 'installed', ...more })
const free = (files: Record<string, ContentFile>, at = instance(), listed: Item[] | null = null) => [...readInstalled(files, at, listed)].flatMap(([id, found]) => (found.free ? [id] : []))

test('frozen projects, twins and unknown files are left alone', () => {
  assert.deepEqual(free({ a: file('A'), b: file('B', { locked: true }), c: file('C'), 'c.disabled': file('C', { enabled: false }), d: file('D', { metadata: null }) }), ['A'])
})

test('in a linked instance only what the user added is free', () => {
  const files = { a: file('A'), b: file('B', { source_kind: 'modrinth_modpack' }), c: file('C', { source_kind: null }), d: file('D', { source_kind: 'shared_instance' }) }
  assert.deepEqual(free(files, instance({ link: {} })), ['A'])
  assert.deepEqual(free(files, instance({ shared_instance: {} })), ['A'])
  assert.deepEqual(free(files), ['A', 'B', 'C', 'D'])
})

test('a pack that is or could be synced is left alone', () => {
  const files = { a: file('A', { project_type: 'resourcepack' }), b: file('B', { project_type: 'resourcepack' }), c: file('C', { project_type: 'datapack' }) }
  const at = instance({ synced_options: { resource_packs: true, data_packs: false } })
  assert.deepEqual(free(files, at), ['C'])
  assert.deepEqual(free(files, at, [{ project: { id: 'A' } }, { project: { id: 'B' }, synced_pack: {} }] as unknown as Item[]), ['A', 'C'])
})

test('nothing changes while the instance installs or is locked', () => {
  assert.equal(idle(instance()), true)
  assert.equal(idle(instance({ install_stage: 'pack_installing' })), false)
  assert.equal(idle(instance({ content_locked: true })), false)
})
