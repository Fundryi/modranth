import type { ReadyApi } from '../../../loader/src/api.ts'
import { askProgram, follow, newToken, type Told as AnyTold } from '../../shared/jobs.ts'
import { shortDateOf, sizeOf, strings } from './strings.ts'

interface AppFile {
  name: string
  type: string
  size: number | null
  modified: number
}

export interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  path?: string
  icon?: string | null
}

export interface Told extends AnyTold {
  done?: number
  all?: number
  world?: string
  needs?: number
  free?: number
}

export interface Inside {
  folder: string
  name: string | null
}

export interface Restoring {
  id: string
  instance: string
  token: string
  world: string
  at: number
}

const BACKUPS = 'backups'
const SAVES = 'saves'
const UNFINISHED = `${SAVES}/.modranth-back-`
const IN_USE = 'in-use'
const LOOK_MS = 400
const SILENT_LOOKS = 60
const LOOKS_BEFORE_CHECK = 10
const LOOKS_FOR_SPACE = 30
const ZIP = /\.zip$/i
const NOT_THERE = /os error [23]\b/
const LOCKED = /already locked/

export class Trouble extends Error {}

const sizesIn = (told: Told) => ({ needs: sizeOf(told.needs ?? 0), free: sizeOf(told.free ?? 0) })

export function troubleIn(told: Told): Trouble {
  const file = told.about ?? ''
  const texts: Record<string, () => string> = {
    missing: () => strings.missing,
    damaged: () => strings.damaged({ file }),
    'no-world': () => strings.noWorld,
    unreadable: () => strings.unreadable,
    unsafe: () => strings.unsafe({ file }),
    'no-space': () => strings.noSpace(sizesIn(told)),
  }
  return new Trouble(texts[told.trouble ?? '']?.() ?? strings.failed({ why: file || (told.trouble ?? '') }))
}

export function reasonOf(e: unknown): string {
  const { message } = (e ?? {}) as { message?: unknown }
  return (typeof message === 'string' ? message : String(e)).replace(/^I\/O (\(std\) )?error: /, '').replace(/, path: .*$/s, '')
}

export function inWords(e: unknown): string {
  const reason = reasonOf(e)
  return e instanceof Trouble ? reason : LOCKED.test(reason) ? strings.inUse : strings.failed({ why: reason })
}

export function createWork(api: ReadyApi) {
  const readList = (instanceId: string, path: string) => api.appCommand<AppFile[]>('plugin:files|file_list', { instanceId, path })
  const readWorlds = async (instanceId: string) => (await api.appCommand<AppWorld[]>('plugin:worlds|get_instance_worlds', { instanceId })).filter(({ type }) => type === 'singleplayer')

  const readText = async (instanceId: string, path: string) => new TextDecoder().decode(new Uint8Array(await api.appCommand<number[]>('plugin:files|file_read', { instanceId, path })))

  const fullPath = (instanceId: string) => api.appCommand<string>('plugin:instance|instance_get_full_path', { instanceId })
  const start = (job: string, instance: string, token: string, detail: Record<string, string> = {}) => api.jobs?.start(token, { do: job, instance, ...detail })
  const followJob = (token: string, looks: number, onChange?: (told: Told) => void) => follow(api, token, LOOK_MS, looks, onChange)

  const findMade = async ({ id, token }: Restoring): Promise<Told | null> => {
    try {
      const folder = UNFINISHED + token
      const [left, ...more] = await readList(id, folder)
      if (left?.name !== IN_USE || more.length) return null
      const world = await readText(id, `${folder}/${IN_USE}`)
      return (await readWorlds(id)).some(({ path }) => path === world) ? { world } : null
    } catch {
      return null
    }
  }

  const isRunning = async (instanceId: string) => (await api.appCommand<unknown[]>('plugin:process|process_get_by_instance_id', { instanceId })).length > 0

  return {
    isRunning,
    hasRest: ({ id, token }: Restoring) => readList(id, UNFINISHED + token).then(() => true, () => false),
    async files(instanceId: string): Promise<AppFile[]> {
      try {
        return (await readList(instanceId, BACKUPS)).filter(({ type, name }) => type === 'file' && ZIP.test(name))
      } catch (e) {
        if (NOT_THERE.test(reasonOf(e))) return []
        throw e
      }
    },
    async folders(instanceId: string): Promise<string[]> {
      return (await readList(instanceId, SAVES)).flatMap(({ type, name }) => (type === 'directory' ? [name] : []))
    },
    async inside(instanceId: string, files: string[]): Promise<Record<string, Inside>> {
      const { inside } = await askProgram<AnyTold & { inside?: Record<string, Inside> }>(api, 'whose', await fullPath(instanceId), { files })
      return inside ?? {}
    },
    fullPath,
    newToken,
    readWorlds,
    async restored(restoring: Restoring, onChange: (told: Told) => void): Promise<Told | null> {
      for (const looks of [LOOKS_BEFORE_CHECK, SILENT_LOOKS]) {
        const told = (await followJob(restoring.token, looks, onChange)) ?? (await findMade(restoring))
        if (told) return told
      }
      return null
    },
    async ensureSpace(instanceId: string, world: string): Promise<void> {
      const token = newToken()
      start('space', await fullPath(instanceId), token, { world })
      const told = await followJob(token, LOOKS_FOR_SPACE)
      if (!told) api.jobs?.end(token)
      if (told?.trouble === 'no-space') throw troubleIn(told)
      if (typeof told?.free !== 'number') throw new Trouble(strings.spaceUnknown)
    },
    async backUp(instanceId: string, world: string): Promise<void> {
      const before = new Set((await this.files(instanceId)).map(({ name }) => name))
      const size = await api.appCommand<number>('plugin:worlds|backup_world', { instance: instanceId, world })
      if (!(await this.files(instanceId)).some((file) => !before.has(file.name) && file.size === size)) throw new Error('the backup is not in the folder "backups"')
    },
    remove: (instanceId: string, file: string) => api.appCommand('plugin:files|file_delete', { instanceId, path: `${BACKUPS}/${file}`, recursive: false }),
    startRestore: ({ instance, token }: Restoring, file: string) => start('restore', instance, token, { file }),
    sweep: ({ instance, token: stopped }: Restoring) => {
      const token = newToken()
      api.jobs?.end(stopped)
      start('sweep', instance, token, { stopped })
      return followJob(token, SILENT_LOOKS)
    },
    async giveName(instanceId: string, folder: string, at: number): Promise<string> {
      const worlds = await readWorlds(instanceId)
      const made = worlds.find(({ path }) => path === folder)
      if (!made) return folder
      const taken = new Set(worlds.flatMap((world) => (world === made ? [] : [world.name.toLowerCase()])))
      if (!taken.has(made.name.toLowerCase()) || (await isRunning(instanceId))) return made.name || folder
      const wanted = strings.dated({ world: made.name, date: shortDateOf(at) })
      let newName = wanted
      for (let i = 2; taken.has(newName.toLowerCase()); i++) newName = `${wanted} ${i}`
      return api.appCommand('plugin:worlds|rename_world', { instance: instanceId, world: folder, newName }).then(
        () => newName,
        () => made.name,
      )
    },
  }
}
