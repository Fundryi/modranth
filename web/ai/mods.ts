import { addAlone } from '../modules/shared/add.ts'
import type { Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { ensureNoSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { addPack } from './files.ts'
import { changeFrozen } from './freeze.ts'
import { ensureClosed, ensureFree, ensureInTime, holdMods, lockedWhy, toggle, type Do } from './guards.ts'
import { asMod, entriesOf, expect, isSame, locate, settle, write, type Mod } from './kept.ts'
import { makePlan, readWishes, type Blocked, type Plan, type Step } from './plan.ts'
import { fileOf, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'

export interface Change {
  do: Do | 'edit'
  name: string
  file: string | null
  from: string | null
  to: string | null
  because?: string
}

interface Done {
  made: Change[]
  failed: Blocked[]
  stopped: boolean
}

const ORDER: Do[] = ['unfreeze', 'remove', 'add', 'update', 'off', 'on', 'freeze']
export const USERS = 'The user has changed it since, so it is left as it is.'

export const show = ({ do: act, name, file, from, to, because }: Step): Change => ({ do: act, name, file, from, to, ...(because && { because }) })

export async function carryOut(app: App, instance: AppInstance, { steps, blocked, needed }: Plan, exact = false): Promise<Done> {
  const { id } = instance
  const made: Change[] = []
  const failed = [...blocked]
  const moved = new Map<Listed, Mod>()

  const act = async (step: Step, items: Listed[], target: Mod | null, next: Mod | null, work: () => Promise<unknown>) => {
    const mods = items.map(asMod)
    const at = mods.findIndex((mod) => mod.file === target?.file)
    write(app, instance, expect(entriesOf(app, id), mods, mods[at] ?? null, next))
    let wanted = next
    try {
      const path = await work()
      if (next && typeof path === 'string') {
        wanted = { ...next, file: fileOf(path) }
        write(app, instance, entriesOf(app, id).map((entry) => (isSame(entry.now, next) ? { ...entry, now: wanted } : entry)))
      }
    } finally {
      const after = await readItems(app, instance)
      const now = after.map(asMod)
      const entries = settle(entriesOf(app, id), now)
      const known = locate(entries, now)
      const along = step.do === 'update' ? now.filter((mod) => !known.includes(mod) && needed.has(mod.project ?? '') && !mods.some(({ file }) => file === mod.file)) : []
      write(app, instance, [...entries, ...along.map((mod) => ({ was: null, now: mod }))])
      const isLeft = !wanted && now.some((mod) => isSame(mod, target))
      const there = wanted ? now.findIndex((mod) => isSame(mod, wanted)) : isLeft ? -1 : null
      if (there === null || there >= 0) made.push({ ...show(step), file: there === null ? step.file : (after[there]?.file_path ?? step.file), to: there === null ? null : (now[there]?.version ?? null) })
      if (step.item && there !== null && now[there]) moved.set(step.item, now[there])
      for (const mod of along) made.push({ do: 'add', name: mod.name, file: after[now.indexOf(mod)]?.file_path ?? null, from: null, to: mod.version, because: `The app added it with ${step.name}, which needs it.` })
    }
  }

  const carry = async (step: Step): Promise<string | null> => {
    const { item, version, project, pack, file } = step
    await ensureClosed(app, instance)
    if (pack && file) {
      await addPack(app, instance, file, pack)
      made.push(show(step))
      return null
    }
    const items = await readItems(app, instance)
    if (!item) {
      if (!project || !version || items.some((one) => one.project?.id === project && (!exact || one.version?.id === version.id))) return null
      const next = { file: null, name: step.name, project, version: step.to, versionId: version.id, enabled: true }
      await act(step, items, null, next, () => addAlone(id, project, app.call('addVersion', { instanceId: id, versionId: version.id, reason: 'standalone' })))
      return null
    }
    const expected = moved.get(item) ?? asMod(item)
    const current = items.find((one) => isSame(asMod(one), expected))
    if (!current) return USERS
    const why = lockedWhy(instance, current, step.do)
    if (why) return why
    const target = asMod(current)
    if (step.do === 'freeze' || step.do === 'unfreeze') {
      await changeFrozen(app, instance, current.file_path, step.do === 'freeze')
      made.push(show(step))
    } else if (step.do === 'remove') await act(step, items, target, null, () => app.call('remove', { instanceId: id, projectPath: current.file_path }))
    else if (step.do === 'update') await act(step, items, target, { ...target, file: null, version: step.to, versionId: version?.id ?? null }, () => app.call('switchVersion', { instanceId: id, projectPath: current.file_path, versionId: version?.id }))
    else await act(step, items, target, { ...target, enabled: step.do === 'on' }, () => toggle(app, instance, current, step.do === 'on'))
    return null
  }

  const ordered = ORDER.flatMap((one) => steps.filter((step) => step.do === one))
  for (const [at, step] of ordered.entries()) {
    try {
      const why = await carry(step)
      if (why) failed.push({ name: step.name, why })
    } catch (e) {
      const { code, message } = refusalOf(e)
      const stopped = code === 'RUNNING' || code === 'CHANGED'
      failed.push(...(stopped ? ordered.slice(at) : [step]).map(({ name }) => ({ name, why: message })))
      if (stopped) return { made, failed, stopped }
    }
  }
  return { made, failed, stopped: false }
}

export const modHands = (app: App): Record<string, Hand> => ({
  async change(args) {
    const wishes = readWishes(args.changes)
    const id = textOf(args, 'id')
    const look = async () => {
      const instance = await readInstance(app, args)
      const items = await readItems(app, instance)
      if (args.apply === true) {
        await ensureFree(app, instance)
        ensureNoSearch(app, instance, items)
      }
      return { instance, plan: await makePlan(app, instance, items, wishes) }
    }
    const { instance, plan } = await app.alone(id, async () => {
      if (wishes.some((wish) => wish.all === true)) await app.call('refresh', { instanceId: (await readInstance(app, args)).id })
      return look()
    })
    if (args.apply !== true || !plan.steps.length) return { changes: plan.steps.map(show), blocked: plan.blocked, applied: false }
    await app.consent.allow(instance)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await look()
        const { made, failed } = await carryOut(app, now.instance, now.plan)
        return { changes: made, blocked: failed, applied: made.length > 0 }
      })
    })
  },
})
