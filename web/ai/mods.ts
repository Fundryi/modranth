import { addAlone, loadersOf } from '../modules/shared/add.ts'
import type { Version } from '../modules/shared/content.ts'
import { withoutSearch } from '../modules/shared/crash-search.ts'
import { Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, ensureNoSearch, storedSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { ensureClosed, ensureFree, holdMods, lockedWhy, toggle, type Do } from './guards.ts'
import { asMod, entriesOf, expect, isSame, locate, settle, stateOf, write, type Mod } from './kept.ts'
import { makePlan, readProject, readWishes, type Blocked, type Plan, type Project, type Step } from './plan.ts'
import { fileOf, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'

interface Change {
  do: Do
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

const ORDER: Do[] = ['remove', 'add', 'update', 'off', 'on']
const USERS = 'The user has changed it since, so it is left as it is.'
const MOST = 10
const PASSES = 3

const show = ({ do: act, name, file, from, to, because }: Step): Change => ({ do: act, name, file, from, to, ...(because && { because }) })

async function carryOut(app: App, instance: AppInstance, { steps, blocked, needed }: Plan, exact = false): Promise<Done> {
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
      const there = wanted && now.findIndex((mod) => isSame(mod, wanted))
      if (there === null || there >= 0) made.push({ ...show(step), file: there === null ? step.file : (after[there]?.file_path ?? step.file), to: there === null ? null : (now[there]?.version ?? null) })
      if (step.item && there !== null && now[there]) moved.set(step.item, now[there])
      for (const mod of along) made.push({ do: 'add', name: mod.name, file: after[now.indexOf(mod)]?.file_path ?? null, from: null, to: mod.version, because: `The app added it with ${step.name}, which needs it.` })
    }
  }

  const carry = async (step: Step): Promise<string | null> => {
    const { item, version, project } = step
    await ensureClosed(app, instance)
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
    if (step.do === 'remove') await act(step, items, target, null, () => app.call('remove', { instanceId: id, projectPath: current.file_path }))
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

function planBack(app: App, instance: AppInstance, listed: Listed[]): Plan & { users: Blocked[] } {
  const items = withoutSearch(storedSearch(app, instance.id), listed)
  const mods = items.map(asMod)
  const entries = settle(entriesOf(app, instance.id), mods)
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const users: Blocked[] = []
  for (const [i, mod] of locate(entries, mods).entries()) {
    const entry = entries[i]
    if (!entry) continue
    const { was } = entry
    const name = (was ?? mod ?? entry.now)?.name ?? ''
    if (stateOf(entry, mod) === 'users') {
      users.push({ name, why: USERS })
      continue
    }
    const item = mod ? items[mods.indexOf(mod)] : undefined
    const step = (act: Do): Step => ({ do: act, name, file: item?.file_path ?? null, from: mod?.version ?? null, to: was?.version ?? null, ...(item && { item }), ...(was?.versionId && { version: { id: was.versionId } as Version }), ...(was?.project && { project: was.project }) })
    const acts: Step[] = []
    if (!was) acts.push(step('remove'))
    else if (!mod) acts.push(step('add'))
    else {
      if (!isSame({ ...mod, enabled: was.enabled }, was)) acts.push(step('update'))
      if (mod.enabled !== was.enabled) acts.push(step(was.enabled ? 'on' : 'off'))
    }
    for (const act of acts) {
      const why = item ? lockedWhy(instance, item, act.do) : act.version ? null : 'It was not from Modrinth, so only the user can bring it back.'
      if (why) blocked.push({ name, why })
      else steps.push(act)
    }
  }
  return { steps, blocked, users, needed: new Set() }
}

async function goBack(app: App, instance: AppInstance) {
  await endSearch(app, instance)
  let plan = planBack(app, instance, await readItems(app, instance))
  let { blocked } = plan
  const made: Change[] = []
  for (let pass = 0; pass < PASSES && plan.steps.length; pass++) {
    const done = await carryOut(app, instance, plan, true)
    made.push(...done.made)
    plan = planBack(app, instance, await readItems(app, instance))
    blocked = plan.steps.length ? done.failed : plan.blocked
    if (done.stopped) break
  }
  const mods = (await readItems(app, instance)).map(asMod)
  const left = settle(entriesOf(app, instance.id), mods)
  const found = locate(left, mods)
  write(app, instance, left.filter((entry, i) => stateOf(entry, found[i] ?? null) !== 'users'))
  return { failed: blocked, answer: { changes: made, blocked: [...blocked, ...plan.users], applied: made.length > 0 } }
}

export async function putBack(app: App, id: string): Promise<void> {
  await app.alone(id, async () => {
    const instance = await readInstance(app, { id }).catch((e) => {
      if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
      throw e
    })
    if (!instance) return write(app, { id, name: '' }, [])
    await holdMods(app, instance, async () => {
      await ensureFree(app, instance)
      const [failed] = (await goBack(app, instance)).failed
      if (failed) throw new Refusal('APP_ERROR', `${failed.name}: ${failed.why}`)
    })
  })
}

interface Hit {
  project_id: string
  slug: string
  title: string
  author: string
  description: string
  downloads: number
}

export const modHands = (app: App): Record<string, Hand> => ({
  async change(args) {
    const wishes = readWishes(args.changes)
    return app.alone(textOf(args, 'id'), async () => {
      const look = async () => {
        const instance = await readInstance(app, args)
        const items = await readItems(app, instance)
        if (args.apply === true) {
          await ensureFree(app, instance)
          ensureNoSearch(app, instance, items)
        }
        return { instance, plan: await makePlan(app, instance, items, wishes) }
      }
      const { instance, plan } = await look()
      if (args.apply !== true || !plan.steps.length) return { changes: plan.steps.map(show), blocked: plan.blocked, applied: false }
      await app.consent.allow(instance)
      return holdMods(app, instance, async () => {
        const now = await look()
        const { made, failed } = await carryOut(app, now.instance, now.plan)
        return { changes: made, blocked: failed, applied: made.length > 0 }
      })
    })
  },
  back: async (args) => app.alone(textOf(args, 'id'), async () => {
    const instance = await readInstance(app, args)
    const { steps, blocked, users } = planBack(app, instance, await readItems(app, instance))
    if (args.apply !== true || (!steps.length && !users.length)) return { changes: steps.map(show), blocked: [...blocked, ...users], applied: false }
    await ensureFree(app, instance)
    await app.consent.allow(instance)
    return holdMods(app, instance, async () => {
      const now = await readInstance(app, args)
      await ensureFree(app, now)
      return (await goBack(app, now)).answer
    })
  }),
  async search(args) {
    const instance = await readInstance(app, args)
    const query = textOf(args, 'query')
    const limit = typeof args.limit === 'number' ? Math.min(Math.max(Math.floor(args.limit), 1), MOST) : MOST
    const types = ['mod', 'resourcepack', 'shader', 'datapack'].map((type) => `project_type:${type}`)
    const fitting = [[`versions:${instance.game_version}`], [...loadersOf('mod', instance.loader).map((loader) => `categories:${loader}`), ...types.slice(1)]]
    const find = async (facets: string[][]) => (await app.api().publicApi.get<{ hits: Hit[] }>(`/v2/search?query=${encodeURIComponent(query)}&limit=${limit}&facets=${encodeURIComponent(JSON.stringify([types, ...facets]))}`)).hits
    const [items, good] = await Promise.all([readItems(app, instance), find(fitting)])
    const known = new Set(good.map((hit) => hit.project_id))
    const others = good.length < limit ? (await find([])).filter((hit) => !known.has(hit.project_id)) : []
    const installed = new Set(items.flatMap((item) => item.project?.id ?? []))
    return {
      projects: [...good, ...others].slice(0, limit).map((hit) => ({ project: hit.project_id, slug: hit.slug, name: hit.title, author: hit.author, about: hit.description, downloads: hit.downloads, fits: known.has(hit.project_id), installed: installed.has(hit.project_id) })),
    }
  },
  async versions(args) {
    const instance = await readInstance(app, args)
    const { publicApi } = app.api()
    const project = await readProject(app, textOf(args, 'project'))
    if (!project) throw new Refusal('NOT_FOUND', 'There is no such project on Modrinth.')
    const loaders = loadersOf(project.project_type, instance.loader)
    const lists = Object.entries({ game_versions: [instance.game_version], loaders }).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
    const found = (await publicApi.get<Version[]>(`/v2/project/${project.id}/version?${lists.join('&')}&include_changelog=false`))
      .filter((version) => version.game_versions.includes(instance.game_version) && version.loaders.some((loader) => loaders.includes(loader)))
      .sort((a, b) => b.date_published.localeCompare(a.date_published))
      .slice(0, MOST)
    const needed = [...new Set(found.flatMap((version) => (version.dependencies ?? []).flatMap((need) => need.project_id ?? [])))]
    const names = new Map((needed.length ? await publicApi.getMany<Project>('/v2/projects', needed) : []).map(({ id, title }) => [id, title]))
    return {
      versions: found.map((version) => ({
        version: version.id,
        number: version.version_number,
        at: version.date_published,
        channel: version.version_type,
        needs: (version.dependencies ?? []).map((need) => ({ project: need.project_id ?? null, name: names.get(need.project_id ?? '') ?? need.file_name ?? null, kind: need.dependency_type })),
      })),
    }
  },
})
