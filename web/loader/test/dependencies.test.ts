import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ReadyApi } from '../src/api.ts'
import { fetchDirectDependencies } from '../../modules/extras/dependencies/data.ts'

const needs = (project_id: string, dependency_type = 'required') => ({ project_id, version_id: null, file_name: null, dependency_type })
const version = (id: string, loaders: string[], dependencies: unknown[], version_type = 'release') => ({ id, project_id: 'mod', loaders, dependencies, version_type, game_versions: ['1.21.1'], date_published: `2026-12-0${id}T00:00:00Z` })
const app = (answers: Record<string, unknown[]>) =>
  ({ publicApi: { get: async (path: string) => Object.entries(answers).find(([part]) => decodeURIComponent(path).includes(part))?.[1] ?? [], getMany: async () => [] } }) as unknown as ReadyApi
const read = async (answers: Record<string, unknown[]>, loader?: string) =>
  (await fetchDirectDependencies(app(answers), { id: 'mod', project_types: ['mod'] }, null, loader ? { id: 'one', loader, game_version: '1.21.1' } : null)).map(({ projectId, type, loaders }) => [projectId, type, loaders.join()])

test('without an instance the newest version of every loader counts, and a need of some loaders names them', async () => {
  const list = [version('9', ['neoforge'], [needs('lib')]), version('8', ['fabric', 'quilt'], [needs('api'), needs('lib')]), version('7', ['fabric'], [needs('old')])]
  assert.deepEqual(await read({ 'limit=20': list }), [['lib', 'required', ''], ['api', 'required', 'fabric,quilt']])
})

test('an instance gets its own version, a release before a beta, and the libraries of Quilt only when they fit', async () => {
  const own = [version('9', ['fabric'], [needs('beta')], 'beta'), version('8', ['fabric'], [needs('P7dR8mSH')])]
  assert.deepEqual(await read({ '["mod"]': own }, 'quilt'), [['P7dR8mSH', 'required', '']])
  assert.deepEqual(await read({ '["mod"]': own, '["qvIfYCYJ"]': [{ ...version('5', ['quilt'], []), project_id: 'qvIfYCYJ' }] }, 'quilt'), [['qvIfYCYJ', 'required', '']])
  assert.deepEqual(await read({ 'limit=20': [version('9', ['forge'], [needs('lib')])] }, 'fabric'), [['lib', 'required', '']])
})
