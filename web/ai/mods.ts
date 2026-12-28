import { takePlace } from '../modules/shared/add.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { ensureNoSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { changeFrozen } from './freeze.ts'
import { ensureClosed, ensureFree, ensureInTime, holdMods, lockedWhy, STOPS, toggle, type Do } from './guards.ts'
import { addPack, loadPack } from './packs.ts'
import { adopt, asMod, entriesOf, expect, isSame, isSameContent, listCopies, settle, USERS, write, type Entry, type Mod } from './kept.ts'
import { appTypeIn, comesWith, mainFile, makePlan, NO_ANSWER, readNames, readWishes, takenWhy, type Blocked, type Plan, type Step } from './plan.ts'
import { hiddenAlready } from './private.ts'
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
  left: string[]
  stopped: boolean
}

const ORDER: Do[] = ['unfreeze', 'remove', 'add', 'update', 'off', 'on', 'freeze']

export const show = ({ do: act, name, file, from, to, because }: Step): Change => ({ do: act, name, file, from, to, ...(because && { because }) })

export async function carryOut(app: App, instance: AppInstance, { steps, blocked }: Plan, exact: boolean, args: Args): Promise<Done> {
  const { id } = instance
  const made: Change[] = []
  const failed = [...blocked]
  const moved = new Map<Listed, Mod>()

  const act = async (step: Step, items: Listed[], target: Mod | null, next: Mod | null, work: (note: () => void) => Promise<unknown>, finish = (entry: Entry): Entry => entry, others: Mod[] = []) => {
    const mods = items.map(asMod)
    const at = mods.findIndex((mod) => mod.file === target?.file)
    const expected = expect(others.reduce((entries, other) => expect(entries, mods, null, other), adopt(entriesOf(app, id), mods)), mods, mods[at] ?? null, next)
    let wanted = next
    let isSent = false
    const see = async () => {
      const after = await readItems(app, instance)
      const now = after.map(asMod)
      const entries = settle(adopt(entriesOf(app, id), now), now)
      write(app, instance, entries)
      const along = now.filter((mod) => !mods.some(({ file }) => file === mod.file) && entries.some((entry) => entry.by !== undefined && entry.now?.file === mod.file))
      const isLeft = !wanted && now.some((mod) => mod.file === target?.file && isSame(mod, target))
      const isThere = (mod: Mod) => mod.file === wanted?.file && isSame(mod, wanted)
      const there = wanted ? (now.some(isThere) ? now.findIndex(isThere) : now.findIndex((mod) => isSame(mod, wanted))) : isLeft ? -1 : null
      if (there === null || there >= 0) made.push({ ...show(step), file: there === null ? step.file : (after[there]?.file_path ?? step.file), to: there === null ? null : (now[there]?.version ?? null) })
      if (step.item && there !== null && now[there]) moved.set(step.item, now[there])
      for (const mod of along) made.push({ do: 'add', name: mod.name, file: after[now.indexOf(mod)]?.file_path ?? null, from: null, to: mod.version, because: `The app added it with ${quoted(step.name)}, which needs it.` })
    }
    try {
      const path = await work(() => {
        write(app, instance, expected.map((entry, i) => (i === expected.length - 1 ? finish(entry) : entry)))
        isSent = true
      })
      if (next && typeof path === 'string') {
        wanted = { ...next, file: fileOf(path) }
        write(app, instance, entriesOf(app, id).map((entry, i) => (i === expected.length - 1 ? { ...entry, now: wanted } : entry)))
      }
    } finally {
      if (isSent) await see()
    }
  }

  const inPlace = async (project: string | null, work: () => Promise<string | null>): Promise<string | null> => {
    const leave = takePlace(id, project ?? '')
    if (!leave) throw new Refusal('NOT_READY', `The app is adding something to ${quoted(instance.name)} right now. Try again when that is done.`)
    let added: string[] = []
    try {
      const why = await work()
      if (!why && project) added = [project]
      return why
    } finally {
      leave(added)
    }
  }

  const addFile = (step: Step, path: string, places: string[]) => inPlace(null, async () => {
    const names = readNames(app, id)
    for (const place of places) {
      const taken = await takenWhy(names, place)
      if (taken) return taken
    }
    const { copy: _, ...was } = step.was ?? { name: step.name, project: null, version: null, versionId: null, hash: null }
    const [first = null, ...others] = places.map((file): Mod => ({ ...was, file, enabled: fileOf(path) === path }))
    await act(step, await readItems(app, instance), null, first, (note) => app.change('addFile', { instanceId: id, projectPath: path, projectType: others.length ? null : appTypeIn(first?.file ?? '') }, args, note), undefined, others)
    return null
  })

  const carry = async (step: Step): Promise<string | null> => {
    const { item, version, project, pack, file, place, path, places, copy, needsCopy } = step
    await ensureClosed(app, instance)
    if (pack && file) {
      const bytes = await loadPack(app, pack, args)
      await addPack(app, instance, file, bytes, args)
      made.push(show(step))
      return null
    }
    if (path && places) return addFile(step, path, places)
    const hash = mainFile(version)?.hashes?.sha1 ?? null
    if (!item) {
      if (!project || !version) return null
      return inPlace(project, async () => {
        const taken = place ? await takenWhy(readNames(app, id), place) : null
        const items = await readItems(app, instance)
        const isIt = (one: Listed) => one.project?.id === project && (!exact || (one.version?.id === version.id && fileOf(one.file_path).toLowerCase() === place?.toLowerCase()))
        if (items.some(isIt)) return null
        if (taken) return taken
        await act(step, items, null, { file: null, name: step.name, project, version: step.to, versionId: version.id, enabled: true, hash }, (note) => app.change('addVersion', { instanceId: id, versionId: version.id, reason: 'standalone' }, args, note))
        return null
      })
    }
    const expected = moved.get(item) ?? asMod(item)
    const find = (items: Listed[]) => items.find((one) => fileOf(one.file_path) === expected.file && isSame(asMod(one), expected))
    if (step.do === 'update' && version) {
      return inPlace(item.project?.id ?? '', async () => {
        const names = readNames(app, id)
        const comes = await comesWith(app, instance, await readItems(app, instance), version.id, names).catch(() => null)
        if (!comes) return NO_ANSWER
        const taken = place ? await takenWhy(names, place, expected.file) : null
        await ensureClosed(app, instance)
        const items = await readItems(app, instance)
        const current = find(items)
        if (!current) return USERS
        const why = lockedWhy(instance, current, step.do) ?? taken ?? comes.why
        if (why) return why
        await act(step, items, asMod(current), { ...asMod(current), file: null, version: step.to, versionId: version.id, hash }, (note) => app.change('switchVersion', { instanceId: id, projectPath: current.file_path, versionId: version.id }, args, note), (entry) => ({ ...entry, brings: comes.projects }))
        return null
      })
    }
    const items = await readItems(app, instance)
    const current = find(items)
    if (!current) return USERS
    const why = lockedWhy(instance, current, step.do)
    if (why) return why
    const target = asMod(current)
    if (step.do === 'freeze' || step.do === 'unfreeze') {
      await changeFrozen(app, instance, current.file_path, step.do === 'freeze', args)
      made.push(show(step))
    } else if (step.do === 'remove') {
      if (needsCopy && !copy) return 'There is no copy of it yet, so it was not removed. Try again.'
      const withCopy = (entry: Entry): Entry => (copy && entry.was && isSameContent(entry.was, target) ? { ...entry, was: { ...entry.was, copy } } : entry)
      await act(step, items, target, null, (note) => app.change('remove', { instanceId: id, projectPath: current.file_path }, args, note), withCopy)
    }
    else await act(step, items, target, { ...target, enabled: step.do === 'on' }, (note) => toggle(app, instance, current, step.do === 'on', args, note))
    return null
  }

  const ordered: Step[] = []
  const seen = new Set<Step>()
  const line = (step: Step) => {
    if (seen.has(step)) return
    seen.add(step)
    step.needs?.forEach(line)
    ordered.push(step)
  }
  for (const one of ORDER) steps.filter((step) => step.do === one).forEach(line)
  const undone = new Set<Step>()
  for (const [at, step] of ordered.entries()) {
    try {
      const need = step.needs?.find((one) => undone.has(one))
      const why = need ? `It needs ${need.name}, which could not be added or turned on.` : await carry(step)
      if (!why) continue
      undone.add(step)
      failed.push({ name: step.name, why })
    } catch (e) {
      undone.add(step)
      const { code, message } = refusalOf(e)
      if (code === 'LOST') return { made, failed, left: ordered.slice(at).map(({ name }) => name), stopped: true }
      const stopped = STOPS.includes(code)
      failed.push(...(stopped ? ordered.slice(at) : [step]).map(({ name }) => ({ name, why: message })))
      if (stopped) return { made, failed, left: [], stopped }
    }
  }
  return { made, failed, left: [], stopped: false }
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
    const paths = plan.steps.flatMap(({ path }) => path ?? [])
    app.consent.ensureMay(paths.length ? ['content', 'addFile'] : ['content'], args)
    if (args.apply !== true || !plan.steps.length) return { changes: plan.steps.map(show), blocked: plan.blocked, applied: false }
    const uncopied = plan.steps.flatMap(({ needsCopy, copy, item }) => (needsCopy && !copy && item ? [item] : []))
    if (uncopied.length) {
      const folder = await app.call<string>('folder', { instanceId: id })
      const pathOf = (file: string) => (app.api().facts.os === 'windows' ? `${folder}\\${file.replaceAll('/', '\\')}` : `${folder}/${file}`)
      return { applied: false, toCopy: uncopied.map(({ file_path: path, enabled }) => hiddenAlready({ file: wishes.find(({ do: act, file }) => act === 'remove' && fileOf(file ?? '') === fileOf(path))?.file ?? path, path: pathOf(enabled ? path : `${fileOf(path)}.disabled`) }, 'path')) }
    }
    await app.consent.allow(paths.length < plan.steps.length ? ['content'] : [], instance, args, paths.length ? { action: 'addFile', target: id, name: instance.name, lines: paths } : null)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await look()
        const unasked = now.plan.steps.filter(({ path }) => path && !paths.includes(path))
        now.plan.steps = now.plan.steps.filter((step) => !unasked.includes(step))
        now.plan.blocked.push(...unasked.map(({ name }) => ({ name, why: 'It could not be added when the user was asked. Try again.' })))
        const { made, failed, left } = await carryOut(app, now.instance, now.plan, false, args)
        return { changes: made, blocked: failed, applied: made.length > 0, ...(left.length && { left }) }
      })
    })
  },
  async kept() {
    return { copies: listCopies(app) }
  },
})
