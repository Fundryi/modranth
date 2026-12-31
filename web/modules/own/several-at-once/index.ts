import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { addProjects, fittingVersions, type Job } from '../../shared/add.ts'
import { loaderName, type Version } from '../../shared/content.ts'
import { isSearching } from '../../shared/crash-search.ts'
import { CHECK } from '../../shared/icons.ts'
import { words } from '../../shared/words.ts'
import { selectionBar, type Picked, type Shown } from './bar.ts'
import { strings } from './strings.ts'

interface Ref<T> {
  value: T
  dep?: { trigger?(): void }
}

interface Hit {
  project_id: string
  name: string
  icon_url?: string | null
}

type StateOf = (hit: Hit) => string | null

interface Browse {
  view: { hits: Ref<Hit[]> }
  projectType: Ref<string>
  install: { state: StateOf }
}

interface Instance {
  id: string
  name: string
  game_version: string
  loader: string
  install_stage: string
  content_locked?: boolean
  quarantined?: boolean
}

interface Spot extends KeyedPlace {
  hit: Hit
}

interface Run {
  instance: string
  all: Picked[]
  now: Picked | null
  stop: boolean
  playing: boolean
}

interface Notices {
  addNotification(notice: { title: string; text: string; type: string }): { id: string | number }
  removeNotification(id: string | number): unknown
}

interface AppEvents {
  on(type: 'process', handler: (event: { instance_id: string; event: string }) => void): () => void
}

const HERE = 'plugin:instance|instance_get_installed_project_ids'
const PROCESSES = 'plugin:process|process_get_by_instance_id'
const RESULTS = '.search.mt-2'
const KINDS = ['mod', 'resourcepack', 'datapack', 'shader']
const DONE_MS = 6000

const report = { attached: false, selected: 0, installed: 0, lastError: null as string | null }

const usable = (browse: Browse | undefined): browse is Browse =>
  typeof browse?.install?.state === 'function' && typeof browse.projectType?.value === 'string' && Array.isArray(browse.view?.hits?.value) && typeof browse.view.hits.dep?.trigger === 'function'

