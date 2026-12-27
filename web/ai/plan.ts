import { fittingVersions, loadersOf } from '../modules/shared/add.ts'
import { loadVersions, type Item, type Version } from '../modules/shared/content.ts'
import { clashes, has, loadNeeds, type Need } from '../modules/shared/needs.ts'
import { Refusal } from './api.ts'
import type { App } from './app.ts'
import { packPath, packSize, type PackFile } from './files.ts'
import { listNames, lockedWhy, sharesWithOthers, type Do } from './guards.ts'
import { isFrozenByUs } from './freeze.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'
import { readWorlds } from './worlds.ts'

export interface Wish {
  do: Do
  file?: string
  project?: string
  version?: string
  type?: string
  world?: string
  all?: boolean
}

export interface Step {
  do: Do
  name: string
  file: string | null
  from: string | null
  to: string | null
  because?: string
  item?: Listed
  project?: string
  version?: Version
  pack?: PackFile
}

export interface Blocked {
  name: string
  why: string
}

export interface Plan {
  steps: Step[]
  blocked: Blocked[]
  needed: Set<string>
}

export interface Project {
  id: string
  slug: string
  title: string
  description: string
  project_type: string
  loaders?: string[]
  icon_url?: string | null
}

const ACTS: readonly unknown[] = ['on', 'off', 'add', 'update', 'remove', 'freeze', 'unfreeze'] satisfies Do[]
const ALL = '*'
const DATAPACK = 'datapack'
const PACK_TYPES: Record<string, string> = { shaderpack: 'shader' }

export const typeOf = (item: Listed) => PACK_TYPES[item.project_type] ?? item.project_type

export function readWishes(value: unknown): Wish[] {
  const text = (part: unknown) => part === undefined || part === null || typeof part === 'string'
  if (!Array.isArray(value) || !value.length || !value.every((wish: Wish) => wish && typeof wish === 'object' && ACTS.includes(wish.do) && [wish.file, wish.project, wish.version, wish.type, wish.world].every(text))) {
    throw new Refusal('BAD_REQUEST', '"changes" is a list of {do, file, project, version, type, world, all}, do is on, off, add, update, remove, freeze or unfreeze.')
  }
  const wishes = value as Wish[]
  const subjects = wishes.map((wish) => {
    const subject = wish.do === 'add' ? wish.project : wish.do === 'update' && wish.all === true ? ALL : wish.file
    if (!subject) throw new Refusal('BAD_REQUEST', wish.do === 'add' ? '"add" needs a project.' : `"${wish.do}" needs the file of the mod.`)
    return fileOf(subject)
  })
  if (new Set(subjects).size !== subjects.length) throw new Refusal('BAD_REQUEST', 'The same mod is in the list twice.')
  return wishes
}

export const kindOf = ({ project_type: type, loaders }: Project, asked?: unknown): string => (type === 'mod' && loaders?.includes(DATAPACK) && (asked === DATAPACK || loaders.every((loader) => loader === DATAPACK)) ? DATAPACK : type)

export const readProject = async (app: App, id: string): Promise<Project | undefined> => (await app.api().publicApi.getMany<Project>('/v2/projects', [id]))[0]

