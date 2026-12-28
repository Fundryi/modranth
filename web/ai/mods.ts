import { takePlace } from '../modules/shared/add.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { ensureNoSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { changeDataPack, isInWorld, readDataPack, saveWorlds, tidyPacks } from './datapacks.ts'
import { changeFrozen } from './freeze.ts'
import { ensureClosed, ensureFree, ensureInTime, holdMods, lockedWhy, STOPS, toggle, type Do } from './guards.ts'
import { loadPack } from './packs.ts'
import { adopt, asMod, changeEntries, entriesOf, expect, isSame, isSameContent, keptPacks, listCopies, locate, markBytes, settle, USERS, type Entry, type Mod, type Sharing } from './kept.ts'
import type { Everyday } from './kinds.ts'
import { appTypeIn, comesWith, mainFile, makePlan, NO_ANSWER, readNames, readWishes, takenWhy, type Blocked, type Plan, type Step } from './plan.ts'
import { hiddenAlready } from './private.ts'
import type { Version } from '../modules/shared/content.ts'
import { fileOf, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import { canShareAgain, leaveSharing, readPackIds, readSharing, removeEverywhere, shareAgain, sharesPacks, syncedOf } from './sharing.ts'

export interface Change {
  do: Do | 'edit'
  name: string
  file: string | null
  from: string | null
  to: string | null
  because?: string
  warnings?: string[]
}

export type ChangeNote = (instance: AppInstance, item: Listed, text: string, args: Args) => Promise<unknown>

interface Done {
  made: Change[]
  failed: Blocked[]
  left: string[]
  stopped: boolean
}

const NOT_SHARED = 'The app does not know this old file, so it is not shared any more here. The other instances keep theirs.'
const ORDER: Do[] = ['unfreeze', 'remove', 'add', 'update', 'off', 'on', 'freeze', 'note', 'share']

export const show = ({ do: act, name, file, from, to, because, warnings }: Step): Change => ({ do: act, name, file, from, to, ...(because && { because }), ...(warnings?.length && { warnings }) })

const withSharing = (entry: Entry, shared: Sharing): Entry => ({ ...entry, shared: { ...entry.shared, ...shared } })

const withLast = (entries: Entry[], edit: (entry: Entry) => Entry) => entries.map((entry, i) => (i === entries.length - 1 ? edit(entry) : entry))

export async function carryOut(app: App, instance: AppInstance, { steps, blocked }: Plan, exact: boolean, args: Args, changeNote?: ChangeNote): Promise<Done> {
  const { id } = instance
  const made: Change[] = []
  const failed = [...blocked]
  const moved = new Map<Listed, Mod>()

  const act = async (step: Step, items: Listed[], target: Mod | null, next: Mod | null, work: (note: () => void) => Promise<unknown>, finish = (entry: Entry): Entry => entry, others: Mod[] = []) => {
    const mods = items.map(asMod)
    const at = mods.findIndex((mod) => mod.file === target?.file)
    const expected = (entries: Entry[]) => expect(others.reduce((all, other) => expect(all, mods, null, other), adopt(entries, mods)), mods, mods[at] ?? null, next)
    let wanted = next
    let isSent = false
    const see = async () => {
      const after = await readItems(app, instance)
      const now = after.map(asMod)
      changeEntries(app, instance, args, (entries) => settle(adopt(entries, now), now))
      const entries = entriesOf(app, id)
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
        changeEntries(app, instance, args, (entries) => withLast(expected(entries), finish))
        isSent = true
      })
      if (next && typeof path === 'string') {
        wanted = { ...next, file: fileOf(path) }
        changeEntries(app, instance, args, (entries) => withLast(entries, (entry) => ({ ...entry, now: wanted })))
      }
    } finally {
      if (isSent) await see()
    }
  }

  const freeze = (path: string, locked: boolean, note?: () => void) => app.change('freeze', { instanceId: id, projectPath: path, locked }, args, note)

  const freezeAgain = (path: string) => freeze(path, true).catch((e) => {
    const { code, message } = refusalOf(e)
    throw new Refusal(code, `It was changed, but it is not frozen any more: ${message}`)
  })

  const addAs = async (step: Step, items: Listed[], next: Mod, others: Mod[], work: (note: () => void) => Promise<unknown>) => {
    const isPack = [next, ...others].some(({ file }) => file?.startsWith('resourcepacks/') ?? step.place?.startsWith('resourcepacks/'))
    const before = isPack && (await sharesPacks(app, instance)) ? await readPackIds(app) : null
    await act(step, items, null, next, async (note) => {
      const path = await work(note)
      const seen = (await readItems(app, instance)).find((one) => (typeof path === 'string' ? fileOf(one.file_path) === fileOf(path) : isSame(asMod(one), next)))
      const pack = seen && syncedOf(seen)
      const brought = !!pack && !!before && !before.has(pack.id)
      if (brought && !step.onlyHere) changeEntries(app, instance, args, (entries) => withLast(entries, (entry) => (entry.was ? entry : withSharing(entry, { brought }))))
      if (pack && before && step.onlyHere) await leaveSharing(app, instance, seen, brought, args)
      if (seen && step.lock) await freezeAgain(seen.file_path)
      return path
    }, undefined, others)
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
    if (first) await addAs(step, await readItems(app, instance), first, others, (note) => app.change('addFile', { instanceId: id, projectPath: path, projectType: others.length ? null : appTypeIn(first.file ?? '') }, args, note))
    return null
  })

  const addVersion = (step: Step, project: string, version: Version) => inPlace(project, async () => {
    const { place } = step
    const taken = place ? await takenWhy(readNames(app, id), place) : null
    const items = await readItems(app, instance)
    const isIt = (one: Listed) => one.project?.id === project && (!exact || (one.version?.id === version.id && fileOf(one.file_path).toLowerCase() === place?.toLowerCase()))
    if (items.some(isIt)) return null
    if (taken) return taken
    await addAs(step, items, { file: null, name: step.name, project, version: step.to, versionId: version.id, enabled: true, hash: mainFile(version)?.hashes?.sha1 ?? null }, [], (note) => app.change('addVersion', { instanceId: id, versionId: version.id, reason: 'standalone' }, args, note))
    return null
  })

  const swap = async (step: Step, items: Listed[], current: Listed): Promise<string | null> => {
    const { path, places, version, project, place } = step
    const why = lockedWhy(instance, current, 'remove') ?? (await takenWhy(readNames(app, id), places?.[0] ?? place ?? '', current.file_path))
    if (why) return why
    const start = made.length
    const target = asMod(current)
    const isShared = !!syncedOf(current)
    await act(step, items, target, null, (note) => app.change('remove', { instanceId: id, projectPath: current.file_path }, args, note), (entry) => (isShared && entry.was ? withSharing(entry, { here: true }) : entry))
    const bringBack = async () => {
      made.length = start
      const { versionId } = target
      if (!versionId || (await readItems(app, instance)).some((one) => isSame(asMod(one), step.was ?? null))) return
      await addAs({ ...step, lock: !!target.locked }, await readItems(app, instance), { ...target, file: null, enabled: true }, [], (note) => app.change('addVersion', { instanceId: id, versionId, reason: 'standalone' }, args, note))
      const back = (await readItems(app, instance)).find((one) => one.version?.id === versionId)
      if (back && !target.enabled) await act(step, await readItems(app, instance), asMod(back), { ...asMod(back), enabled: false }, (note) => toggle(app, instance, back, false, args, note))
      made.length = start
    }
    try {
      const failed = path && places ? await addFile(step, path, places) : project && version ? await addVersion(step, project, version) : NO_ANSWER
      if (failed) await bringBack()
      else made.splice(start, 1)
      return failed
    } catch (e) {
      if (refusalOf(e).code !== 'LOST') await bringBack().catch(() => {})
      throw e
    }
  }

  const carry = async (step: Step): Promise<string | null> => {
    const { item, version, project, packs, place, path, places, copy, needsCopy, onlyHere } = step
    await ensureClosed(app, instance)
    if (packs) {
      for (const { file, next, pack } of packs) {
        const bytes = pack && (await loadPack(app, pack, args))
        const now = await readDataPack(app, id, file)
        if (pack && now && step.do === 'add') return USERS
        await changeDataPack(app, instance, file, next && bytes ? { on: next.on, mark: markBytes(bytes) } : next, args, bytes)
      }
      made.push(show(step))
      return null
    }
    if (path && places && !step.isSwap) return addFile(step, path, places)
    const hash = mainFile(version)?.hashes?.sha1 ?? null
    if (!item) return project && version ? addVersion(step, project, version) : null
    const expected = moved.get(item) ?? asMod(item)
    const find = (items: Listed[]) => items.find((one) => fileOf(one.file_path) === expected.file && isSame(asMod(one), expected))
    const withCopy = (entry: Entry, target: Mod): Entry => (copy && entry.was && isSameContent(entry.was, target) ? { ...entry, was: { ...entry.was, copy } } : entry)
    if (needsCopy && !copy) return 'There is no copy of it yet, so it was left as it is. Try again.'
    if (step.isSwap) {
      const items = await readItems(app, instance)
      const current = find(items)
      return current ? swap(step, items, current) : USERS
    }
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
        const isLeaving = onlyHere && !!syncedOf(current)
        await act(step, items, asMod(current), { ...asMod(current), file: null, version: step.to, versionId: version.id, hash }, async (note) => {
          let isNoted = false
          const once = () => {
            if (!isNoted) note()
            isNoted = true
          }
          if (isLeaving) await leaveSharing(app, instance, current, false, args, once)
          if (current.locked) await freeze(current.file_path, false, once)
          const moved = await app.change<unknown>('switchVersion', { instanceId: id, projectPath: current.file_path, versionId: version.id }, args, once).catch(async (e) => {
            if (current.locked) await freeze(current.file_path, true).catch(() => {})
            throw e
          })
          const after = (await readItems(app, instance)).find((one) => (typeof moved === 'string' ? fileOf(one.file_path) === fileOf(moved) : one.version?.id === version.id))
          if ((step.lock ?? current.locked) && after) await freezeAgain(after.file_path)
          return moved
        }, (entry) => ({ ...withCopy(isLeaving ? withSharing(entry, { here: true }) : entry, asMod(current)), brings: comes.projects }))
        return null
      })
    }
    const items = await readItems(app, instance)
    const current = find(items)
    if (!current) return USERS
    const why = lockedWhy(instance, current, step.do)
    if (why) return why
    const target = asMod(current)
    if (step.do === 'note') {
      if (!changeNote) return 'Notes cannot be changed here.'
      await changeNote(instance, current, step.text ?? '', args)
      made.push(show(step))
      return null
    }
    if (step.do === 'share') return share(step, items, current)
    const isShared = !!syncedOf(current)
    if (step.do === 'freeze' || step.do === 'unfreeze') {
      await changeFrozen(app, instance, current.file_path, step.do === 'freeze', args)
      made.push(show(step))
    } else if (step.do === 'remove') {
      const isEverywhere = isShared && !onlyHere
      const sharing: Sharing = isEverywhere ? await readSharing(app, instance, current) : { here: true }
      await act(step, items, target, null, (note) => (isEverywhere ? removeEverywhere(app, instance, current, args, note) : app.change('remove', { instanceId: id, projectPath: current.file_path }, args, note)), (entry) => (isShared && entry.was ? withSharing(withCopy(entry, target), sharing) : withCopy(entry, target)))
    }
    else {
      const isLeaving = isShared && !!onlyHere
      await act(step, items, target, { ...target, enabled: step.do === 'on' }, async (note) => {
        if (isLeaving) await leaveSharing(app, instance, current, false, args, note)
        return toggle(app, instance, current, step.do === 'on', args, isLeaving ? undefined : note)
      }, (entry) => (isLeaving && entry.was ? withSharing(entry, { here: true }) : entry))
    }
    return null
  }

  const share = async (step: Step, items: Listed[], current: Listed): Promise<string | null> => {
    const mods = items.map(asMod)
    const at = items.indexOf(current)
    const isKnown = !step.shared || (await canShareAgain(app, instance, current, step.shared))
    const missing = isKnown && step.was && step.shared ? await shareAgain(app, instance, current, step.was, step.shared, args) : []
    if (missing.length) return missing.join(' ')
    const now = (await readItems(app, instance)).map(asMod)
    if (!now.some(({ file }) => file === mods[at]?.file)) return 'The app took it out again right after it was put back.'
    changeEntries(app, instance, args, (entries) => {
      const found = locate(entries, mods)
      return settle(entries.map(({ shared: _, ...entry }, i) => (found[i] === mods[at] ? entry : (entries[i] as Entry))), now)
    })
    made.push(show(isKnown ? step : { ...step, because: NOT_SHARED }))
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

export const modHands = (app: App, changeNote?: ChangeNote): Record<string, Hand> => ({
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
    const worlds = plan.steps.flatMap(({ packs = [] }) => packs.map(({ world }) => world))
    const kinds: Everyday[] = [...(paths.length + plan.steps.filter(({ packs }) => packs).length < plan.steps.length ? ['content' as const] : []), ...(worlds.length ? ['content' as const, 'worlds' as const] : [])]
    app.consent.ensureMay([...(kinds.length ? kinds : ['content' as const]), ...(paths.length ? ['addFile' as const] : [])], args)
    if (args.apply !== true || !plan.steps.length) return { changes: plan.steps.map(show), blocked: plan.blocked, applied: false }
    const uncopied = plan.steps.flatMap(({ do: act, needsCopy, copy, item }) => (needsCopy && !copy && item ? [{ do: act, item }] : []))
    if (uncopied.length) {
      const folder = await app.call<string>('folder', { instanceId: id })
      const pathOf = (file: string) => (app.api().facts.os === 'windows' ? `${folder}\\${file.replaceAll('/', '\\')}` : `${folder}/${file}`)
      return { applied: false, toCopy: uncopied.map(({ do: act, item: { file_path: path, enabled } }) => hiddenAlready({ do: act, file: wishes.find(({ do: wished, file }) => wished === act && !isInWorld(file ?? '') && fileOf(file ?? '') === fileOf(path))?.file ?? path, path: pathOf(enabled ? path : `${fileOf(path)}.disabled`) }, 'path')) }
    }
    await app.consent.allow([...new Set(kinds)], instance, args, paths.length ? { action: 'addFile', target: id, name: instance.name, lines: paths } : null)
    const ensureSaved = await saveWorlds(app, instance, worlds, args)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await look()
        await ensureSaved()
        const unsaved = now.plan.steps.filter(({ packs = [] }) => packs.some(({ world }) => !worlds.includes(world)))
        if (unsaved.length) throw new Refusal('NOT_READY', 'The worlds were changed just now, so nothing was done. Try again.')
        const unasked = now.plan.steps.filter(({ path }) => path && !paths.includes(path))
        now.plan.steps = now.plan.steps.filter((step) => !unasked.includes(step))
        now.plan.blocked.push(...unasked.map(({ name }) => ({ name, why: 'It could not be added when the user was asked. Try again.' })))
        const { made, failed, left } = await carryOut(app, now.instance, now.plan, false, args, changeNote)
        if (worlds.length) await tidyPacks(app, now.instance, keptPacks(app, id), args).catch(() => {})
        return { changes: made, blocked: failed, applied: made.length > 0, ...(left.length && { left }) }
      })
    })
  },
  async kept() {
    return { copies: listCopies(app) }
  },
})
