import { loadersOf } from '../modules/shared/add.ts'
import { loaderName, loadVersions } from '../modules/shared/content.ts'
import { clashes, LOADER_APIS, loadNeeds, otherPin } from '../modules/shared/needs.ts'
import { quoted, type Hand } from './api.ts'
import type { App } from './app.ts'
import { nameOf, readInstance, readItems, versionOf, type Listed } from './instances.ts'
import type { Project } from './plan.ts'

interface Missing {
  name: string
  project: string
  neededBy: string[]
  off?: string
}

function isLibrary({ project }: Listed): boolean {
  const { categories = [], additional_categories: more = [] } = (project ?? {}) as { categories?: string[]; additional_categories?: string[] }
  const all = [...categories, ...more]
  return all.length > 0 && all.every((category) => category === 'library')
}

const isForOthers = ({ project_type: type, loaders: made = [] }: Project, loaders: string[]) => type === 'mod' && made.length > 0 && !made.some((loader) => loader === 'datapack' || loaders.includes(loader))

export const checkHands = (app: App): Record<string, Hand> => ({
  async check(args) {
    const instance = await readInstance(app, args)
    const items = await readItems(app, instance)
    const on = items.filter((item) => item.enabled)
    const mods = on.filter((item) => item.project_type === 'mod')
    const known = mods.filter((item) => item.project && item.version)
    const { needs, versions, has } = await loadNeeds(app.api(), items)
    const isRead = (item: Listed) => !!item.project && versions.has(item.version?.id ?? '')
    const needsOf = (item: Listed) => needs.get(item.version?.id ?? '') ?? []

    const loaders = loadersOf('mod', instance.loader)
    const wrong = mods.flatMap((item) => {
      const version = versions.get(item.version?.id ?? '')
      if (!version) return []
      const misfits = [
        ...(version.game_versions.includes(instance.game_version) ? [] : [`Minecraft ${version.game_versions.slice(-3).join(', ')}, not ${instance.game_version}`]),
        ...(version.loaders.some((loader) => loaders.includes(loader)) ? [] : [`${version.loaders.map(loaderName).join(', ')}, not ${loaderName(instance.loader)}`]),
      ]
      return misfits.length ? [{ name: nameOf(item), file: item.file_path, why: `This version is made for ${misfits.join(' and for ')}.${item.fromPack ? ' The modpack comes with it like that, so leave it unless it causes a crash.' : ''}` }] : []
    })

    const inside = new Set(known.flatMap((item) => needsOf(item).flatMap(({ project, type }) => (type === 'embedded' ? [project] : []))))
    const absent = new Map<string, Missing>()
    for (const item of known) {
      for (const { project, type } of needsOf(item)) {
        if (type !== 'required' || inside.has(project) || on.some((one) => has(one, project))) continue
        const off = items.find((one) => has(one, project))
        const entry = absent.get(project) ?? { name: off ? nameOf(off) : project, project, neededBy: [], ...(off && { off: off.file_path }) }
        if (!entry.neededBy.includes(nameOf(item))) entry.neededBy.push(nameOf(item))
        absent.set(project, entry)
      }
    }
    const pins = known.flatMap((item) =>
      [...new Set(needsOf(item).map(({ project }) => project))].flatMap((project) => {
        const there = on.find((one) => one.project?.id === project)
        const pin = there && otherPin(needsOf(item), project, there.version?.id)
        return pin ? [{ item, there, pin }] : []
      }),
    )
    const pinned = await loadVersions(app.api(), pins.map(({ pin }) => pin))
    for (const { item, there, pin } of pins) wrong.push({ name: nameOf(there), file: there.file_path, why: `${quoted(nameOf(item))} asks for version ${pinned.get(pin)?.version_number ?? pin} of it on Modrinth, and this is ${versionOf(there) ?? 'another one'}. Leave it unless it causes a crash.` })

    const unnamed = [...absent.values()].filter(({ off }) => !off)
    const projects = new Map((unnamed.length ? await app.api().publicApi.getMany<Project>('/v2/projects', unnamed.map(({ project }) => project)) : []).map((project) => [project.id, project]))
    for (const entry of unnamed) {
      const project = projects.get(entry.project)
      entry.name = project?.title ?? entry.name
      if (project && isForOthers(project, loaders)) absent.delete(entry.project)
    }

    const conflicts = new Map<string, { a: string; b: string; why: string }>()
    for (const [i, item] of known.entries()) {
      const twin = known.slice(i + 1).find((one) => one.project?.id === item.project?.id)
      if (twin) conflicts.set(`twice ${item.project?.id}`, { a: item.file_path, b: twin.file_path, why: `${quoted(nameOf(item))} is there twice.` })
      for (const need of needsOf(item)) {
        const other = need.type === 'incompatible' && known.find((one) => one !== item && one.project?.id === need.project && clashes(needsOf(item), need.project, one.version?.id))
        const key = [item.project?.id, need.project].sort().join(' ')
        if (other && !conflicts.has(key)) conflicts.set(key, { a: nameOf(item), b: nameOf(other), why: `${quoted(nameOf(item))} says that it does not work with ${quoted(nameOf(other))}.` })
      }
    }

    const isUsed = (library: Listed) => items.some((item) => item !== library && needsOf(item).some(({ project, type }) => type !== 'incompatible' && has(library, project)))
    const isTellable = items.every((item) => item.project_type !== 'mod' || isRead(item))
    const isLeft = (item: Listed) => isLibrary(item) && !item.fromPack && !LOADER_APIS.includes(item.project?.id ?? '') && !isUsed(item)
    return {
      missing: [...absent.values()],
      conflicts: [...conflicts.values()],
      wrong,
      leftover: isTellable ? known.filter(isLeft).map((item) => ({ name: nameOf(item), file: item.file_path })) : null,
      unknown: mods.filter((item) => !isRead(item)).length,
    }
  },
})
