import type { ReadyApi } from '../../loader/src/api.ts'
import { askProgram, type Told } from './jobs.ts'

export interface Place {
  id: string
  path: string
}

export interface FileNames {
  files: string[]
  folders: string[]
  links: string[]
  failed: boolean
}

const FOLDER = 'plugin:instance|instance_get_full_path'
const LONGEST_MS = 4000

const silent = new WeakSet<ReadyApi>()

export const canListNames = (api: ReadyApi): boolean => !!api.jobs && !silent.has(api)

async function folderOfOne(api: ReadyApi, places: Place[]): Promise<string> {
  for (const { id, path } of places) {
    const folder = await api.appCommand<string>(FOLDER, { instanceId: id }).catch(() => '')
    if (folder.split(/[\\/]/).at(-1) === path) return folder
  }
  throw new Error('the folder of the instances was not found')
}

export async function listNames(api: ReadyApi, places: Place[], folders: string[]): Promise<Map<string, FileNames>> {
  let stopTimer = () => {}
  const late = new Promise<never>((_, reject) => {
    stopTimer = api.after(LONGEST_MS, () => reject(new Error('the program of Modranth is too slow')))
  })
  try {
    const one = await folderOfOne(api, places)
    const { instances } = await Promise.race([late, askProgram<Told & { instances?: FileNames[] }>(api, 'names', one, { instances: places.map(({ path }) => path), folders })])
    if (!Array.isArray(instances) || instances.length !== places.length) throw new Error('the list of the file names is not readable')
    return new Map(places.map(({ id }, i) => [id, instances[i] as FileNames]))
  } catch (e) {
    silent.add(api)
    throw e
  } finally {
    stopTimer()
  }
}