const content: StrategyHooks = {
  ready(api) {
    const baskets = new Map<string, Map<string, Picked>>()
    const results = new Map<string, string>()
    const notes = new Map<string, string>()
    const draws = new Set<() => void>()
    let browse: Browse | null = null
    let stateOf: StateOf = () => null
    let page: Element | null = null
    let restore = () => {}
    let run: Run | null = null
    let read: Hit[] | null = null
    let known = new Map<string, Hit>()
    let ended = false
    let browsing = false
    let left: { instance: string; id: string | number } | null = null

    const readTarget = (): string | null => {
      const { path, query } = api.route()
      browsing = path.startsWith('/browse/')
      return /^\/(browse|project|user)\//.test(path) && typeof query.i === 'string' && query.i && !query.sid && query.from !== 'worlds' ? query.i : null
    }
    let target = readTarget()

    const instanceOf = (id: string | null) => {
      const all = id ? api.contentQuery<Instance[]>(['instances', 'list']) : undefined
      return Array.isArray(all) ? all.find((instance) => instance.id === id) : undefined
    }
    const isFree = (instance: Instance | undefined): instance is Instance => instance?.install_stage === 'installed' && !instance.content_locked && !instance.quarantined
    const basketOf = (id: string) => {
      const basket = baskets.get(id) ?? new Map<string, Picked>()
      baskets.set(id, basket)
      return basket
    }
    const picked = () => (target ? [...(baskets.get(target)?.values() ?? [])] : [])
    const isStarting = (id: string) => api.rootProvide<{ isStarting(id: string): boolean }>('modrinth:instanceLaunchState')?.isStarting(id) === true
    const hindrance = (id: string, playing = false): string => (!isFree(instanceOf(id)) ? strings.locked : isSearching(id) ? words.searching : playing || isStarting(id) ? strings.running : '')

    const shown = (): Shown | null => {
      if (!target) return null
      if (run?.instance === target) {
        const text = !run.now ? strings.looking : run.stop ? strings.stopping({ project: run.now.name }) : strings.progress({ project: run.now.name, now: run.all.indexOf(run.now) + 1, all: run.all.length })
        return { kind: 'busy', picked: picked(), text, canStop: !run.stop }
      }
      const result = results.get(target)
      if (result) return { kind: 'result', text: result }
      const all = picked()
      return all.length ? { kind: 'selected', picked: all, note: notes.get(target) ?? '' } : null
    }
    const draw = () => {
      if (ended) return
      report.selected = picked().length
      for (const fn of draws) fn()
      drawBar()
    }
    const redrawCards = () => browse?.view.hits.dep?.trigger?.()

    const finish = (id: string, text: string, sure: boolean) => {
      results.set(id, text)
      if (sure) {
        api.after(DONE_MS, () => {
          if (results.get(id) !== text) return
          results.delete(id)
          draw()
        })
      }
    }
    const notices = () => api.rootProvide<Notices>('modrinth:notificationManager')
    const tellLeft = (instance: Instance, done: number, all: number, rest: Picked[]) => {
      const text = [strings.leftDone({ done, all }), ...(rest.length ? [strings.leftRest({ projects: listed(rest.map(({ name }) => name)) })] : []), ...(results.has(instance.id) ? [results.get(instance.id)] : [])].join(' ')
      const notice = notices()?.addNotification({ title: strings.leftTitle({ instance: instance.name }), text, type: 'warning' })
      if (notice) left = { instance: instance.id, id: notice.id }
    }

    const install = async () => {
      const instance = instanceOf(target)
      if (run || !instance) return
      const { id } = instance
      const basket = basketOf(id)
      const all = [...basket.values()]
      if (!all.length) return
      notes.delete(id)
      const why = hindrance(id)
      if (why) {
        notes.set(id, why)
        return draw()
      }
      const mine: Run = { instance: id, all, now: null, stop: false, playing: false }
      run = mine
      draw()
      redrawCards()
      const fits = new Map<string, Version>()
      const added = new Set<string>()
      const failed: string[] = []
      const stopped = () => ended || mine.stop || target !== id || !!hindrance(id, mine.playing)
      const drop = (project: string) => {
        basket.delete(project)
      }
      try {
        const processes = await api.appCommand<unknown[] | null>(PROCESSES, { instanceId: id })
        if (processes?.length) mine.playing = true
        for (const project of await api.appCommand<string[]>(HERE, { instanceId: id })) added.add(project)
        const wanted = all.filter((project) => !added.has(project.id))
        if (!stopped()) for (const [project, version] of await fittingVersions(api, wanted.map((one) => ({ project: one.id, type: one.type })), { gameVersion: instance.game_version, loader: instance.loader })) fits.set(project, version)
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('versions of the selected projects', e)
        run = null
        if (ended) return
        notes.set(id, strings.noAnswer)
        redrawCards()
        return draw()
      }
      const before = new Set(added)
      for (const project of before) drop(project)
      const jobs: Job[] = []
      let refused = ''
      if (!stopped()) {
        for (const { id: project, name, type } of all) {
          const version = fits.get(project)
          if (before.has(project)) continue
          if (version) jobs.push({ project, type, version })
          else {
            drop(project)
            failed.push(strings.noVersion({ project: name, version: `${type === 'mod' ? `${loaderName(instance.loader)} ` : ''}${instance.game_version}` }))
          }
        }
        mine.all = all.filter(({ id: project }) => jobs.some((job) => job.project === project))
        refused = await addProjects(api, id, jobs, added, {
          stopped,
          changed(project, state, e) {
            const one = all.find((entry) => entry.id === project)
            if (!one || ended) return
            if (state === 'adding') mine.now = one
            else {
              drop(project)
              if (state === 'failed') {
                failed.push(one.name)
                report.lastError = message(e)
              }
              api.refreshQuery(['instances', 'content', id])
              api.refreshQuery(['instances', 'summary', id, 'installed-project-ids', 'content'])
            }
            draw()
          },
        })
      }
      run = null
      if (ended) return
      const count = all.filter(({ id: project }) => added.has(project) && !before.has(project)).length
      const rest = [...basket.values()].filter((one) => all.includes(one))
      report.installed += count
      const stoppedBy = rest.length ? hindrance(id, mine.playing) || refused : ''
      if (stoppedBy) notes.set(id, stoppedBy)
      if (failed.length) finish(id, [count ? strings.done({ count }) : '', strings.notInstalled({ projects: listed(failed) }), stoppedBy].filter(Boolean).join(' '), false)
      else if (!rest.length) finish(id, count ? strings.done({ count }) : strings.alreadyThere, true)
      if (all.some(({ id: project }) => before.has(project))) api.refreshQuery(['instances', 'summary', id, 'installed-project-ids', 'content'])
      const total = all.filter(({ id: project }) => !before.has(project)).length
      if (target !== id && (rest.length || failed.length)) tellLeft(instance, count, total, rest)
      redrawCards()
      draw()
    }

    const drawBar = selectionBar(api, shown, {
      clear() {
        if (!target) return
        baskets.delete(target)
        notes.delete(target)
        draw()
      },
      install: () => void install(),
      stop() {
        if (run) run.stop = true
        draw()
      },
      close() {
        if (target) results.delete(target)
        draw()
      },
    })

    const toggle = (hit: Hit) => {
      if (!target || !browse || run?.instance === target) return
      const basket = basketOf(target)
      const { project_id: id, name, icon_url } = hit
      if (!basket.delete(id)) basket.set(id, { id, name, icon: icon_url ?? null, type: browse.projectType.value })
      notes.delete(target)
      results.delete(target)
      draw()
    }

    const places = (): Spot[] => {
      if (!browse || !page || !target || !KINDS.includes(browse.projectType.value) || !isFree(instanceOf(target))) return []
      const { value: hits } = browse.view.hits
      if (hits !== read) {
        read = hits
        known = new Map(hits.map((hit) => [hit.project_id, hit]))
      }
      const basket = baskets.get(target)
      let gone = false
      const spots = [...page.querySelectorAll('.project-card-container')].flatMap((card): Spot[] => {
        const id = card.parentElement?.querySelector(':scope>a[href*="/project/"]')?.getAttribute('href')?.match(/\/project\/([^/?#]+)/)?.[1]
        const hit = id ? known.get(id) : undefined
        const parent = card.querySelector('.project-card__icon')?.parentElement
        if (!hit || !parent) return []
        if (stateOf(hit) !== 'idle') {
          if (run?.instance !== target && basket?.delete(hit.project_id)) gone = true
          return []
        }
        return [{ parent, before: null, key: hit.project_id, marks: { 'data-modranth-several-at-once-place': parent }, hit }]
      })
      if (gone) queueMicrotask(draw)
      return spots
    }
    api.islands<Spot>({
      id: 'several-at-once',
      places,
      render(element, { hit }, onUnmount) {
        const label = strings.select({ project: hit.name })
        const box = el(document, 'button', { class: 'modranth-several-pick', attrs: { type: 'button', role: 'checkbox', 'aria-label': label } }, [icon(document, 14, CHECK, 24, 3.5)])
        const show = () => {
          const basket = target ? baskets.get(target) : undefined
          box.setAttribute('aria-checked', String(!!basket?.has(hit.project_id)))
          box.classList.toggle('shown', !!basket?.size && run?.instance !== target)
          box.disabled = run?.instance === target
        }
        box.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          toggle(hit)
        })
        element.style.display = 'contents'
        element.append(box)
        api.tooltip(box, label, onUnmount)
        draws.add(show)
        onUnmount(() => draws.delete(show))
        show()
      },
    })

    const attach = (next: Browse) => {
      const { install: capability } = next
      const { state } = capability
      const extended: StateOf = (hit) => {
        const now = state(hit)
        return now === 'idle' && run && run.instance === target && baskets.get(run.instance)?.has(hit.project_id) ? 'installing' : now
      }
      browse = next
      stateOf = state
      capability.state = extended
      report.attached = true
      restore = () => {
        restore = () => {}
        if (capability.state === extended) capability.state = state
        next.view.hits.dep?.trigger?.()
        browse = null
        read = null
        known = new Map()
        report.attached = false
      }
    }
    const look = () => {
      const wanted = target && browsing
      if (page?.isConnected || (!page && !wanted)) return
      const found = wanted ? document.querySelector(RESULTS) : null
      if (!found && !page) return
      restore()
      page = found
      if (!found) return
      const now = api.componentProvide<Browse>('modrinth:browseManagerContext')
      if (usable(now)) attach(now)
      else api.report('the projects in Discover cannot be selected')
    }

    const stopEvents = api.rootProvide<AppEvents>('modrinth:appEvents')?.on('process', ({ instance_id, event }) => {
      if (event === 'launched' && run?.instance === instance_id) run.playing = true
    })
    api.onRoute(() => {
      const next = readTarget()
      if (next === target) return
      target = next
      if (left && left.instance === target) {
        notices()?.removeNotification(left.id)
        left = null
      }
      look()
      draw()
    })
    api.onDomChange(look)
    api.onDispose(() => {
      ended = true
      stopEvents?.()
      restore()
    })
    look()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
