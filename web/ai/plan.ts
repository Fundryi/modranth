import { fittingVersions, loadersOf } from '../modules/shared/add.ts'
import { loadVersions, type Item, type Version, type VersionFile } from '../modules/shared/content.ts'
import { clashes, has, loadNeeds, otherPin, quiltOwn, standsFor, type Need } from '../modules/shared/needs.ts'
import { quoted, Refusal } from './api.ts'
import type { App } from './app.ts'
import { list, type PackFile } from './files.ts'
import { describePacks, isInWorld, planPack, worldSize, type PackChange } from './datapacks.ts'
import { listNames, lockedWhy, type Do } from './guards.ts'
import { isFrozenByUs } from './freeze.ts'
import { entriesOf, isSameContent, type Mod, type Sharing } from './kept.ts'
import { fileOf, nameOf, versionOf, type AppInstance, type Listed } from './instances.ts'
import { packPath } from './packs.ts'
import { RESOURCE_PACK, sharedWith, syncedOf, warnOfSharing } from './sharing.ts'
import { readWorlds } from './worlds.ts'

interface Wish {
  do: Do
  file?: string
  project?: string
  version?: string
  type?: string
  world?: string
  path?: string
  copy?: string
  all?: boolean
  onlyHere?: boolean
  text?: string
}

export interface Step {
  do: Do
  name: string
  file: string | null
  from: string | null
  to: string | null
  because?: string
  warnings?: string[]
  item?: Listed
  project?: string
  version?: Version
  packs?: PackChange[]
  onlyHere?: boolean
  lock?: boolean
  text?: string
  shared?: Sharing
  place?: string
  path?: string
  places?: string[]
  was?: Mod
  needsCopy?: boolean
  isSwap?: boolean
  copy?: string
  needs?: Step[]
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
  description: string
  project_type: string
  loaders?: string[]
  icon_url?: string | null
}

const ACTS: readonly unknown[] = ['on', 'off', 'add', 'update', 'remove', 'freeze', 'unfreeze', 'note'] satisfies Do[]
const ALL = '*'
const DATAPACK = 'datapack'
const PACK_TYPES: Record<string, string> = { shaderpack: 'shader' }
const NO_PROJECT: Omit<Project, 'id'> = { slug: '', title: '', description: '', project_type: 'mod' }
const FOLDERS: Record<string, string> = { resourcepack: 'resourcepacks', shader: 'shaderpacks' }
const FILE_FOLDERS: Record<string, string> = { mod: 'mods', ...FOLDERS, [DATAPACK]: 'datapacks' }
const JAR = /\.jar$/i
const SHADERS = 'shaderpacks/'
const SHADER_MOD = /\b(?:iris|oculus|optifine|canvas)\b/i
const NO_SHADER_MOD = 'It does nothing here until a mod for shaders is turned on, such as Iris, and Minecraft without a loader takes only OptiFine.'
const COPIED = 'A copy of the file is kept first, so that "Put back" can bring it back.'
const COPIED_OLD = 'Nobody can count on getting the old file from Modrinth again, so a copy is kept first and "Put back" uses that. The app may then know it only as a file and find no updates for it.'
const NOT_COPIED = 'The old file could not be copied, so nobody could bring it back. It is left as it is, and can be turned off instead.'
const NO_WORLD = 'It goes into the folder datapacks of the instance. Minecraft itself reads only the data packs of a world, so this one needs a mod that loads it.'
const NEWEST_SHOWN = 5
const MAY_FAIL = 'The game may not start with it.'
export const NO_ANSWER = 'Modrinth does not answer, so it is not certain that the old file can be had again. Try again later.'

const listTypes = Object.keys(FILE_FOLDERS).join(', ')
const nameOfFile = (path: string): string => path.split(/[\\/]/).at(-1) ?? ''

export const typeOf = (item: Listed) => PACK_TYPES[item.project_type] ?? item.project_type

