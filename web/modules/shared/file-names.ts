import type { ReadyApi } from '../../loader/src/api.ts'
import { askProgram, type Told } from './jobs.ts'

export interface Place {
  id: string
}

export interface FileNames {
  files: string[]
  folders: string[]
  links: string[]
  failed: boolean
}

const FOLDER = 'plugin:instance|instance_get_full_path'
const LONGEST_MS = 4000
const REST_MS = 60_000

const restsUntil = new WeakMap<ReadyApi, number>()

export const canListNames = (api: ReadyApi): boolean => !!api.jobs && Date.now() >= (restsUntil.get(api) ?? 0)

export async function listNames(api: ReadyApi, places: Place[], folders: string[]): Promise<Map<string, FileNames>> {
  const paths = await Promise.all(places.map(({ id }) => api.appCommand<string>(FOLDER, { instanceId: id }).catch(() => '')))
  const one = paths.find(Boolean)
  if (!one) return new Map()
  try {
    const { instances } = await askProgram<Told & { instances?: FileNames[] }>(api, 'names', one, { instances: paths, folders }, LONGEST_MS)
    if (!Array.isArray(instances) || instances.length !== places.length) throw new Error('the list of the file names is not readable')
    return new Map(places.map(({ id }, i) => [id, instances[i] as FileNames]))
  } catch (e) {
    restsUntil.set(api, Date.now() + REST_MS)
    throw e
  }
}
