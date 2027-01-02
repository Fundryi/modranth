import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { addProjects, fittingVersions, type Job } from '../../shared/add.ts'
import { loaderName, type Item, type Version } from '../../shared/content.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { CHECK } from '../../shared/icons.ts'
import { loadClashes, type Clash } from '../../shared/needs.ts'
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
  link?: unknown
}

interface Spot extends KeyedPlace {
  hit: Hit
}

interface Run {
  open: Map<string, Picked>
  total: number
  now: Picked | null
  stop: boolean
  waits: boolean
}

interface Known {
  versions: Map<string, Version | undefined>
  clashes: Map<string, Clash>
}

interface Notices {
  addNotification(notice: { title: string; text: string; type: string }): { id: string | number }
  removeNotification(id: string | number): unknown
}

const HERE = 'plugin:instance|instance_get_installed_project_ids'
const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const RESULTS = '.search.mt-2'
const KINDS = ['mod', 'resourcepack', 'datapack', 'shader']
const DONE_MS = 6000
const READ_MS = 1000
const SETTLE_MS = 400

const report = { attached: false, selected: 0, installed: 0, lastError: null as string | null }

const sentences = (...all: string[]) => all.filter(Boolean).join(' ')

const usable = (browse: Browse | undefined): browse is Browse =>
  typeof browse?.install?.state === 'function' && typeof browse.projectType?.value === 'string' && Array.isArray(browse.view?.hits?.value) && typeof browse.view.hits.dep?.trigger === 'function'

