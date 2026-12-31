import type { ReadyApi } from '../../../loader/src/api.ts'
import { compareVersions } from '../../../loader/src/facts.ts'
import { LOW_VIDEO } from './mods.ts'
import { strings } from './strings.ts'

type Value = { type: string; value: unknown }

interface Setting {
  option_id: string
  canonical_value?: Value | null
  option_revision: number
  controlled?: boolean
}

interface Editor {
  summary_revision: string
  canonical_revision: number
  catalog_revision: number
  settings: Setting[]
}

export interface Change {
  id: string
  before: Value
  after: Value
}

export interface PlayedInstance {
  id: string
  game_version: string
  last_played?: unknown
  synced_options?: { game_options?: boolean }
}

export type Video = { changes: Change[] } | { cannot: string }

const READ = 'plugin:instance|instance_get_local_game_options_config'
const SAVE = 'plugin:instance|instance_save_local_game_option_changes'
const SHARED = 'plugin:instance|instance_get_global_synced_options'
const PRESETS_SINCE = '1.21.11'

const same = (a: Value | null | undefined, b: Value) => a?.type === b.type && a.value === b.value

const isShared = async (api: ReadyApi, instance: PlayedInstance): Promise<boolean> => !!instance.synced_options?.game_options && (await api.appCommand<{ game_options?: boolean }>(SHARED, {})).game_options !== false

function planOf(editor: Editor, minecraft: string): Change[] {
  const changes: Change[] = []
  const add = (id: string, wanted: Value, needed: (now: Value) => boolean) => {
    const setting = editor.settings.find(({ option_id }) => option_id === id)
    const now = setting?.canonical_value
    if (now?.type === wanted.type && !setting?.controlled && needed(now)) changes.push({ id, before: now, after: wanted })
  }
  add('render_distance', { type: 'integer', value: LOW_VIDEO.renderDistance }, (now) => Number(now.value) > LOW_VIDEO.renderDistance)
  add('entity_shadows', { type: 'bool', value: false }, (now) => now.value === true)
  if (changes.length && compareVersions(minecraft, PRESETS_SINCE) >= 0) add('graphics', { type: 'enum', value: 'custom' }, (now) => now.value !== 'custom')
  return changes
}

export async function planVideo(api: ReadyApi, instance: PlayedInstance): Promise<Video> {
  if (await isShared(api, instance)) return { cannot: strings.videoShared }
  const editor = await api.appCommand<Editor>(READ, { instanceId: instance.id }).catch((e: unknown) => {
    if (instance.last_played) throw e
    return null
  })
  if (!editor) return { cannot: strings.videoFirstStart }
  if (!editor.settings.some(({ option_id }) => option_id === 'render_distance')) return { cannot: strings.videoUnknown({ version: instance.game_version }) }
  return { changes: planOf(editor, instance.game_version) }
}

async function save(api: ReadyApi, instance: string, pick: (editor: Editor) => Array<{ id: string; value: Value }>): Promise<string[]> {
  const editor = await api.appCommand<Editor>(READ, { instanceId: instance })
  const wanted = pick(editor)
  if (!wanted.length) return []
  const revisions = new Map(editor.settings.map(({ option_id, option_revision }) => [option_id, option_revision]))
  const result = await api.appCommand<{ state?: Editor | null; conflicts?: string[] }>(SAVE, {
    instanceId: instance,
    request: {
      expected_summary_revision: editor.summary_revision,
      expected_canonical_revision: editor.canonical_revision,
      expected_catalog_revision: editor.catalog_revision,
      changes: wanted.map(({ id, value }) => ({ option_id: id, base_option_revision: revisions.get(id) ?? 0, canonical_value: value })),
    },
  })
  const failed = wanted.filter(({ id, value }) => !same(result.state?.settings.find(({ option_id }) => option_id === id)?.canonical_value, value))
  if (result.conflicts?.length || failed.length) throw new Error('the game settings changed at the same moment')
  return wanted.map(({ id }) => id)
}

export async function setLow(api: ReadyApi, instance: PlayedInstance, remember: (changes: Change[]) => void): Promise<number> {
  const done = await save(api, instance.id, (editor) => {
    const changes = planOf(editor, instance.game_version)
    if (changes.length) remember(changes)
    return changes.map(({ id, after }) => ({ id, value: after }))
  })
  return done.length
}

export async function putBack(api: ReadyApi, instance: PlayedInstance, kept: Change[]): Promise<'all' | 'some' | 'none' | 'shared'> {
  if (await isShared(api, instance)) return 'shared'
  const wanted = kept.filter(({ id }) => id !== 'graphics')
  const done = await save(api, instance.id, (editor) => wanted.flatMap(({ id, before, after }) => (same(editor.settings.find(({ option_id }) => option_id === id)?.canonical_value, after) ? [{ id, value: before }] : [])))
  return done.length === wanted.length ? 'all' : done.length ? 'some' : 'none'
}
