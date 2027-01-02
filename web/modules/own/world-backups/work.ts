import type { ReadyApi } from '../../../loader/src/api.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { askProgram, follow, newToken, NoProgram, type Told as AnyTold } from '../../shared/jobs.ts'
import { sizeOf } from '../../shared/size.ts'
import { shortDateOf, strings } from './strings.ts'

export interface AppWorld {
  type: 'singleplayer' | 'server'
  name: string
  path?: string
}

export interface Told extends AnyTold {
  done?: number
  all?: number
  world?: string
  name?: string | null
  busy?: boolean
  rest?: boolean
  needs?: number
  free?: number
}

export interface Inside {
  folder: string
  name: string | null
}

interface Listing {
  files: Array<{ file: string; size: number; at: number; inside?: Inside | null }>
  folders: string[]
}

export interface Restoring {
  id: string
  instance: string
  token: string
  world: string
  at: number
}

const BACKUPS = 'backups'
const LOOK_MS = 400
const SILENT_LOOKS = 60
const MOST_UNANSWERED = 3
const LOOKS_FOR_SPACE = 30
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
  const onlyWorlds = (all: AppWorld[]) => all.filter(({ type }) => type === 'singleplayer')

  const fullPath = (instanceId: string) => api.appCommand<string>('plugin:instance|instance_get_full_path', { instanceId })
  const start = (job: string, instance: string, token: string, detail: Record<string, string> = {}) => api.jobs?.start(token, { do: job, instance, ...detail })
  const followJob = (token: string, looks: number, onChange?: (told: Told) => void) => follow(api, token, LOOK_MS, looks, onChange)

  return {
    worlds: (instanceId: string) => {
      const all = api.contentQuery<AppWorld[]>(['worlds', instanceId])
      return all && onlyWorlds(all)
    },
    list: async (instanceId: string, known: string[]) => askProgram<AnyTold & Listing>(api, 'backups', await fullPath(instanceId), { known }),
    fullPath,
    newToken,
    async restored({ instance, token }: Restoring, onChange: (told: Told) => void): Promise<Told | null> {
      for (let unanswered = 0; unanswered < MOST_UNANSWERED; ) {
        const told = await followJob(token, SILENT_LOOKS, onChange)
        if (told) return told
        const ended = await askProgram<Told>(api, 'sweep', instance, { stopped: token }).catch((e): Told | null => (e instanceof NoProgram ? null : { rest: false }))
        if (!ended) unanswered++
        else if (!ended.busy) return (await followJob(token, 1)) ?? ended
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
    backUp: (instanceId: string, world: string) => api.appCommand<number>('plugin:worlds|backup_world', { instance: instanceId, world }),
    remove: (instanceId: string, file: string) => api.appCommand('plugin:files|file_delete', { instanceId, path: `${BACKUPS}/${file}`, recursive: false }),
    startRestore: ({ instance, token }: Restoring, file: string) => start('restore', instance, token, { file }),
    async giveName(instanceId: string, folder: string, name: string, at: number): Promise<string> {
      const worlds = onlyWorlds(await api.appCommand<AppWorld[]>('plugin:worlds|get_instance_worlds', { instanceId }))
      const taken = new Set(worlds.flatMap((world) => (world.path === folder ? [] : [world.name.toLowerCase()])))
      if (!taken.has(name.toLowerCase()) || (await whyNotNow(api, instanceId))) return name
      const wanted = strings.dated({ world: name, date: shortDateOf(at) })
      let newName = wanted
      for (let i = 2; taken.has(newName.toLowerCase()); i++) newName = `${wanted} ${i}`
      return api.appCommand('plugin:worlds|rename_world', { instance: instanceId, world: folder, newName }).then(
        () => newName,
        () => name,
      )
    },
  }
}