const content: StrategyHooks = {
  ready(api) {
    const baskets = new Map<string, Map<string, Picked>>()
    const results = new Map<string, string>()
    const notes = new Map<string, string>()
    const draws = new Set<() => void>()
    const runs = new Map<string, Run>()
    const left = new Map<string, string | number>()
    const known = new Map<string, Known>()
    let turn = 0
    let stopWaiting = () => {}
    let browse: Browse | null = null
    let stateOf: StateOf = () => null
    let page: Element | null = null
    let restore = () => {}
    let spots: Spot[] | null = null
    let ended = false
    let browsing = false
    const cards = new MutationObserver(() => {
      spots = null
    })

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
    const picked = () => (target ? [...(baskets.get(target)?.values() ?? [])] : [])
    const runHere = () => (target ? runs.get(target) : undefined)

    const warningsFor = (id: string): string[] => {
      const clashes = known.get(id)?.clashes
      const mods = [...(baskets.get(id)?.values() ?? [])].flatMap((one) => {
        const clash = clashes?.get(one.id)
        return clash ? [{ ...one, ...clash }] : []
      })
      const against = (one: (typeof mods)[number]) => mods.filter((other) => one.coming.includes(other.id))
      const told = new Set<string>()
      return [
        ...mods.flatMap(({ name, here }) => (here.length ? [strings.clashHere({ project: name, mods: listed(here) })] : [])),
        ...[...mods].sort((a, b) => against(b).length - against(a).length).flatMap((one) => {
          const others = against(one).filter((other) => !told.has(other.id))
          told.add(one.id)
          return others.length ? [strings.clash({ project: one.name, mods: listed(others.map(({ name }) => name)) })] : []
        }),
      ]
    }
    const clashesIn = async (instance: Instance, versions: Map<string, Version | undefined>): Promise<Map<string, Clash>> => {
      const mods = [...versions.values()].flatMap((version) => version ?? [])
      if (!mods.length) return new Map()
      try {
        const of = { instanceId: instance.id }
        const items = await Promise.all([api.appCommand<Item[]>(ITEMS, of), instance.link ? api.appCommand<Item[]>(PACK, of) : []])
        return await loadClashes(api, items.flat(), mods)
      } catch (e) {
        api.loadFailed('content of the instance', e)
        return new Map()
      }
    }
    const modsIn = (all: Iterable<Picked>) => [...all].flatMap(({ id, type }) => (type === 'mod' ? [{ project: id, type }] : []))
    const check = async (id: string) => {
      const mine = ++turn
      const instance = instanceOf(id)
      const before = known.get(id)
      const wanted = modsIn(baskets.get(id)?.values() ?? []).filter(({ project }) => !before?.versions.has(project))
      if (!instance || !wanted.length || runs.has(id)) return
      try {
        const fits = await fittingVersions(api, wanted, { gameVersion: instance.game_version, loader: instance.loader })
        const versions = new Map([...(before?.versions ?? []), ...wanted.map(({ project }) => [project, fits.get(project)] as const)])
        const clashes = await clashesIn(instance, versions)
        if (mine !== turn || ended) return
        known.set(id, { versions, clashes })
        draw()
      } catch (e) {
        api.loadFailed('versions of the selected projects', e)
      }
    }
    const watch = () => {
      turn++
      stopWaiting()
      const id = target
      if (id && baskets.get(id)?.size) stopWaiting = api.after(SETTLE_MS, () => void check(id))
    }

    const shown = (): Shown | null => {
      if (!target) return null
      const run = runs.get(target)
      if (run) {
        const { open, total, now, stop, waits } = run
        const project = now?.name ?? ''
        const text = !now ? strings.looking : stop ? strings.stopping({ project }) : waits ? strings.waiting({ project }) : strings.progress({ project, now: total - open.size + 1, all: total })
        return { kind: 'busy', picked: [...open.values()], text, canStop: !stop }
      }
      const result = results.get(target)
      if (result) return { kind: 'result', text: result }
      const all = picked()
      return all.length ? { kind: 'selected', picked: all, note: notes.get(target) ?? '', warnings: warningsFor(target) } : null
    }
    const draw = () => {
      if (ended) return
      report.selected = picked().length
      for (const fn of draws) fn()
      drawBar()
    }
    const redrawCards = () => {
      spots = null
      browse?.view.hits.dep?.trigger?.()
    }

    const notices = () => api.rootProvide<Notices>('modrinth:notificationManager')

    const install = async () => {
      const id = target
      const instance = instanceOf(id)
      const basket = id ? baskets.get(id) : undefined
      if (!id || !instance || !basket?.size || runs.has(id)) return
      const open = new Map(basket)
      const mine: Run = { open, total: 0, now: null, stop: false, waits: false }
      const there = new Set<string>()
      const failed = new Map<string, string>()
      const jobs: Job[] = []
      const warned = warningsFor(id)
      let fits = new Map<string, Version>()
      let refused = ''
      const stopped = () => ended || mine.stop || target !== id || !isFree(instanceOf(id))
      const settle = () => {
        for (const project of there) {
          open.delete(project)
          basket.delete(project)
          failed.delete(project)
        }
      }
      const readInstalled = () => api.refreshQuery(['instances', 'summary', id, 'installed-project-ids', 'content'])
      const giveUp = (note: string) => {
        runs.delete(id)
        if (ended) return
        notes.set(id, note)
        redrawCards()
        draw()
        watch()
      }
      turn++
      runs.set(id, mine)
      notes.delete(id)
      draw()
      const why = isFree(instance) ? await whyNotNow(api, id) : strings.locked
      if (why) return giveUp(why)
      redrawCards()
      try {
        for (const project of await api.appCommand<string[]>(HERE, { instanceId: id })) there.add(project)
        settle()
        if (!stopped()) fits = await fittingVersions(api, [...open.values()].map((one) => ({ project: one.id, type: one.type })), { gameVersion: instance.game_version, loader: instance.loader })
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('versions of the selected projects', e)
        return giveUp(strings.noAnswer)
      }
      const versions = new Map(modsIn(open.values()).map(({ project }) => [project, fits.get(project)]))
      if (!stopped()) known.set(id, { versions, clashes: await clashesIn(instance, versions) })
      if (!stopped() && warningsFor(id).some((warning) => !warned.includes(warning))) return giveUp(strings.notYet)
      const wanted = [...open.keys()]
      if (!stopped()) {
        for (const { id: project, name, type } of open.values()) {
          const version = fits.get(project)
          if (version) jobs.push({ project, type, version })
          else {
            open.delete(project)
            basket.delete(project)
            failed.set(project, strings.noVersion({ project: name, version: `${type === 'mod' ? `${loaderName(instance.loader)} ` : ''}${instance.game_version}` }))
          }
        }
        mine.total = open.size
        const hooks = {
          stopped,
          waiting() {
            mine.waits = true
            draw()
          },
          changed(project: string, state: 'adding' | 'added' | 'failed', e?: unknown) {
            const one = open.get(project)
            if (!one || ended) return
            if (state === 'added') {
              settle()
              readInstalled()
            } else if (state === 'failed') {
              open.delete(project)
              failed.set(project, one.name)
              report.lastError = message(e)
              redrawCards()
            } else {
              mine.now = one
              mine.waits = false
            }
            draw()
          },
        }
        refused = await addProjects(api, id, jobs, there, hooks)
      }
      settle()
      runs.delete(id)
      known.delete(id)
      if (ended) return
      const count = wanted.filter((project) => there.has(project)).length
      report.installed += count
      readInstalled()
      if (count) api.refreshQuery(['instances', 'content', id])
      const stoppedBy = !open.size ? '' : isFree(instanceOf(id)) ? refused : strings.locked
      if (stoppedBy) notes.set(id, stoppedBy)
      const missing = [failed.size ? strings.notInstalled({ projects: listed([...failed.values()]) }) : '', stoppedBy]
      if (failed.size) results.set(id, sentences(count ? strings.done({ count }) : '', ...missing))
      else if (!open.size) {
        const text = count ? strings.done({ count }) : strings.alreadyThere
        results.set(id, text)
        api.after(DONE_MS, () => {
          if (results.get(id) !== text) return
          results.delete(id)
          draw()
        })
      }
      if (target !== id && (open.size || failed.size)) {
        const rest = basket.size ? strings.leftRest({ projects: listed([...basket.values()].map(({ name }) => name)) }) : ''
        const notice = notices()?.addNotification({ title: strings.leftTitle({ instance: instance.name }), text: sentences(strings.leftDone({ done: count, all: wanted.length }), rest, ...missing), type: 'warning' })
        if (notice) left.set(id, notice.id)
      }
      if (open.size) redrawCards()
      else api.after(READ_MS, redrawCards)
      draw()
      watch()
    }

    const drawBar = selectionBar(api, shown, {
      clear() {
        if (!target) return
        baskets.delete(target)
        known.delete(target)
        notes.delete(target)
        draw()
      },
      install: () => void install(),
      stop() {
        const run = runHere()
        if (run) run.stop = true
        draw()
      },
      close() {
        if (target) results.delete(target)
        draw()
      },
    })

    const toggle = (hit: Hit) => {
      if (!target || !browse || runs.has(target)) return
      const basket = baskets.get(target) ?? new Map<string, Picked>()
      baskets.set(target, basket)
      const { project_id: id, name, icon_url } = hit
      if (!basket.delete(id)) basket.set(id, { id, name, icon: icon_url ?? null, type: browse.projectType.value })
      notes.delete(target)
      results.delete(target)
      draw()
      watch()
    }

    const places = (): Spot[] => {
      if (!browse || !page || !target || !KINDS.includes(browse.projectType.value) || !isFree(instanceOf(target))) return []
      if (cards.takeRecords().length) spots = null
      if (spots) return spots
      const known = new Map(browse.view.hits.value.map((hit) => [hit.project_id, hit]))
      const basket = baskets.get(target)
      let gone = false
      spots = [...page.querySelectorAll('.project-card-container')].flatMap((card): Spot[] => {
        const id = card.parentElement?.querySelector(':scope>a[href*="/project/"]')?.getAttribute('href')?.match(/\/project\/([^/?#]+)/)?.[1]
        const hit = id ? known.get(id) : undefined
        const parent = card.querySelector('.project-card__icon')?.parentElement
        if (!hit || !parent) return []
        if (stateOf(hit) !== 'idle') {
          if (!runHere() && basket?.delete(hit.project_id)) gone = true
          return []
        }
        return [{ parent, before: null, key: hit.project_id, marks: { 'data-modranth-several-at-once-place': parent }, hit }]
      })
      if (gone) queueMicrotask(draw)
      return spots
    }

    const attach = (next: Browse, list: Element) => {
      const { install: capability } = next
      const { state } = capability
      const extended: StateOf = (hit) => {
        const now = state(hit)
        return now === 'idle' && runHere()?.open.has(hit.project_id) ? 'installing' : now
      }
      browse = next
      stateOf = state
      capability.state = extended
      cards.observe(list, { childList: true, subtree: true, characterData: true })
      report.attached = true
      restore = () => {
        restore = () => {}
        if (capability.state === extended) capability.state = state
        next.view.hits.dep?.trigger?.()
        browse = null
        cards.disconnect()
        spots = null
        report.attached = false
      }
    }
    const look = () => {
      if (page?.isConnected) return
      const found = target && browsing ? document.querySelector(RESULTS) : null
      if (found === page) return
      restore()
      page = found
      if (!page) return
      const now = api.componentProvide<Browse>('modrinth:browseManagerContext')
      if (usable(now)) attach(now, page)
      else api.report('the projects in Discover cannot be selected')
    }

    api.onRoute(() => {
      const next = readTarget()
      if (next === target) return
      target = next
      spots = null
      const notice = target ? left.get(target) : undefined
      if (target && notice !== undefined) {
        notices()?.removeNotification(notice)
        left.delete(target)
      }
      if (target) known.delete(target)
      look()
      draw()
      watch()
    })
    api.onDomChange(look)
    api.onDispose(() => {
      ended = true
      restore()
    })
    look()
    api.islands<Spot>({
      id: 'several-at-once',
      places,
      render(element, { hit }, onUnmount) {
        const label = strings.select({ project: hit.name })
        const box = el(document, 'button', { class: 'modranth-several-pick', attrs: { type: 'button', role: 'checkbox', 'aria-label': label } }, [icon(document, 14, CHECK, 24, 3.5)])
        const show = () => {
          const basket = target ? baskets.get(target) : undefined
          box.setAttribute('aria-checked', String(!!basket?.has(hit.project_id)))
          box.disabled = !!runHere()
          box.classList.toggle('shown', !!basket?.size && !box.disabled)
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
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
