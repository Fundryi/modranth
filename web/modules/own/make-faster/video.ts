import type { ReadyApi } from '../../../loader/src/api.ts'
import { compareVersions } from '../../../loader/src/facts.ts'
import { message } from '../../../loader/src/message.ts'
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

const CUSTOM: Value = { type: 'enum', value: 'custom' }

const valueIn = ({ settings }: Editor, id: string) => settings.find(({ option_id }) => option_id === id)?.canonical_value
const holds = (editor: Editor, id: string, value: Value) => {
  const now = valueIn(editor, id)
  return now?.type === value.type && now.value === value.value
}
const hasPreset = (editor: Editor, minecraft: string) => compareVersions(minecraft, PRESETS_SINCE) >= 0 && !!valueIn(editor, 'graphics') && !holds(editor, 'graphics', CUSTOM)

const isShared = async (api: ReadyApi, instance: PlayedInstance): Promise<boolean> => !!instance.synced_options?.game_options && (await api.appCommand<{ game_options?: boolean }>(SHARED, {})).game_options !== false

function planOf(editor: Editor): Change[] {
  const changes: Change[] = []
  const add = (id: string, wanted: Value, needed: (now: Value) => boolean) => {
    const setting = editor.settings.find(({ option_id }) => option_id === id)
    const now = setting?.canonical_value
    if (now?.type === wanted.type && !setting?.controlled && needed(now)) changes.push({ id, before: now, after: wanted })
  }
  add('render_distance', { type: 'integer', value: LOW_VIDEO.renderDistance }, (now) => Number(now.value) > LOW_VIDEO.renderDistance)
  add('entity_shadows', { type: 'bool', value: false }, (now) => now.value === true)
  return changes
}

export async function planVideo(api: ReadyApi, instance: PlayedInstance): Promise<Video> {
  if (await isShared(api, instance)) return { cannot: strings.videoShared }
  const editor = await readEditor(api, instance.id).catch((e: unknown) => {
    if (instance.last_played) throw e
    return null
  })
  if (!editor) return { cannot: strings.videoFirstStart }
  if (!editor.settings.some(({ option_id }) => option_id === 'render_distance')) return { cannot: strings.videoUnknown({ version: instance.game_version }) }
  return { changes: planOf(editor) }
}

const readEditor = (api: ReadyApi, instanceId: string) => api.appCommand<Editor>(READ, { instanceId })

async function write(api: ReadyApi, instanceId: string, editor: Editor, wanted: Array<{ id: string; value: Value }>): Promise<string[]> {
  if (!wanted.length) return []
  const revisions = new Map(editor.settings.map(({ option_id, option_revision }) => [option_id, option_revision]))
  const request = {
    expected_summary_revision: editor.summary_revision,
    expected_canonical_revision: editor.canonical_revision,
    expected_catalog_revision: editor.catalog_revision,
    changes: wanted.map(({ id, value }) => ({ option_id: id, base_option_revision: revisions.get(id) ?? 0, canonical_value: value })),
  }
  const answer = await api.appCommand<{ conflicts?: string[] } | null>(SAVE, { instanceId, request }).catch((e: unknown) => {
    api.report(`video settings not saved (${message(e)})`)
    return null
  })
  if (answer?.conflicts?.length) return []
  const after = await readEditor(api, instanceId)
  return wanted.flatMap(({ id, value }) => (holds(after, id, value) ? [id] : []))
}

export async function setLow(api: ReadyApi, instance: PlayedInstance): Promise<{ written: Change[]; isWhole: boolean }> {
  const editor = await readEditor(api, instance.id)
  const changes = planOf(editor)
  const wanted = [...changes.map(({ id, after }) => ({ id, value: after })), ...(changes.length && hasPreset(editor, instance.game_version) ? [{ id: 'graphics', value: CUSTOM }] : [])]
  const done = await write(api, instance.id, editor, wanted)
  return { written: changes.filter(({ id }) => done.includes(id)), isWhole: done.length === wanted.length }
}

export async function putBack(api: ReadyApi, instance: PlayedInstance, kept: Change[]): Promise<{ text: string; left: Change[] }> {
  if (await isShared(api, instance)) return { text: strings.videoShared, left: kept }
  const editor = await readEditor(api, instance.id)
  if (kept.some(({ id }) => !valueIn(editor, id))) return { text: strings.videoUnknown({ version: instance.game_version }), left: kept }
  const ours = hasPreset(editor, instance.game_version) ? [] : kept.filter(({ id, after }) => holds(editor, id, after))
  const done = await write(api, instance.id, editor, ours.map(({ id, before }) => ({ id, value: before })))
  const left = ours.filter(({ id }) => !done.includes(id))
  return { text: left.length ? strings.takeBackFailed : done.length === kept.length ? strings.videoBack : done.length ? strings.videoPartly : strings.videoStays, left }
}