export function readWishes(value: unknown): Wish[] {
  const text = (part: unknown) => part === undefined || part === null || typeof part === 'string'
  if (!Array.isArray(value) || !value.length || !value.every((wish: Wish) => wish && typeof wish === 'object' && ACTS.includes(wish.do) && [wish.file, wish.project, wish.version, wish.type, wish.world, wish.path, wish.copy, wish.text].every(text))) {
    throw new Refusal('BAD_REQUEST', '"changes" is a list of {do, file, project, path, version, type, world, all, only_here, text}, do is on, off, add, update, remove, freeze, unfreeze or note.')
  }
  const wishes = value as Wish[]
  const subjects = wishes.map((wish) => {
    if (wish.do === 'note' && typeof wish.text !== 'string') throw new Refusal('BAD_REQUEST', '"note" needs "text", an empty one removes the note.')
    const subject = wish.do === 'add' ? (wish.path ?? wish.project) : wish.do === 'update' && wish.all === true ? ALL : wish.file
    if (!subject) throw new Refusal('BAD_REQUEST', wish.do === 'add' ? '"add" needs a project or the path of a file.' : `"${wish.do}" needs the file of the mod.`)
    if (wish.path && (wish.do !== 'add' || wish.project || wish.version || wish.world)) throw new Refusal('BAD_REQUEST', '"path" is only for "add", without project, version and world.')
    return `${wish.do === 'note' ? 'note:' : ''}${fileOf(subject)}`
  })
  if (new Set(subjects).size !== subjects.length) throw new Refusal('BAD_REQUEST', 'The same mod is in the list twice.')
  return wishes
}

export const kindOf = ({ project_type: type, loaders }: Project, asked?: unknown): string => (type === 'mod' && loaders?.includes(DATAPACK) && (asked === DATAPACK || loaders.every((loader) => loader === DATAPACK)) ? DATAPACK : type)

export const readProject = async (app: App, id: string): Promise<Project | undefined> => (await app.api().publicApi.getMany<Project>('/v2/projects', [id]))[0]

export const mainFile = (version: Version | undefined): VersionFile | undefined => version?.files?.find((file) => file.primary) ?? version?.files?.[0]

export const lostWhy = (version: Version | undefined, hash: string | null | undefined): string | null =>
  mainFile(version) && (!hash || mainFile(version)?.hashes?.sha1 === hash) ? null : 'Modrinth does not have the old file any more'

export const otherName = (version: Version | undefined, path: string): string | null => {
  const name = mainFile(version)?.filename
  return !name || fileOf(path).endsWith(`/${name}`) ? null : name
}

const placeIn = (file: string, version: Version | undefined) => `${file.split('/')[0]}/${mainFile(version)?.filename}`

type Names = (folder: string) => Promise<Set<string>>

export function readNames(app: App, id: string): Names {
  const folders = new Map<string, Promise<Set<string>>>()
  const read = async (folder: string) => {
    const found = (await list(app, id, '')).find(({ name, type }) => type === 'directory' && name.toLowerCase() === folder)
    return new Set(found ? (await list(app, id, found.name)).map(({ name }) => fileOf(name).toLowerCase()) : [])
  }
  return (folder) => {
    const names = folders.get(folder) ?? read(folder)
    folders.set(folder, names)
    return names
  }
}

export async function takenWhy(names: Names, place: string, from: string | null = null, leaving = new Set<string>()): Promise<string | null> {
  const [to, before] = [place.toLowerCase(), from && fileOf(from).toLowerCase()]
  if (to === before) return null
  const [folder = '', name = ''] = to.split('/')
  const there = await names(folder)
  if (there.has(name) && !leaving.has(to)) return `Another file has the name ${place} already, and it would be overwritten.`
  if (before && to.startsWith(SHADERS) && there.has(`${name}.txt`) && there.has(`${before.slice(SHADERS.length)}.txt`)) return `The settings of this shader would overwrite ${place}.txt, which is there already.`
  return null
}