export async function makePlan(app: App, instance: AppInstance, items: Listed[], wishes: Wish[]): Promise<Plan> {
  const api = app.api()
  const target = { gameVersion: instance.game_version, loader: instance.loader }
  const here = (type: string) => `Minecraft ${instance.game_version}${type === 'mod' ? ` and ${instance.loader}` : ''}`
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const will = new Map<Listed, boolean>()
  const coming = new Set<string>()
  const newer = new Map<Listed, string>()
  const byFile = new Map(items.map((item) => [fileOf(item.file_path), item]))
  const active = (item: Listed) => will.get(item) ?? item.enabled
  const fits = (version: Version, type: string) => version.game_versions.includes(target.gameVersion) && version.loaders.some((loader) => loadersOf(type, target.loader).includes(loader))
  const versionFor = async (id: string, project: string, type: string): Promise<Version | string> => {
    const version = (await loadVersions(api, [id])).get(id)
    if (version?.project_id !== project) return `It has no version with the id "${id}".`
    return fits(version, type) ? version : `Version ${version.version_number} is not for ${here(type)}.`
  }

  let needsUnknown = false
  const read = new Map<string, Need[]>()
  const needsOf = async (versions: string[]) => {
    const unread = versions.filter((id) => !read.has(id))
    try {
      const { needs } = unread.length ? await loadNeeds(api, unread.map((id) => ({ version: { id } }) as Item)) : { needs: read }
      for (const id of unread) read.set(id, needs.get(id) ?? [])
      return read
    } catch {
      needsUnknown = true
      return null
    }
  }

  const clashOf = async (project: string, version: string, self?: Listed): Promise<string | null> => {
    const others = [
      ...items.filter((item) => item !== self && active(item) && item.project && item.project.id !== project).map((item) => ({ name: nameOf(item), project: item.project?.id ?? '', version: newer.get(item) ?? item.version?.id ?? '' })),
      ...steps.flatMap((step) => (step.do === 'add' && step.project && step.version ? [{ name: step.name, project: step.project, version: step.version.id }] : [])),
    ]
    const known = await needsOf([version, ...others.flatMap((other) => other.version || [])])
    const says = (from: string, about: { project: string; version: string }) => clashes(known?.get(from) ?? [], about.project, about.version)
    const found = others.find((other) => says(version, other) || says(other.version, { project, version }))
    return found ? `It does not work with ${found.name}, as one of the two declares on Modrinth. Turn ${found.name} off first or in the same list.` : null
  }

  const change = async (wish: Wish): Promise<string | null> => {
    const item = byFile.get(fileOf(wish.file ?? ''))
    if (!item) return 'This file is not in the instance.'
    const why = lockedWhy(instance, item, wish.do)
    if (why) return why
    const now = versionOf(item)
    const step = { do: wish.do, name: nameOf(item), file: item.file_path, from: now, to: now, item }
    if (wish.do === 'on' || wish.do === 'off') {
      const on = wish.do === 'on'
      if (item.enabled === on) return `It is turned ${wish.do} already.`
      will.set(item, on)
      steps.push(step)
    } else if (wish.do === 'remove') {
      will.set(item, false)
      steps.push({ ...step, to: null })
    } else if (wish.do === 'freeze') {
      if (item.locked) return 'It is frozen already.'
      steps.push(step)
    } else if (wish.do === 'unfreeze') {
      if (!item.locked) return 'It is not frozen.'
      if (!isFrozenByUs(app, instance.id, item)) return 'The user has frozen it, so only the user can unfreeze it.'
      steps.push(step)
    } else {
      const id = wish.version ?? (item.has_update ? item.update_version_id : null)
      if (!id) return `There is no newer version for ${here(typeOf(item))}.`
      if (id === item.version?.id) return 'It has this version already.'
      const version = await versionFor(id, item.project?.id ?? '', typeOf(item))
      if (typeof version === 'string') return version
      const clash = active(item) ? await clashOf(item.project?.id ?? '', version.id, item) : null
      if (clash && !(await clashOf(item.project?.id ?? '', item.version?.id ?? '', item))) return clash
      newer.set(item, version.id)
      steps.push({ ...step, to: version.version_number, version })
    }
    return null
  }

  const addToWorld = async ({ world }: Wish, name: string, version: Version): Promise<string | null> => {
    const { worlds } = await readWorlds(app, instance.id)
    const folders = worlds.map(({ folder }) => folder)
    if (!world || !folders.includes(world)) return `A data pack goes into one world. Name its folder as "world": ${folders.join(', ') || 'there is none yet'}.`
    const pack = (version as Version & { files?: PackFile[] }).files?.find(({ filename }) => /\.zip$/i.test(filename))
    const file = pack && packPath(world, pack)
    if (!file) return 'Its file cannot be put into a world by an AI.'
    if ((await packSize(app, instance.id, file)) !== null) return `It is there already, as ${file}.`
    steps.push({ do: 'add', name, file, from: null, to: version.version_number, pack, ...(version.dependencies?.some((need) => need.dependency_type === 'required') && { because: 'It needs other projects, which are not added with it. Look at its versions.' }) })
    return null
  }

  const add = async (wish: Wish): Promise<string | null> => {
    const project = await readProject(app, wish.project ?? '')
    if (!project) return 'There is no such project on Modrinth.'
    const { id, title: name } = project
    const type = kindOf(project, wish.type)
    const twin = items.find((item) => item.project?.id === id)
    if (twin) return `It is in the instance already, as ${twin.file_path}${twin.enabled ? '' : ', turned off'}.`
    if (coming.has(id)) return 'It is in the list twice.'
    if (type === 'modpack') return 'A modpack cannot be added to an instance.'
    const version = wish.version ? await versionFor(wish.version, id, type) : ((await fittingVersions(api, [{ project: id, type }], target)).get(id) ?? `It has no version for ${here(type)}.`)
    if (typeof version === 'string') return version
    if (type === DATAPACK) return addToWorld(wish, name, version)
    if (type === 'resourcepack' && (await sharesWithOthers(app, instance, 'resource_packs'))) return 'The app shares the resource packs of the user between his instances, so it would get into the others too. Only the user can add it.'
    const clash = await clashOf(id, version.id)
    if (clash) return clash
    coming.add(id)
    steps.push({ do: 'add', name, file: null, from: null, to: version.version_number, project: id, version })
    return null
  }

  const updates = (kind?: string): Wish[] => {
    const named = new Set(wishes.map(({ file }) => fileOf(file ?? '')))
    const waiting = items.filter((item) => item.has_update && !item.locked && (!kind || typeOf(item) === kind) && !named.has(fileOf(item.file_path)))
    const locked = new Map<string, Listed[]>()
    for (const item of waiting) {
      const why = lockedWhy(instance, item, 'update')
      if (why) locked.set(why, [...(locked.get(why) ?? []), item])
    }
    blocked.push(...[...locked].map(([why, some]) => ({ name: some.length > 3 ? `${some.length} files` : listNames(some), why })))
    return waiting.filter((item) => !lockedWhy(instance, item, 'update')).map((item) => ({ do: 'update', file: item.file_path }))
  }

  const asked = wishes.flatMap((one) => (one.do === 'update' && one.all === true ? updates(one.type) : [one]))
  const wanted = asked.flatMap((wish) => (wish.do === 'update' ? (wish.version ?? byFile.get(fileOf(wish.file ?? ''))?.update_version_id ?? []) : []))
  if (wanted.length > 1) {
    await loadVersions(api, wanted)
    await needsOf([...wanted, ...items.flatMap((item) => item.version?.id ?? [])])
  }
  const place = ({ do: act }: Wish) => (act === 'add' ? 2 : act === 'update' ? 1 : 0)
  for (const wish of asked.sort((a, b) => place(a) - place(b))) {
    const name = byFile.get(fileOf(wish.file ?? ''))
    const why = await (wish.do === 'add' ? add(wish) : change(wish))
    if (why) blocked.push({ name: name ? nameOf(name) : (wish.file ?? wish.project ?? ''), why })
  }

  let front = steps.flatMap((step) => {
    const version = step.version?.id ?? step.item?.version?.id
    const update = step.do === 'update'
    return version && !step.pack && (step.do === 'add' || step.do === 'on' || update) ? [{ version, name: step.name, update, runs: !update || (!!step.item && active(step.item)) }] : []
  })
  const needed = new Set<string>()
  while (front.length) {
    const known = await needsOf(front.map(({ version }) => version))
    if (!known) break
    const next: typeof front = []
    const absent = new Map<string, string>()
    for (const { version, name, update, runs } of front) {
      for (const { project, type } of known.get(version) ?? []) {
        if (type !== 'required') continue
        needed.add(project)
        if (coming.has(project) || absent.has(project)) continue
        const found = items.filter((item) => has(item, project))
        const appAdds = update && instance.loader !== 'quilt' && !found.some((item) => item.project?.id === project)
        if (!found.length || appAdds) {
          absent.set(project, name)
          continue
        }
        if (!runs || found.some((item) => active(item) || will.has(item))) continue
        const off = found.find((item) => !lockedWhy(instance, item, 'on'))
        if (off) {
          will.set(off, true)
          steps.push({ do: 'on', name: nameOf(off), file: off.file_path, from: versionOf(off), to: versionOf(off), because: `${name} needs it.`, item: off })
          if (off.version) next.push({ version: off.version.id, name: nameOf(off), update: false, runs: true })
        } else blocked.push({ name: listNames(found), why: `${name} needs it, but it is turned off. ${lockedWhy(instance, found[0] as Listed, 'on')}` })
      }
    }
    if (absent.size) {
      const ids = [...absent.keys()]
      const projects = new Map((await api.publicApi.getMany<Project>('/v2/projects', ids)).map((project) => [project.id, project]))
      const kind = (project: string) => projects.get(project)?.project_type ?? 'mod'
      const versions = await fittingVersions(api, ids.map((project) => ({ project, type: kind(project) })), target)
      await needsOf([...versions.values()].map(({ id }) => id))
      for (const [project, parent] of absent) {
        const version = versions.get(project)
        const name = projects.get(project)?.title ?? project
        coming.add(project)
        const clash = version && (await clashOf(project, version.id))
        if (!version) blocked.push({ name, why: `${parent} needs it, but it has no version for ${here(kind(project))}.` })
        else if (clash) blocked.push({ name, why: `${parent} needs it. ${clash}` })
        else {
          steps.push({ do: 'add', name, file: null, from: null, to: version.version_number, because: `${parent} needs it.`, project, version })
          next.push({ version: version.id, name, update: false, runs: true })
        }
      }
    }
    front = next
  }

  const going = steps.filter((step) => step.do === 'off' || step.do === 'remove')
  if (going.length) {
    const left = items.filter(active)
    const known = await needsOf(left.flatMap((item) => item.version?.id ?? []))
    for (const step of going) {
      const users = left.filter((item) => known?.get(item.version?.id ?? '')?.some(({ project, type }) => type === 'required' && !!step.item && has(step.item, project) && !left.some((other) => has(other, project))))
      if (users.length) step.because = `Still turned on and will not start without it: ${listNames(users)}.`
    }
  }
  if (needsUnknown) for (const step of steps) step.because ??= 'Modrinth does not answer, so it is not known what needs what.'
  return { steps, blocked, needed }
}
