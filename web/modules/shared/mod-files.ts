import type { ReadyApi } from '../../loader/src/api.ts'
import { withoutDisabled, type Item } from './content.ts'
import { askProgram, type Told } from './jobs.ts'

export interface ModFile {
  file: string
  enabled: boolean
  size: number
  changed: number
  loaders: string[]
  ids: string[]
  provides?: string[]
  needs?: Record<string, string[]>
  holds?: string[]
  complete: boolean
}

interface Known {
  list: string
  files: Promise<ModFile[]>
}

const FOLDER = 'plugin:instance|instance_get_full_path'

const knownBy = new WeakMap<ReadyApi, Map<string, Known>>()

const listOf = (items: Item[]) => items.filter(({ project_type: type }) => type === 'mod').map(({ file_name: name, date_added: date }) => `${withoutDisabled(name)} ${date}`).sort().join('\n')

async function read(api: ReadyApi, instanceId: string, before: ModFile[]): Promise<ModFile[]> {
  const folder = await api.appCommand<string>(FOLDER, { instanceId })
  const { files } = await askProgram<Told & { files?: unknown }>(api, 'mods', folder, { known: before })
  if (!Array.isArray(files)) throw new Error('the list of the mod files is not readable')
  return files as ModFile[]
}

export function readModFiles(api: ReadyApi, instanceId: string, items: Item[]): Promise<ModFile[]> {
  const known = knownBy.get(api) ?? new Map<string, Known>()
  knownBy.set(api, known)
  const list = listOf(items)
  const before = known.get(instanceId)
  if (before?.list === list) return before.files
  const files = (before?.files ?? Promise.resolve([])).catch(() => []).then((last) => read(api, instanceId, last))
  const now = { list, files }
  known.set(instanceId, now)
  files.catch(() => {
    if (known.get(instanceId) === now) known.delete(instanceId)
  })
  return files
}