const placeOf = (type: string, version: Version) => `${FOLDERS[type] ?? 'mods'}/${mainFile(version)?.filename}`

const typeIn = (place: string) => Object.entries(FILE_FOLDERS).find(([, folder]) => place.startsWith(`${folder}/`))?.[0] ?? 'mod'

export const appTypeIn = (place: string): string => (typeIn(place) === 'shader' ? 'shaderpack' : typeIn(place))

const readKinds = async (app: App, ids: string[]) => new Map((ids.length ? await app.api().publicApi.getMany<Project>('/v2/projects', ids) : []).map((project) => [project.id, project]))

const cannotCome = (type: string): string | null =>
  type === DATAPACK ? 'It is a data pack and goes into one world, so add it by itself first.' : type === 'modpack' ? 'A modpack cannot be added to an instance.' : null

const listNewest = async (app: App, project: string): Promise<string> => {
  const all = [...(await app.api().publicApi.get<Version[]>(`/v2/project/${project}/version?include_changelog=false`))].sort((a, b) => b.date_published.localeCompare(a.date_published)).slice(0, NEWEST_SHOWN)
  return all.length ? `Its newest are ${all.map((one) => `${one.version_number} (version ${one.id}) ${madeFor(one)}`).join('; ')}. With "version" one of them is taken anyway.` : ''
}

const madeFor = ({ game_versions: games, loaders }: Version) => `for Minecraft ${games.slice(-NEWEST_SHOWN).join(', ')} and ${loaders.join(', ')}`

export async function comesWith(app: App, instance: AppInstance, items: Listed[], version: string, names: Names): Promise<{ projects: string[]; why: string | null }> {
  const api = app.api()
  const absent = new Set<string>()
  let why: string | null = null
  for (let front = [version]; front.length; ) {
    const { needs, versions } = await loadNeeds(api, front.map((id) => ({ version: { id } }) as Item))
    if (!versions.has(front[0] ?? '')) throw new Refusal('APP_ERROR', 'Modrinth does not know this version.')
    const next = [...needs.values()].flat().filter(({ project, type }) => type === 'required' && !absent.has(project) && !items.some((item) => item.project?.id === project))
    for (const { project } of next) absent.add(project)
    const projects = await readKinds(app, next.map(({ project }) => project))
    const typeFor = (id: string) => kindOf(projects.get(id) ?? { ...NO_PROJECT, id })
    const newest = await fittingVersions(api, next.filter((need) => !need.version).map(({ project }) => ({ project, type: typeFor(project) })), { gameVersion: instance.game_version, loader: instance.loader })
    const pinned = await loadVersions(api, next.flatMap((need) => need.version ?? []))
    const coming = [...newest.values(), ...pinned.values()]
    for (const one of coming) {
      const type = typeFor(one.project_id)
      const found = cannotCome(type) ?? (await takenWhy(names, placeOf(type, one)))
      if (found) why ??= `It needs ${projects.get(one.project_id)?.title ?? one.project_id}. ${found}`
    }
    front = coming.map(({ id }) => id)
  }
  return { projects: [...absent], why }
}

