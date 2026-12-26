import { addProjects, loadersOf } from '../modules/shared/add.ts'
import type { Version } from '../modules/shared/content.ts'
import { Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, ensureNoSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { ensureClosed, ensureFree, lockedWhy, showInApp, toggle, type Do } from './guards.ts'
import { asMod, beforeChange, compare, forget, isSame, settle, type Mod, type Pair } from './kept.ts'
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

const ORDER: Do[] = ['remove', 'update', 'off', 'add', 'on']
const MOST = 10

const show = ({ do: act, name, file, from, to, because }: Step): Change => ({ do: act, name, file, from, to, ...(because && { because }) })

function describe([was, is]: Pair, items: Listed[]): Change[] {
  const file = is ? (items.find((item) => fileOf(item.file_path) === is.file)?.file_path ?? is.file) : (was?.file ?? null)
  const base = { name: (is ?? was)?.name ?? '', file, from: was?.version ?? null, to: is?.version ?? null }
  if (!was || !is) return [{ do: was ? 'remove' : 'add', ...base }]
  return [
    ...(was.versionId !== is.versionId || was.file !== is.file ? [{ do: 'update' as const, ...base }] : []),
    ...(was.enabled !== is.enabled ? [{ do: is.enabled ? ('on' as const) : ('off' as const), ...base }] : []),
  ]
}

async function carryOut(app: App, instance: AppInstance, { steps, blocked }: Plan, exact = false): Promise<Blocked[]> {
  const { id } = instance
  const failed: Blocked[] = [...blocked]
  const ordered = ORDER.flatMap((act) => steps.filter((step) => step.do === act))
  for (const [at, step] of ordered.entries()) {
    const { item, version, project, type } = step
    try {
      await ensureClosed(app, instance)
      if (step.do === 'remove') await app.call('remove', { instanceId: id, projectPath: step.file })
      else if (step.do === 'update') await app.call('switchVersion', { instanceId: id, projectPath: step.file, versionId: version?.id })
      else if (step.do === 'add' && exact) await app.call('addVersion', { instanceId: id, versionId: version?.id, reason: 'standalone' })
      else if (step.do === 'add' && project && type && version) {
        const there = new Set((await readItems(app, instance)).flatMap((one) => one.project?.id ?? []))
        await addProjects(app.api(), id, [{ project, type, version }], there, {
          stopped: () => false,
          changed(_, state, error) {
            if (state === 'failed') failed.push({ name: step.name, why: refusalOf(error).message })
          },
        })
      } else if (item) {
        const now = (await readItems(app, instance)).find((one) => isSame(asMod(one), asMod(item)))
        if (now) await toggle(app, instance, now, step.do === 'on')
      }
    } catch (e) {
      const { code, message } = refusalOf(e)
      const rest = code === 'RUNNING' || code === 'CHANGED' ? ordered.slice(at) : [step]
      failed.push(...rest.map(({ name }) => ({ name, why: message })))
      if (rest.length > 1) break
    }
  }
  return failed
}

async function finish(app: App, instance: AppInstance, before: Listed[], because: Step[], blocked: Blocked[]) {
  const items = await readItems(app, instance)
  settle(app, instance, items)
  showInApp(app, instance)
  const changes = compare(before.map(asMod), items.map(asMod)).flatMap((pair) => describe(pair, items)).map((change) => {
    const step = because.find((one) => one.because && one.do === change.do && one.name === change.name)
    return { ...change, ...(step?.because && { because: step.because }) }
  })
  return { changes, blocked, applied: changes.length > 0 }
}

async function planBack(app: App, instance: AppInstance, items: Listed[]): Promise<Plan> {
  const steps: Step[] = []
  const blocked: Blocked[] = []
  for (const [was, is] of settle(app, instance, items)) {
    const item = is && items.find((one) => fileOf(one.file_path) === is.file)
    const name = (was ?? is)?.name ?? ''
    const step = (act: Do, version?: Mod | null): Step => ({ do: act, name, file: item?.file_path ?? null, from: is?.version ?? null, to: was?.version ?? null, ...(item && { item }), ...(version?.versionId && { version: { id: version.versionId } as Version }) })
    const acts: Step[] = !was
      ? [step('remove')]
      : !is
        ? [step('add', was)]
        : [...(was.versionId !== is.versionId ? [step('update', was)] : []), ...(was.enabled !== is.enabled ? [step(was.enabled ? 'on' : 'off')] : [])]
    for (const act of acts) {
      const why = item ? lockedWhy(instance, item, act.do) : act.version ? null : 'It was not from Modrinth, so only the user can bring it back.'
      if (why) blocked.push({ name, why })
      else steps.push(act)
    }
  }
  return { steps, blocked }
}

const PASSES = 3

async function goBack(app: App, instance: AppInstance) {
  await endSearch(app, instance)
  const before = await readItems(app, instance)
  let plan = await planBack(app, instance, before)
  let blocked = plan.blocked
  for (let pass = 0; pass < PASSES && plan.steps.length; pass++) {
    blocked = await carryOut(app, instance, plan, true)
    plan = await planBack(app, instance, await readItems(app, instance))
  }
  return finish(app, instance, before, [], blocked)
}

export async function putBack(app: App, id: string): Promise<void> {
  await app.alone(id, async () => {
    const instance = await readInstance(app, { id }).catch((e) => {
      if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
      throw e
    })
    if (!instance) return forget(app, id)
    await ensureFree(app, instance)
    const [failed] = (await goBack(app, instance)).blocked
    if (failed) throw new Refusal('APP_ERROR', `${failed.name}: ${failed.why}`)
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
      const instance = await readInstance(app, args)
      const items = await readItems(app, instance)
      if (args.apply !== true) {
        const { steps, blocked } = await makePlan(app, instance, items, wishes)
        return { changes: steps.map(show), blocked, applied: false }
      }
      await ensureFree(app, instance)
      await ensureNoSearch(app, instance, items)
      const plan = await makePlan(app, instance, items, wishes)
      if (!plan.steps.length) return { changes: [], blocked: plan.blocked, applied: false }
      await app.consent.allow(instance)
      const before = await readItems(app, instance)
      await ensureFree(app, instance)
      await ensureNoSearch(app, instance, before)
      beforeChange(app, instance, before)
      return finish(app, instance, before, plan.steps, await carryOut(app, instance, plan))
    })
  },
  back: (args) => app.alone(textOf(args, 'id'), async () => {
    const instance = await readInstance(app, args)
    const { steps, blocked } = await planBack(app, instance, await readItems(app, instance))
    if (args.apply !== true || !steps.length) return { changes: steps.map(show), blocked, applied: false }
    await ensureFree(app, instance)
    await app.consent.allow(instance)
    await ensureFree(app, instance)
    return goBack(app, instance)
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
