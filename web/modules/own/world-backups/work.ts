import type { ReadyApi } from '../../../loader/src/api.ts'
import { isRecord } from '../../../loader/src/settings.ts'
import { shortDateOf, sizeOf, strings } from './strings.ts'

interface AppFile {
  name: string
  type: string
  size: number | null
}

export interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  path?: string
  icon?: string | null
}

export interface Told {
  over?: boolean
  beat?: number
  done?: number
  all?: number
  world?: string
  trouble?: string
  about?: string
  needs?: number
  free?: number
}

export interface Restoring {
  id: string
  instance: string
  token: string
  world: string
  at: number
}

const BACKUPS = 'backups'
const REPORT = `${BACKUPS}/.modranth-job.json`
const UNFINISHED = 'saves/.modranth-back-'
const IN_USE = 'in-use'
const LOOK_MS = 400
const SILENT_LOOKS = 60
const LOOKS_BEFORE_CHECK = 10
const LOOKS_FOR_SPACE = 12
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
  let stopped = false
  api.onDispose(() => {
    stopped = true
  })
  const sleep = (ms: number) => new Promise<void>((resolve) => {
    if (!stopped) api.after(ms, resolve)
  })
  const readList = (instanceId: string, path: string) => api.appCommand<AppFile[]>('plugin:files|file_list', { instanceId, path })
  const readWorlds = async (instanceId: string) => (await api.appCommand<AppWorld[]>('plugin:worlds|get_instance_worlds', { instanceId })).filter(({ type }) => type === 'singleplayer')

  const readText = async (instanceId: string, path: string) => new TextDecoder().decode(new Uint8Array(await api.appCommand<number[]>('plugin:files|file_read', { instanceId, path })))

  const readReport = async (instanceId: string, token: string): Promise<Told | null> => {
    try {
      const told: unknown = JSON.parse(await readText(instanceId, REPORT))
      return isRecord(told) && told.token === token ? (told as Told) : null
    } catch {
      return null
    }
  }
  const forgetReport = (instanceId: string) => api.appCommand('plugin:files|file_delete', { instanceId, path: REPORT, recursive: false }).catch(() => {})
  const newToken = () => crypto.randomUUID().replaceAll('-', '')
  const fullPath = (instanceId: string) => api.appCommand<string>('plugin:instance|instance_get_full_path', { instanceId })
  const start = (job: string, instance: string, token: string, detail: Record<string, string> = {}) => api.startJob?.({ do: job, instance, token, ...detail })

  const follow = async (instanceId: string, token: string, onChange: (told: Told) => void = () => {}, looks = SILENT_LOOKS): Promise<Told | null> => {
    let last = ''
    for (let silent = 0; silent < looks; silent++) {
      const told = await readReport(instanceId, token)
      if (told?.over) {
        void forgetReport(instanceId)
        return told
      }
      const now = JSON.stringify(told)
      if (now !== last) {
        last = now
        silent = 0
        if (told) onChange(told)
      }
      await sleep(LOOK_MS)
    }
    return null
  }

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

  return {
    async files(instanceId: string): Promise<AppFile[]> {
      try {
        return (await readList(instanceId, BACKUPS)).filter(({ type }) => type === 'file')
      } catch (e) {
        if (NOT_THERE.test(reasonOf(e))) return []
        throw e
      }
    },
    fullPath,
    newToken,
    readWorlds,
    async restored(restoring: Restoring, onChange: (told: Told) => void): Promise<Told | null> {
      for (const looks of [LOOKS_BEFORE_CHECK, SILENT_LOOKS]) {
        const told = (await follow(restoring.id, restoring.token, onChange, looks)) ?? (await findMade(restoring))
        if (told) return told
      }
      return null
    },
    async ensureSpace(instanceId: string, world: string): Promise<void> {
      const token = newToken()
      start('space', await fullPath(instanceId), token, { world })
      const told = await follow(instanceId, token, undefined, LOOKS_FOR_SPACE)
      if (told?.trouble === 'no-space') throw troubleIn(told)
    },
    async backUp(instanceId: string, world: string): Promise<void> {
      const before = new Set((await this.files(instanceId)).map(({ name }) => name))
      const size = await api.appCommand<number>('plugin:worlds|backup_world', { instance: instanceId, world })
      if (!(await this.files(instanceId)).some((file) => !before.has(file.name) && file.size === size)) throw new Error('the backup is not in the folder "backups"')
    },
    remove: (instanceId: string, file: string) => api.appCommand('plugin:files|file_delete', { instanceId, path: `${BACKUPS}/${file}`, recursive: false }),
    startRestore: ({ instance, token }: Restoring, file: string) => start('restore', instance, token, { file }),
    sweep: ({ id, instance }: Restoring) => {
      const token = newToken()
      start('sweep', instance, token)
      return follow(id, token)
    },
    async giveName(instanceId: string, folder: string, at: number): Promise<string> {
      const worlds = await readWorlds(instanceId)
      const made = worlds.find(({ path }) => path === folder)
      if (!made) throw new Error('the app cannot read the new world')
      const taken = new Set(worlds.flatMap((world) => (world === made ? [] : [world.name.toLowerCase()])))
      if (!taken.has(made.name.toLowerCase())) return made.name || folder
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