export async function makePlan(app: App, instance: AppInstance, items: Listed[], wishes: Wish[]): Promise<Plan> {
  const api = app.api()
  const target = { gameVersion: instance.game_version, loader: instance.loader }
  const here = (type: string) => `Minecraft ${instance.game_version}${type === 'mod' ? ` and ${instance.loader}` : ''}`
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const will = new Map<Listed, boolean>()
  const coming = new Map<string, Version>()
  const newer = new Map<Listed, string>()
  const names = readNames(app, instance.id)
  const places = new Set<string>()
  const leaving = new Set<string>()
  const returning = new Map<string, string | null>()
  const pending = entriesOf(app, instance.id).filter(({ was, now }) => was?.versionId && !(now && isSameContent(was, now)))
  const placeFor = async (folder: string, version: Version, from: string | null = null): Promise<{ place: string } | string> => {
    const name = mainFile(version)?.filename
    if (!name) return `Modrinth does not say which file version ${version.version_number} has.`
    const place = `${folder}/${name}`
    const why = places.has(place.toLowerCase()) ? `Another file of this list has the name ${place} too.` : await takenWhy(names, place, from, leaving)
    if (why) return why
    places.add(place.toLowerCase())
    return { place }
  }
  const wayBack = async (item: Listed): Promise<{ because?: string } | null> => {
    const versions = await loadVersions(api, [item.version?.id ?? '', ...pending.flatMap(({ was }) => was?.versionId ?? [])]).catch(() => null)
    if (!versions) return null
    const version = versions.get(item.version?.id ?? '')
    if (!item.hash || lostWhy(version, item.hash)) return null
    for (const { was, now } of pending) returning.set(placeIn(was?.file ?? '', versions.get(was?.versionId ?? '')), now?.file ?? null)
    const own = fileOf(item.file_path)
    const place = placeIn(own, version)
    const name = otherName(version, item.file_path)
    if ((name && (await takenWhy(names, place))) || (returning.get(place) ?? own) !== own || returning.get(place) === null) return null
    returning.set(place, own)
    if (!name) return {}
    return { because: `If it is put back, its file has the name ${name}.` }
  }
  const withCopy = ({ copy }: Wish, because: string): Pick<Step, 'because' | 'needsCopy' | 'copy'> | string => (copy === '' ? NOT_COPIED : { because, needsCopy: true, ...(copy && { copy }) })
  const byFile = new Map(items.map((item) => [fileOf(item.file_path), item]))
  const active = (item: Listed) => will.get(item) ?? item.enabled
  const fits = (version: Version, type: string) => version.game_versions.includes(target.gameVersion) && version.loaders.some((loader) => loadersOf(type, target.loader).includes(loader))
  const versionFor = async (id: string, project: string): Promise<Version | string> => {
    const version = (await loadVersions(api, [id])).get(id)
    return version?.project_id === project ? version : `It has no version with the id "${id}".`
  }
  const unfitting = (version: Version, type: string) => `Version ${version.version_number} is made ${madeFor(version)}, not for ${here(type)}. ${MAY_FAIL}`
  const forced = new Set<Step>()
  const warn = (step: Step, ...texts: Array<string | null | undefined>) => {
    const all = texts.filter((text) => !!text) as string[]
    if (all.length) step.warnings = [...new Set([...(step.warnings ?? []), ...all])]
  }
  let sharing: Promise<string | null> | undefined
  const warnOfAll = () => (sharing ??= warnOfSharing(app, instance))
  const worldSizes = new Map<string, Promise<number>>()
  const warnOfBackup = async (world: string) => {
    const size = worldSizes.get(world) ?? worldSize(app, instance.id, world)
    worldSizes.set(world, size)
    return `The world "${world}" is backed up first (${await size} MB).`
  }

  const fittingPin = async (id: string, project: string, type: string): Promise<Version | string> => {
    const version = await versionFor(id, project)
    return typeof version === 'string' || fits(version, type) ? version : `Version ${version.version_number}, which it asks for, is not for ${here(type)}.`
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
    return found ? `It does not work with ${quoted(found.name)}, as one of the two declares on Modrinth. ${MAY_FAIL} Turning ${quoted(found.name)} off avoids it.` : null
  }

  const findNewer = async (item: Listed): Promise<string | null> => {
    const { project, version } = item
    if (!project || !version) return null
    const newest = (await fittingVersions(api, [{ project: project.id, type: typeOf(item) }], target)).get(project.id)
    if (!newest || newest.id === version.id) return null
    const own = (await loadVersions(api, [version.id])).get(version.id)
    return !own || newest.date_published > own.date_published ? newest.id : null
  }

  const change = async (wish: Wish): Promise<string | null> => {
    const item = byFile.get(fileOf(wish.file ?? ''))
    if (!item) return 'This file is not in the instance.'
    const why = lockedWhy(instance, item, wish.do)
    if (why) return why
    const now = versionOf(item)
    const others = await sharedWith(app, instance, item)
    const isShared = syncedOf(item) !== null
    const hasOwnVersion = wish.do === 'update' || wish.do === 'freeze' || wish.do === 'unfreeze'
    const warnings = [
      ...(isShared && wish.do !== 'note' && others.length ? [wish.onlyHere ? (hasOwnVersion && wish.do !== 'update' ? null : `The app shares it with ${others.map(quoted).join(', ')}. It is taken out of that here, and they keep theirs.`) : hasOwnVersion ? `The app shares it with ${others.map(quoted).join(', ')}, but each instance has its own version, so only this one changes.` : `The app shares it, so it changes in ${others.map(quoted).join(', ')} too. "only_here" changes only this instance.`] : []),
      ...(item.locked && ['update', 'remove', 'unfreeze'].includes(wish.do) ? [`${isFrozenByUs(app, instance.id, item) ? 'An AI' : 'The user'} froze this version.${wish.do === 'update' ? ' The new one is frozen again after the update.' : ''}`] : []),
    ].filter((text) => text !== null)
    const step: Step = { do: wish.do, name: nameOf(item), file: item.file_path, from: now, to: now, item, ...(warnings.length && { warnings }), ...(wish.onlyHere && isShared && { onlyHere: true }) }
    if (wish.do === 'on' || wish.do === 'off') {
      const on = wish.do === 'on'
      if (item.enabled === on) return `It is turned ${wish.do} already.`
      will.set(item, on)
      if (on) forced.add(step)
      steps.push(step)
    } else if (wish.do === 'remove') {
      const back = (item.project && item.version ? await wayBack(item) : null) ?? withCopy(wish, COPIED)
      if (typeof back === 'string') return back
      will.set(item, false)
      leaving.add(fileOf(item.file_path).toLowerCase())
      steps.push({ ...step, to: null, ...back })
    } else if (wish.do === 'note') {
      steps.push({ ...step, text: wish.text ?? '' })
    } else if (wish.do === 'freeze') {
      if (item.locked) return 'It is frozen already.'
      steps.push(step)
    } else if (wish.do === 'unfreeze') {
      if (!item.locked) return 'It is not frozen.'
      steps.push(step)
    } else {
      const id = wish.version ?? (item.has_update ? item.update_version_id : null) ?? (await findNewer(item))
      if (!id) return `There is no newer release for ${here(typeOf(item))}. ${await listNewest(app, item.project?.id ?? '')}`
      if (id === item.version?.id) return 'It has this version already.'
      const version = await versionFor(id, item.project?.id ?? '')
      if (typeof version === 'string') return version
      const isFitting = fits(version, typeOf(item))
      if (!isFitting && !wish.version) return `There is no newer release for ${here(typeOf(item))}. ${await listNewest(app, item.project?.id ?? '')}`
      if (!isFitting && isShared && !wish.onlyHere) return 'The app shares this pack and would bring a version that fits back again. With "only_here" it takes this one.'
      const clash = active(item) ? await clashOf(item.project?.id ?? '', version.id, item) : null
      const back = (await wayBack(item)) ?? withCopy(wish, COPIED_OLD)
      if (typeof back === 'string') return back
      const found = await placeFor(item.file_path.split('/')[0] ?? '', version, item.file_path)
      if (typeof found === 'string') return found
      newer.set(item, version.id)
      const next: Step = { ...step, to: version.version_number, version, ...found, ...back }
      warn(next, isFitting ? null : unfitting(version, typeOf(item)), clash)
      if (wish.version) forced.add(next)
      steps.push(next)
    }
    return null
  }

  const addToWorld = async ({ world }: Wish, name: string, version: Version): Promise<string | null> => {
    const { worlds } = await readWorlds(app, instance.id)
    const folders = worlds.map(({ folder }) => folder)
    if (!world || !folders.includes(world)) return `A data pack goes into one world. Name its folder as "world": ${folders.join(', ') || 'there is none yet'}.`
    const pack = (version.files as PackFile[] | undefined)?.find(({ filename }) => /\.zip$/i.test(filename))
    const file = pack && packPath(world, pack)
    if (!file) return 'Its file cannot be put into a world by an AI.'
    if ((await describePacks(app, instance.id)).some((one) => one.file === file)) return `It is there already, as ${file}.`
    const warnings = [...(fits(version, DATAPACK) ? [] : [unfitting(version, DATAPACK)]), await warnOfBackup(world)]
    steps.push({ do: 'add', name, file, from: null, to: version.version_number, warnings, packs: [{ world, file, next: { on: true, mark: '' }, pack }], ...(version.dependencies?.some((need) => need.dependency_type === 'required') && { because: 'It needs other projects, which are not added with it. Look at its versions.' }) })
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
    const version = wish.version ? await versionFor(wish.version, id) : ((await fittingVersions(api, [{ project: id, type }], target)).get(id) ?? `It has no version for ${here(type)}. ${await listNewest(app, id)}`)
    if (typeof version === 'string') return version
    if (type === DATAPACK) return addToWorld(wish, name, version)
    const clash = await clashOf(id, version.id)
    const found = await placeFor(FOLDERS[type] ?? 'mods', version)
    if (typeof found === 'string') return found
    coming.set(id, version)
    const step: Step = { do: 'add', name, file: null, from: null, to: version.version_number, project: id, version, ...found, ...(wish.onlyHere && { onlyHere: true }) }
    warn(step, fits(version, type) ? null : unfitting(version, type), clash, type === RESOURCE_PACK && !wish.onlyHere ? await warnOfAll() : null)
    if (wish.version) forced.add(step)
    steps.push(step)
    return null
  }

  const addFile = async ({ path = '', type: asked, onlyHere }: Wish): Promise<string | null> => {
    const name = nameOfFile(path)
    const isJar = JAR.test(name)
    const type = asked ? (PACK_TYPES[asked] ?? asked) : isJar ? 'mod' : null
    if (type && !(type in FILE_FOLDERS)) return `"type" is one of ${listTypes}.`
    if (type === 'mod' && !isJar) return `A mod is a .jar file. If this is a pack, say with "type" which kind: ${listTypes}.`
    const types = type ? [type] : Object.keys(FILE_FOLDERS).filter((one) => one !== 'mod')
    const found = types.map((one) => `${FILE_FOLDERS[one]}/${name}`)
    for (const place of found) {
      const why = places.has(place.toLowerCase()) ? `Another file of this list has the name ${place} too.` : await takenWhy(names, place, null, leaving)
      if (why) return why
    }
    for (const place of found) places.add(place.toLowerCase())
    const step: Step = { do: 'add', name, file: type ? (found[0] ?? null) : null, from: null, to: null, path, places: found, ...(type === DATAPACK && { because: NO_WORLD }), ...(onlyHere && { onlyHere }) }
    if (types.includes(RESOURCE_PACK) && !onlyHere) warn(step, await warnOfAll())
    steps.push(step)
    return null
  }

  const changePack = async (wish: Wish): Promise<string | null> => {
    const plan = await planPack(app, instance, { do: wish.do, file: wish.file ?? '', ...(wish.version && { version: wish.version }) }, (project) => listNewest(app, project))
    if (typeof plan === 'string') return plan
    const { parts, warnings, ...rest } = plan
    steps.push({ do: wish.do, ...rest, packs: parts, warnings: [...warnings, await warnOfBackup(parts[0]?.world ?? '')] })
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
    blocked.push(...[...locked].map(([why, some]) => ({ name: some.length > 3 ? `${some.length} files` : some.map(nameOf).join(', '), why })))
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
    const why = await (wish.do === 'add' ? (wish.path ? addFile(wish) : add(wish)) : isInWorld(wish.file ?? '') ? changePack(wish) : change(wish))
    if (why) blocked.push({ name: name ? nameOf(name) : (wish.file ?? wish.project ?? nameOfFile(wish.path ?? '')), why })
  }

  const failed = new Map<Step, string>()
  const lose = (step: Step, why: string) => {
    if (forced.has(step)) warn(step, `${why} So that is missing. ${MAY_FAIL}`)
    else failed.set(step, wished.has(step) && step.version ? `${why} With "version": "${step.version.id}" it is done anyway, without that.` : why)
  }
  const needing = (step: Step, need: Step | undefined) => {
    if (need && need !== step && !step.needs?.includes(need)) step.needs = [...(step.needs ?? []), need]
  }
  const askedFor = async (step: Step, name: string, pin: string, there: string | null | undefined) => {
    const wanted = (await loadVersions(api, [pin])).get(pin)?.version_number ?? pin
    step.because = [step.because, `It asks for version ${wanted} of ${name}, not ${there ?? 'the one that is there'}.`].filter(Boolean).join(' ')
  }

  let front = steps.flatMap((step) => {
    const version = step.version?.id ?? step.item?.version?.id
    const update = step.do === 'update'
    return version && (step.do === 'add' || step.do === 'on' || update) ? [{ version, step, update, runs: !update || (!!step.item && active(step.item)) }] : []
  })
  const wished = new Set(steps)
  const missed = new Map<string, string>()
  while (front.length) {
    const known = await needsOf(front.map(({ version }) => version))
    if (!known) break
    const next: typeof front = []
    const absent = new Map<string, { parents: Step[]; pin: string | null }>()
    for (const { version, step, update, runs } of front) {
      const needs = known.get(version) ?? []
      for (const project of new Set(needs.flatMap((need) => (need.type === 'required' ? [need.project] : [])))) {
        const lost = missed.get(project)
        if (lost) {
          lose(step, lost)
          continue
        }
        const planned = [...coming].find(([id]) => standsFor(id, project))
        if (planned) {
          const pin = planned[0] === project && otherPin(needs, project, planned[1].id)
          const need = steps.find((one) => one.do === 'add' && one.project === planned[0])
          needing(step, need)
          if (pin) await askedFor(step, quoted(need?.name ?? project), pin, planned[1].version_number)
          continue
        }
        const pin = otherPin(needs, project, undefined)
        const before = absent.get(project)
        if (before) {
          before.pin ??= pin
          before.parents.push(step)
          if (pin && before.pin !== pin) await askedFor(step, `the project "${project}"`, pin, `the one ${quoted(before.parents[0]?.name ?? '')} asks for`)
          continue
        }
        const found = items.filter((item) => has(item, project))
        const appAdds = update && instance.loader !== 'quilt' && !found.some((item) => item.project?.id === project)
        if (!found.length || appAdds) {
          absent.set(project, { parents: [step], pin })
          continue
        }
        const there = found.find((item) => item.project?.id === project)
        const other = there && otherPin(needs, project, newer.get(there) ?? there.version?.id)
        if (other) await askedFor(step, quoted(nameOf(there)), other, newer.has(there) ? steps.find((one) => one.item === there)?.to : versionOf(there))
        if (runs) needing(step, steps.find((one) => one.do === 'on' && !!one.item && found.includes(one.item)))
        if (!runs || found.some((item) => active(item) || will.has(item))) continue
        const off = found.find((item) => !lockedWhy(instance, item, 'on'))
        if (off) {
          will.set(off, true)
          const on: Step = { do: 'on', name: nameOf(off), file: off.file_path, from: versionOf(off), to: versionOf(off), because: `${quoted(step.name)} needs it.`, item: off }
          steps.push(on)
          needing(step, on)
          if (off.version) next.push({ version: off.version.id, step: on, update: false, runs: true })
        } else lose(step, `It needs ${listNames(found)}, which is turned off. ${lockedWhy(instance, found[0] as Listed, 'on')}`)
      }
    }
    if (absent.size) {
      const ownOf = (project: string) => (absent.get(project)?.pin ? undefined : quiltOwn(instance.loader, project))
      const ids = [...absent.keys()].flatMap((project) => [project, ownOf(project) ?? []].flat())
      const projects = await readKinds(app, ids)
      const kind = (project: string) => kindOf(projects.get(project) ?? { ...NO_PROJECT, id: project })
      const versions = await fittingVersions(api, ids.map((project) => ({ project, type: kind(project) })), target)
      await needsOf([...versions.values()].map(({ id }) => id))
      for (const [asked, { parents, pin }] of absent) {
        const own = ownOf(asked)
        const project = own && versions.has(own) ? own : asked
        const name = projects.get(project)?.title ?? project
        if (coming.has(project)) {
          for (const parent of parents) needing(parent, steps.find((one) => one.do === 'add' && one.project === project))
          continue
        }
        const version = pin ? await fittingPin(pin, project, kind(project)) : (versions.get(project) ?? `It has no version for ${here(kind(project))}.`)
        const why = typeof version === 'string' ? version : cannotCome(kind(project))
        const found = why || typeof version === 'string' ? why : await placeFor(FOLDERS[kind(project)] ?? 'mods', version)
        if (typeof version === 'string' || typeof found !== 'object' || !found) {
          const lost = `It needs ${quoted(name)}. ${found}`
          missed.set(asked, lost)
          for (const parent of parents) lose(parent, lost)
          continue
        }
        coming.set(project, version)
        const step: Step = { do: 'add', name, file: null, from: null, to: version.version_number, because: `${quoted(parents[0]?.name ?? '')} needs it.`, project, version, ...found }
        warn(step, await clashOf(project, version.id), kind(project) === RESOURCE_PACK ? await warnOfAll() : null)
        steps.push(step)
        for (const parent of parents) needing(parent, step)
        next.push({ version: version.id, step, update: false, runs: true })
      }
    }
    front = next
  }

  for (let grows = true; grows; ) {
    grows = false
    for (const step of steps) {
      const need = failed.has(step) ? undefined : step.needs?.find((one) => failed.has(one))
      if (!need) continue
      failed.set(step, `It needs ${need.name}, which is not possible. ${failed.get(need)}`)
      grows = true
    }
  }
  blocked.push(...[...failed].filter(([step]) => wished.has(step)).map(([{ name }, why]) => ({ name, why })))
  const kept = new Set(steps.filter((step) => wished.has(step) && !failed.has(step)))
  for (const step of kept) for (const need of step.needs ?? []) kept.add(need)
  for (const { item } of steps.filter((step) => !kept.has(step))) if (item) will.delete(item)
  steps.splice(0, steps.length, ...steps.filter((step) => kept.has(step)))

  const going = steps.filter((step) => step.do === 'off' || step.do === 'remove')
  if (going.length) {
    const left = items.filter(active)
    const known = await needsOf(left.flatMap((item) => item.version?.id ?? []))
    for (const step of going) {
      const users = left.filter((item) => known?.get(item.version?.id ?? '')?.some(({ project, type }) => type === 'required' && !!step.item && has(step.item, project) && !left.some((other) => has(other, project))))
      if (users.length) step.because = [`Still turned on and will not start without it: ${listNames(users)}.`, step.because].filter(Boolean).join(' ')
    }
  }
  const hasShaderMod = items.some((item) => active(item) && SHADER_MOD.test(nameOf(item))) || steps.some((step) => step.do === 'add' && SHADER_MOD.test(step.name))
  if (!hasShaderMod) for (const step of steps) if (step.do === 'add' && step.place?.startsWith(SHADERS)) step.because = [NO_SHADER_MOD, step.because].filter(Boolean).join(' ')
  if (needsUnknown) for (const step of steps) step.because ??= 'Modrinth does not answer, so it is not known what needs what.'
  return { steps, blocked }
}
