import type { Island, ReadyApi } from '../../loader/src/api.ts'
import { icon, type Shape } from '../../loader/src/ui/dom.ts'
import { loadersFor, type ContentManager, type ContentPage, type Target, type Version } from './content.ts'
import { whyNotNow } from './gate.ts'
import type { AppWindow } from './window.ts'
import { words } from './words.ts'

const INSTALL = 'plugin:instance|instance_install_project_with_dependencies'

export interface Wanted {
  project: string
  type: string
}

export interface Job extends Wanted {
  version: Version
}

export class InstallFailed extends Error {}
export class NotNow extends Error {}

interface InstanceEvent {
  event: string
  instance_id: string
  project_ids?: string[]
  message?: string
}

interface AppEvents {
  on(type: 'instance', handler: (event: InstanceEvent) => void): () => void
}

export const TOOLBAR = '.min-h-\\[42px\\]'
const MAX_PROJECTS = 100
const SLOWEST_MS = 5 * 60 * 1000
const MOST_PAUSES = 5
const TOO_MANY = /too many (?:requests|API errors)/i
const IS_DOWN = /too many API errors/i
const PAUSE_S = 10
const LONGEST_PAUSE_MS = 2 * 60 * 1000
const PAUSE_MARGIN_MS = 1000
const LOOK_MS = 250
const PACK_LOADERS: Record<string, string[]> = { resourcepack: ['minecraft'], shader: ['iris', 'optifine', 'canvas', 'vanilla'] }

export const loadersOf = (type: string, loader: string): string[] => PACK_LOADERS[type] ?? loadersFor(loader, type)

export async function fittingVersions(api: ReadyApi, wanted: Wanted[], target: Target): Promise<Map<string, Version>> {
  const best = new Map<string, Version>()
  for (const type of new Set(wanted.map((entry) => entry.type))) {
    const ids = [...new Set(wanted.flatMap((entry) => (entry.type === type ? [entry.project] : [])))].sort()
    const loaders = loadersOf(type, target.loader)
    for (let i = 0; i < ids.length; i += MAX_PROJECTS) {
      const lists = { project_ids: ids.slice(i, i + MAX_PROJECTS), game_versions: [target.gameVersion], loaders }
      const query = Object.entries(lists).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
      const found = (await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)).filter((version) => version.game_versions.includes(target.gameVersion) && version.loaders.some((loader) => loaders.includes(loader)))
      for (const version of found.sort((a, b) => b.date_published.localeCompare(a.date_published))) {
        const known = best.get(version.project_id)
        if (!known || (known.version_type !== 'release' && version.version_type === 'release')) best.set(version.project_id, version)
      }
    }
  }
  return best
}

const running = new Map<string, { project: string; done: Promise<string[]> }>()

export const addingNow = (instance: string) => running.get(instance)

export function takePlace(instance: string, project: string): ((added?: string[]) => void) | null {
  if (running.has(instance)) return null
  let tell = (_: string[]) => {}
  const place = { project, done: new Promise<string[]>((resolve) => { tell = resolve }) }
  running.set(instance, place)
  return (added = []) => {
    if (running.get(instance) === place) running.delete(instance)
    tell(added)
  }
}

export async function install(api: ReadyApi, instance: string, { project, type, version }: Job): Promise<string[]> {
  const events = api.rootProvide<AppEvents>('modrinth:appEvents')
  if (typeof events?.on !== 'function') throw new Error('the events of the app are not reachable')
  let stop = () => {}
  let cancel = () => {}
  const finished = new Promise<string[]>((resolve, reject) => {
    const off = events.on('instance', (event) => {
      if (event.instance_id !== instance || event.project_ids?.[0] !== project) return
      if (event.event === 'content_install_finished') resolve(event.project_ids)
      if (event.event === 'content_install_failed') reject(new InstallFailed(event.message))
    })
    stop = api.onDispose(() => {
      off()
      reject(new InstallFailed())
    })
    cancel = api.after(SLOWEST_MS, () => reject(new InstallFailed()))
  })
  finished.catch(() => {})
  try {
    await api.appCommand(INSTALL, { instanceId: instance, request: { project_id: project, version_id: version.id, content_type: type } })
    return await finished
  } finally {
    stop()
    cancel()
  }
}

export async function changeMods<T>(api: ReadyApi, instance: string, change: () => Promise<T>, project = '', mayPlay = false): Promise<T> {
  const leave = takePlace(instance, project)
  if (!leave) throw new NotNow(words.changing)
  try {
    const reason = await whyNotNow(api, instance, mayPlay)
    if (reason) throw new NotNow(reason)
    return await change()
  } finally {
    leave()
  }
}

