import { fittingVersions, loadersOf } from '../modules/shared/add.ts'
import { loadVersions, type Item, type Version } from '../modules/shared/content.ts'
import { loadNeeds } from '../modules/shared/needs.ts'
import { Refusal } from './api.ts'
import type { App } from './app.ts'
import { listNames, lockedWhy, type Do } from './guards.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'

export interface Wish {
  do: Do
  file?: string
  project?: string
  version?: string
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
  type?: string
  version?: Version
}

export interface Blocked {
  name: string
  why: string
}

export interface Plan {
  steps: Step[]
  blocked: Blocked[]
}

export interface Project {
  id: string
  slug: string
  title: string
  project_type: string
}

const ACTS: readonly unknown[] = ['on', 'off', 'add', 'update', 'remove'] satisfies Do[]
const PACK_TYPES: Record<string, string> = { shaderpack: 'shader' }

export const typeOf = (item: Listed) => PACK_TYPES[item.project_type] ?? item.project_type

export function readWishes(value: unknown): Wish[] {
  const text = (part: unknown) => part === undefined || part === null || typeof part === 'string'
  if (!Array.isArray(value) || !value.length || !value.every((wish: Wish) => wish && typeof wish === 'object' && ACTS.includes(wish.do) && [wish.file, wish.project, wish.version].every(text))) {
    throw new Refusal('BAD_REQUEST', '"changes" is a list of {do, file, project, version}, do is on, off, add, update or remove.')
  }
  const wishes = value as Wish[]
  const subjects = wishes.map((wish) => {
    const subject = wish.do === 'add' ? wish.project : wish.file
    if (!subject) throw new Refusal('BAD_REQUEST', wish.do === 'add' ? '"add" needs a project.' : `"${wish.do}" needs the file of the mod.`)
    return fileOf(subject)
  })
  if (new Set(subjects).size !== subjects.length) throw new Refusal('BAD_REQUEST', 'The same mod is in the list twice.')
  return wishes
}

export const readProject = async (app: App, id: string): Promise<Project | undefined> => (await app.api().publicApi.getMany<Project>('/v2/projects', [id]))[0]

export async function makePlan(app: App, instance: AppInstance, items: Listed[], wishes: Wish[]): Promise<Plan> {
  const api = app.api()
  const target = { gameVersion: instance.game_version, loader: instance.loader }
  const here = `Minecraft ${instance.game_version} and ${instance.loader}`
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const will = new Map<Listed, boolean>()
  const coming = new Set<string>()
  const active = (item: Listed) => will.get(item) ?? item.enabled
  const fits = (version: Version, type: string) => version.game_versions.includes(target.gameVersion) && version.loaders.some((loader) => loadersOf(type, target.loader).includes(loader))
  const versionFor = async (id: string, project: string, type: string): Promise<Version | string> => {
    const version = (await loadVersions(api, [id])).get(id)
    if (version?.project_id !== project) return `It has no version with the id "${id}".`
    return fits(version, type) ? version : `Version ${version.version_number} is not for ${here}.`
  }

  const change = async (wish: Wish): Promise<string | null> => {
    const item = items.find((one) => fileOf(one.file_path) === fileOf(wish.file ?? ''))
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
    } else {
      const id = wish.version ?? (item.has_update ? item.update_version_id : null)
      if (!id) return `There is no newer version for ${here}.`
      if (id === item.version?.id) return 'It has this version already.'
      const version = await versionFor(id, item.project?.id ?? '', typeOf(item))
      if (typeof version === 'string') return version
      steps.push({ ...step, to: version.version_number, version })
    }
    return null
  }

  const add = async (wish: Wish): Promise<string | null> => {
    const project = await readProject(app, wish.project ?? '')
    if (!project) return 'There is no such project on Modrinth.'
    const { id, title: name, project_type: type } = project
    const twin = items.find((item) => item.project?.id === id)
    if (twin) return `It is in the instance already, as ${twin.file_path}${twin.enabled ? '' : ', turned off'}.`
    if (type === 'modpack') return 'A modpack cannot be added to an instance.'
    const version = wish.version ? await versionFor(wish.version, id, type) : ((await fittingVersions(api, [{ project: id, type }], target)).get(id) ?? `It has no version for ${here}.`)
    if (typeof version === 'string') return version
    coming.add(id)
    steps.push({ do: 'add', name, file: null, from: null, to: version.version_number, project: id, type, version })
    return null
  }

  for (const wish of wishes) {
    const name = items.find((one) => fileOf(one.file_path) === fileOf(wish.file ?? ''))
    const why = await (wish.do === 'add' ? add(wish) : change(wish))
    if (why) blocked.push({ name: name ? nameOf(name) : (wish.file ?? wish.project ?? ''), why })
  }

  let needsUnknown = false
  const needsOf = async (versions: string[]) => {
    try {
      return await loadNeeds(api, versions.map((id) => ({ version: { id } }) as Item))
    } catch {
      needsUnknown = true
      return null
    }
  }

  let front = steps.flatMap((step) => {
    const version = step.version?.id ?? step.item?.version?.id
    return version && (step.do === 'add' || step.do === 'on' || (step.do === 'update' && step.item && active(step.item))) ? [{ version, name: step.name }] : []
  })
  while (front.length) {
    const known = await needsOf(front.map(({ version }) => version))
    if (!known) break
    const next: typeof front = []
    const absent = new Map<string, string>()
    for (const { version, name } of front) {
      for (const { project, type } of known.needs.get(version) ?? []) {
        if (type !== 'required' || coming.has(project) || absent.has(project)) continue
        const found = items.filter((item) => known.has(item, project))
        if (found.some((item) => active(item) || will.has(item))) continue
        const off = found.find((item) => !lockedWhy(instance, item, 'on'))
        if (off) {
          will.set(off, true)
          steps.push({ do: 'on', name: nameOf(off), file: off.file_path, from: versionOf(off), to: versionOf(off), because: `${name} needs it.`, item: off })
          if (off.version) next.push({ version: off.version.id, name: nameOf(off) })
        } else absent.set(project, name)
      }
    }
    if (absent.size) {
      const ids = [...absent.keys()]
      const [versions, projects] = await Promise.all([fittingVersions(api, ids.map((project) => ({ project, type: 'mod' })), target), api.publicApi.getMany<Project>('/v2/projects', ids)])
      for (const [project, parent] of absent) {
        const version = versions.get(project)
        const name = projects.find(({ id }) => id === project)?.title ?? project
        coming.add(project)
        if (!version) blocked.push({ name, why: `${parent} needs it, but it has no version for ${here}.` })
        else {
          steps.push({ do: 'add', name, file: null, from: null, to: version.version_number, because: `${parent} needs it.`, project, type: 'mod', version })
          next.push({ version: version.id, name })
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
      const users = left.filter((item) => known?.needs.get(item.version?.id ?? '')?.some(({ project, type }) => type === 'required' && !!step.item && known.has(step.item, project) && !left.some((other) => known.has(other, project))))
      if (users.length) step.because = `Still turned on and will not start without it: ${listNames(users)}.`
    }
  }
  if (needsUnknown) for (const step of steps) step.because ??= 'Modrinth does not answer, so it is not known what needs what.'
  return { steps, blocked }
}
