import { message } from '../../../loader/src/message.ts'
import type { ReadyApi } from '../../../loader/src/api.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { askProgram, follow, newToken, type Told as AnyTold } from '../../shared/jobs.ts'
import { percent, sizeOf } from '../../shared/size.ts'
import { strings } from './strings.ts'

export interface Info {
  seed: string | null
  size?: number | null
}

export interface About {
  size: number
  free: number
  name: string
}

export interface Pick {
  place: string
  folder: string
  name: string | null
}

export interface Made extends AnyTold {
  done?: number
  all?: number
  needs?: number
  free?: number
  world?: string
  name?: string | null
  worlds?: Pick[]
}

export type Asked = { does: 'copy'; world: string } | { does: 'import'; file: string; place?: string }

const LOOK_MS = 300
const SILENT_LOOKS = 100

export class Trouble extends Error {}

function troubleIn(told: Made, isCopy: boolean): Trouble {
  const file = told.about ?? ''
  const texts: Record<string, () => string> = {
    missing: () => (isCopy ? strings.missingWorld : strings.missingFile),
    'in-use': () => strings.inUse,
    changed: () => strings.changed,
    'no-space': () => strings.noSpace({ needs: sizeOf(told.needs ?? 0), free: sizeOf(told.free ?? 0) }),
    unreadable: () => (isCopy ? strings.unreadableWorld : strings.unreadableFile),
    'no-world': () => strings.noWorld,
    damaged: () => strings.damaged({ file }),
    unsafe: () => (isCopy ? strings.linked : strings.unsafe)({ file }),
    'too-big': () => strings.tooBig,
  }
  return new Trouble(texts[told.trouble ?? '']?.() ?? strings.failed({ why: file || (told.trouble ?? '') }))
}

export const inWords = (e: unknown): string => (e instanceof Trouble ? e.message : strings.failed({ why: message(e) }))

export function createWork(api: ReadyApi) {
  const fullPath = (instanceId: string) => api.appCommand<string>('plugin:instance|instance_get_full_path', { instanceId })
  const ask = async (job: string, instance: string, question: Record<string, unknown>, isCopy: boolean, onChange?: (told: Made) => void): Promise<Made> => {
    const token = newToken()
    api.jobs?.start(token, { do: job, instance: await fullPath(instance), ...question })
    const told = await follow<Made>(api, token, LOOK_MS, SILENT_LOOKS, onChange)
    if (!told) throw new Trouble(strings.unclear)
    if (told.trouble) throw troubleIn(told, isCopy)
    return told
  }
  const textOf = (isCopy: boolean, { done = 0, all = 0 }: Made): string => {
    if (!all) return strings.starting
    if (isCopy) return strings.copying({ percent: percent(Math.min(done / all, 1)) })
    const part = (done / all) * 2
    return part < 1 ? strings.checking({ percent: percent(part) }) : strings.unpacking({ percent: percent(Math.min(part - 1, 1)) })
  }

  return {
    infos: async (instance: string, worlds: string[]) => (await askProgram<AnyTold & { worlds: Record<string, Info> }>(api, 'world-info', await fullPath(instance), { worlds })).worlds,
    about: async (instance: string, world: string) => (await ask('world-info', instance, { copy: world }, true)) as AnyTold & About,
    async make(instance: string, { does, ...question }: Asked, onText: (text: string) => void): Promise<Made> {
      const reason = await whyNotNow(api, instance)
      if (reason) throw new Trouble(reason)
      const isCopy = does === 'copy'
      return ask(`world-${does}`, instance, question, isCopy, (told) => onText(textOf(isCopy, told)))
    },
    pickFile: () => api.appCommand<string | null>('plugin:dialog|open', { options: { multiple: false, directory: false, title: strings.import, filters: [{ name: strings.zipFile, extensions: ['zip'] }] } }),
  }
}