const errorOf = (e: unknown): Error => (e instanceof Error ? e : new Error((e as { message?: string } | null)?.message ?? String(e)))

function pauseFor({ message: text }: Error): number {
  if (!TOO_MANY.test(text)) return 0
  const [minutes, seconds] = [/(\d+) minute/, /(\d+) second/].map((unit) => Number(unit.exec(text)?.[1] ?? 0))
  return ((minutes ?? 0) * 60 + (seconds ?? 0) || PAUSE_S) * 1000
}

const rest = (api: ReadyApi, ms: number) =>
  new Promise<void>((resolve) => {
    const end = api.onDispose(resolve)
    api.after(ms, end)
  })

export async function addProjects(api: ReadyApi, instance: string, jobs: Job[], added: Set<string>, hooks: { stopped(): boolean; changed(project: string, state: 'adding' | 'added' | 'failed' | 'stopped', error?: unknown): void; waiting?(project: string): void }): Promise<string> {
  let reason = ''
  let begun = ''
  let pauses = 0
  let isOff = false
  const forget = api.onDispose(() => {
    isOff = true
  })
  const stopped = () => isOff || hooks.stopped()
  for (let job = jobs[0]; job; job = jobs[0]) {
    for (let other = running.get(instance); other; other = running.get(instance)) {
      const installed = await other.done
      if (stopped()) break
      for (const id of installed) added.add(id)
    }
    if (stopped()) break
    const { project } = job
    const leave = added.has(project) ? null : takePlace(instance, project)
    if (leave) {
      let installed: string[] = []
      try {
        reason = await whyNotNow(api, instance)
        if (reason || stopped()) break
        begun = project
        hooks.changed(project, 'adding')
        installed = await install(api, instance, job)
        for (const id of installed) added.add(id)
        pauses = 0
      } catch (e) {
        const error = errorOf(e)
        const pause = pauseFor(error)
        const isDown = IS_DOWN.test(error.message)
        if (!pause) hooks.changed(project, 'failed', error)
        else if (isDown || pause > LONGEST_PAUSE_MS || ++pauses > MOST_PAUSES) {
          reason = (isDown ? words.down : words.tooMany)({ count: Math.ceil(pause / 60000) })
          break
        } else {
          if (!stopped()) hooks.waiting?.(project)
          for (const until = Date.now() + pause + PAUSE_MARGIN_MS; Date.now() < until && !stopped(); ) await rest(api, LOOK_MS)
          continue
        }
      } finally {
        leave(installed)
      }
    }
    jobs.shift()
    begun = ''
    if (added.has(project)) hooks.changed(project, 'added')
  }
  jobs.length = 0
  if (begun) hooks.changed(begun, 'stopped')
  forget()
  return reason
}

export const kindsOf = (manager: ContentManager & { types?: { value: string[] } }): string[] => manager.types?.value ?? []

export function aboveMessages(app: AppWindow): AppWindow {
  app.element.dataset.modalDepth = '9'
  app.element.style.setProperty('--modranth-layer', '209')
  return app
}

export function likeButton(model: HTMLElement, shapes: Shape[], label: string, onClick: () => void): HTMLElement {
  const copy = model.cloneNode(false) as HTMLElement
  copy.append(icon(document, 20, shapes), label)
  copy.addEventListener('click', onClick)
  return copy
}

export function emptyButton(api: ReadyApi, page: ContentPage, module: string, spec: { label(): string; shapes: Shape[]; changes: boolean; shown(): boolean; onClick(): void }): Island {
  const find = () => {
    if (page.manager()?.target.value.kind !== 'instance' || !spec.shown()) return null
    const table = page.table()
    const buttons = table?.parentElement?.querySelector(TOOLBAR) ? null : table?.querySelectorAll<HTMLButtonElement>('.mt-6.flex-wrap>button')
    return buttons?.length === 2 ? { model: buttons[0], next: buttons[1] } : null
  }
  return api.island({
    id: `${module}-empty`,
    key: () => String(find()?.model?.disabled),
    place() {
      const next = find()?.next
      return next?.parentElement ? { parent: next.parentElement, before: next } : null
    },
    render(element) {
      const model = find()?.model
      if (!model) return
      const button = likeButton(model, spec.shapes, spec.label(), spec.onClick)
      if (!spec.changes) button.removeAttribute('disabled')
      element.append(button)
    },
  })
}
