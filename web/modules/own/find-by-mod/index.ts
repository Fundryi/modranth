import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { isComputed, renew, type Computed } from '../../shared/computed.ts'
import { canListNames, listNames } from '../../shared/file-names.ts'
import { BOX } from '../../shared/icons.ts'
import { tallerCards } from './heights.ts'
import { byKey, findMods, modOf, plain, projectOf, ranking, type Found, type Hit, type Mod, type Project, type Rank, type Shown } from './mods.ts'
import { strings } from './strings.ts'

interface Instance {
  id: string
  name: string
  game_version: string
  last_played?: string | null
}

interface Group {
  id: string
  instances: Instance[]
}

interface View {
  search: { value: string }
  activeTab: { value: string }
  displayState: { value: { group: string } }
  tabInstances: { value: Instance[] }
  instanceGroups: Computed<Group[]>
}

interface Content {
  mods: Mod[]
  keyed: Map<string, Mod>
  at: number
  stale: boolean
  failed: boolean
}

interface Spot extends KeyedPlace {
  found: Found
}

interface Version {
  id: string
  files: Array<{ filename: string; primary: boolean }>
}

interface AppEvents {
  on(type: 'instance', handler: (event: { instance_id: string; event: string }) => void): () => void
}

const FILES = 'plugin:files|file_list'
const INSTALLED = 'plugin:instance|instance_get_install_candidates'
const FOLDERS = ['mods', 'resourcepacks', 'shaderpacks', 'datapacks']
const KINDS = FOLDERS.map((folder) => `project_type:${folder.slice(0, -1).replace('shaderpack', 'shader')}`)
const HITS = 20
const PAGE = 'section[data-library-page-background]'
const CARD = '[data-library-instance-card]'
const SHORTEST = 3
const NOTE_MS = 400
const SLICE_MS = 8
const ASK_MS = 500
const READ_MS = 1000
const READ_NAMED_MS = 2500
const AT_ONCE = 2
const SHOW_EVERY_MS = 600
const READ_AGAIN_MS = 15000
const NAMED = 8
const NOT_CONTENT = /^(world|server|servers|screenshots)_/

const report = { attached: false, reads: 0, searches: 0, lastError: null as string | null, lastRead: null as null | { instances: number; ms: number } }

const usable = (view: View | undefined): view is View =>
  isComputed(view?.instanceGroups) && typeof view.search?.value === 'string' && typeof view.activeTab?.value === 'string' && typeof view.displayState?.value?.group === 'string' && Array.isArray(view.tabInstances?.value)

const startsName = (query: string, instances: Instance[]): boolean => instances.some(({ name }) => plain(name).startsWith(query))

const isOnlyName = (query: string, instances: Instance[]): boolean => query.includes(' ') && startsName(query, instances)

const label = ({ name, version, enabled }: Shown): string => {
  const mod = `${name} ${version}`.trim()
  return enabled ? mod : strings.off({ mod })
}

const detail = (kind: string, text: string) => el(document, 'span', { class: `modranth-find-by-mod-detail ${kind}` }, [el(document, 'span', { text })])

function withoutSearch<T>(search: View['search'], read: () => T): T {
  Object.defineProperty(search, 'value', { configurable: true, get: () => '' })
  try {
    return read()
  } finally {
    delete (search as Partial<View['search']>).value
  }
}

const content: StrategyHooks = {
  ready(api) {
    const contents = new Map<string, Content>()
    const reading = new Set<string>()
    const projects = new Map<string, Project>()
    const installed = new Map<string, Set<string>>()
    const searched = new Set<string>()
    const none: Pick<Content, 'mods' | 'keyed'> = { mods: [], keyed: new Map() }
    const outdated = new Set<string>()
    const latest = new Map<string, unknown>()
    let stopAsking = () => {}
    let page: Element | null = null
    let view: View | null = null
    let restore = () => {}
    let query = ''
    let found = new Map<string, Found>()
    let progress: { done: number; all: number } | null = null
    let late = 0
    let run = 0
    let stopTimer = () => {}
    let path = api.route().path
    let drag: { activeInstanceGroupDrag?: unknown } | undefined
    const heights = tallerCards(() => drag?.activeInstanceGroupDrag)

    const asked = (): string => {
      if (!view || view.activeTab.value !== 'installed') return ''
      const text = plain(view.search.value)
      return text.length < SHORTEST ? '' : text
    }
    const relevant = (rank: Rank) => [...projects.values()].filter((project) => rank(project) >= 0)
    const match = (text: string): Map<string, Found> => {
      const hits = new Map<string, Found>()
      if (!view || !text) return hits
      const rank = ranking(text)
      const named = relevant(rank)
      for (const { id } of view.tabInstances.value) {
        const { mods, keyed } = contents.get(id) ?? none
        const hit = findMods(mods, keyed, named, (project) => !!installed.get(project)?.has(id), rank)
        if (hit) hits.set(id, hit)
      }
      return hits
    }
    const show = () => {
      found = match(asked())
      if (view) renew(view.instanceGroups)
      cards.refresh()
      note.refresh()
    }

    const findInstalled = async (wanted: Project[]) => {
      await Promise.all(
        wanted.map(async ({ id }) => {
          outdated.delete(id)
          const answer = api.appCommand<Array<{ id: string; installed: boolean }>>(INSTALLED, { projectId: id, projectType: 'mod', targets: [] })
          latest.set(id, answer)
          try {
            const all = await answer
            if (latest.get(id) === answer) installed.set(id, new Set(all.flatMap((instance) => (instance.installed ? [instance.id] : []))))
          } catch (e) {
            outdated.add(id)
            throw e
          }
        }),
      )
    }
    const learnFileNames = async () => {
      if (!isWanted() || reading.size) return
      const isUnlike = ({ id, newest, keys }: Project) =>
        !!newest &&
        [...(installed.get(id) ?? [])].some((instance) => {
          const known = contents.get(instance)
          return known && !known.stale && !known.failed && !keys.some((key) => known.keyed.has(key))
        })
      const wanted = new Map(relevant(ranking(asked())).filter(isUnlike).map((project) => [project.newest, project]))
      if (!wanted.size) return
      for (const project of wanted.values()) project.newest = ''
      try {
        for (const { id, files } of await api.publicApi.getMany<Version>('/v2/versions?include_changelog=false', [...wanted.keys()])) {
          const file = files.find(({ primary }) => primary)
          const key = file && modOf(file.filename, '')?.key
          if (key) wanted.get(id)?.keys.push(key)
        }
        show()
      } catch (e) {
        report.lastError = message(e)
        for (const [newest, project] of wanted) project.newest = newest
      }
    }
    const ask = async () => {
      const text = asked()
      if (!view || !text || isOnlyName(text, view.tabInstances.value)) return
      const rank = ranking(text)
      try {
        const old = relevant(rank).filter(({ id }) => outdated.has(id))
        if (old.length) {
          await findInstalled(old)
          show()
        }
        if (searched.has(text)) return learnFileNames()
        report.searches++
        const { hits } = await api.publicApi.get<{ hits: Hit[] }>(`/v2/search?query=${encodeURIComponent(text)}&limit=${HITS}&facets=${encodeURIComponent(JSON.stringify([KINDS]))}`)
        const fitting = hits.map((hit) => projects.get(hit.project_id) ?? projectOf(hit)).filter((project) => rank(project) >= 0)
        for (const project of fitting) projects.set(project.id, project)
        await findInstalled(fitting)
        searched.add(text)
        await learnFileNames()
        show()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('names of mods', e)
      }
    }

    const open = ({ id }: Instance): Content => {
      reading.add(id)
      report.reads++
      const old = contents.get(id)
      const next: Content = { mods: old?.mods ?? [], keyed: old?.keyed ?? new Map(), at: Date.now(), stale: false, failed: false }
      contents.set(id, next)
      return next
    }
    const fill = (next: Content, files: string[], game: string) => {
      next.mods = files.flatMap((name) => modOf(name, game) ?? [])
      next.keyed = byKey(next.mods)
    }
    const pause = () => new Promise<void>((resolve) => void api.after(0, resolve))
    const readAll = async (instances: Instance[]): Promise<boolean> => {
      const opened = instances.map((instance) => ({ instance, next: open(instance) }))
      try {
        const names = await listNames(api, instances, FOLDERS)
        let since = performance.now()
        for (const { instance, next } of opened) {
          const found = names.get(instance.id)
          next.failed = !found || found.failed
          fill(next, [...(found?.files ?? []), ...(found?.links ?? [])], instance.game_version)
          if (performance.now() - since < SLICE_MS) continue
          await pause()
          since = performance.now()
        }
        return true
      } catch (e) {
        report.lastError = message(e)
        for (const { instance, next } of opened) if (contents.get(instance.id) === next) contents.delete(instance.id)
        return false
      } finally {
        for (const { instance } of opened) reading.delete(instance.id)
      }
    }
    const read = async (instance: Instance) => {
      const { id, game_version } = instance
      const next = open(instance)
      try {
        const list = (path: string) => api.appCommand<Array<{ name: string; type: string }>>(FILES, { instanceId: id, path })
        const folders = (await list('')).filter(({ name, type }) => type !== 'file' && FOLDERS.includes(name))
        const lists = await Promise.allSettled(folders.map(({ name }) => list(name)))
        next.failed = lists.some(({ status }) => status === 'rejected')
        fill(next, lists.flatMap((one) => (one.status === 'fulfilled' ? one.value : [])).flatMap(({ name, type }) => (type === 'directory' ? [] : [name])), game_version)
      } catch (e) {
        next.failed = true
        report.lastError = message(e)
      } finally {
        reading.delete(id)
      }
    }
    const unread = (rest = READ_AGAIN_MS): Instance[] => {
      const now = Date.now()
      return (view?.tabInstances.value ?? []).filter(({ id }) => {
        const known = contents.get(id)
        return !reading.has(id) && (!known || (known.stale && now - known.at >= rest) || (known.failed && now - known.at > READ_AGAIN_MS))
      })
    }
    const isWanted = () => {
      const text = asked()
      return !!view && !!text && !isOnlyName(text, view.tabInstances.value)
    }
    const look = async (rest?: number) => {
      if (!isWanted()) return
      const waiting = unread(rest)
      if (!waiting.length) return reading.size ? undefined : finish(false)
      if (!canListNames(api)) return lookSlowly(waiting)
      const at = performance.now()
      const all = waiting.length
      const stopNote = api.after(NOTE_MS, () => {
        late = all
        note.refresh()
      })
      const isRead = await readAll(waiting)
      stopNote()
      late = 0
      const failed = isRead ? waiting.filter(({ id }) => contents.get(id)?.failed) : []
      for (const { id } of failed) contents.delete(id)
      if (!isWanted()) return
      if (!isRead) return plan()
      if (failed.length) return lookSlowly(failed)
      report.lastRead = { instances: all, ms: Math.round(performance.now() - at) }
      finish()
    }
    const lookSlowly = async (instances: Instance[]) => {
      const waiting = instances.sort((a, b) => (b.last_played ?? '').localeCompare(a.last_played ?? ''))
      const take = () => waiting.splice(Math.max(0, waiting.findIndex(({ id }) => found.has(id))), 1)[0]
      const mine = ++run
      const at = performance.now()
      const all = waiting.length
      let shownAt = at
      let done = 0
      progress = { done, all }
      note.refresh()
      const work = async () => {
        for (let next = take(); next && mine === run; next = take()) {
          await read(next)
          done++
          if (mine !== run) return query ? show() : undefined
          progress = { done, all }
          if (performance.now() - shownAt < SHOW_EVERY_MS) continue
          shownAt = performance.now()
          show()
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, work))
      if (mine !== run) return
      report.lastRead = { instances: all, ms: Math.round(performance.now() - at) }
      finish()
    }
    const finish = (isNew = true) => {
      progress = null
      if (isNew) {
        show()
        void learnFileNames()
      } else note.refresh()
      if (view?.tabInstances.value.some(({ id }) => contents.get(id)?.stale)) plan(READ_AGAIN_MS)
    }
    const plan = (atLeast = 0) => {
      const slowly = startsName(query, view?.tabInstances.value ?? []) ? READ_NAMED_MS : READ_MS
      stopTimer()
      stopTimer = api.after(Math.max(atLeast, canListNames(api) ? 0 : slowly), () => void look())
    }
    const changedQuery = () => {
      const next = asked()
      if (next === query) return
      query = next
      run++
      progress = null
      stopTimer()
      stopAsking()
      const instances = view?.tabInstances.value ?? []
      if (query && !isOnlyName(query, instances)) {
        if (canListNames(api)) void look(0)
        else {
          const all = unread().length
          if (all && !instances.some(({ id, name }) => found.has(id) || name.toLowerCase().includes(query))) progress = { done: 0, all }
          plan()
        }
        stopAsking = api.after(ASK_MS, () => void ask())
      }
      cards.refresh()
      note.refresh()
    }

    const attach = (next: View) => {
      const { instanceGroups, search, displayState } = next
      const { fn } = instanceGroups
      const extended = (old?: Group[]): Group[] => {
        const text = asked()
        queueMicrotask(changedQuery)
        found = match(text)
        if (!found.size) return fn(old)
        const name = search.value.toLowerCase()
        const all = withoutSearch(search, () => fn(old)).map((group) => ({ ...group, instances: group.instances.filter((instance) => found.has(instance.id) || instance.name.toLowerCase().includes(name)) }))
        return displayState.value.group === 'Group' ? all : all.filter((group) => group.instances.length)
      }
      view = next
      instanceGroups.fn = extended
      report.attached = true
      restore = () => {
        restore = () => {}
        heights.undo()
        drag = undefined
        if (instanceGroups.fn === extended) instanceGroups.fn = fn
        renew(instanceGroups)
        view = null
        run++
        progress = null
        query = ''
        found = new Map()
        stopTimer()
        stopAsking()
        report.attached = false
      }
      renew(instanceGroups)
    }

    const cards = api.islands<Spot>({
      id: 'find-by-mod',
      places() {
        const fits = heights.fit(!!view && found.size > 0)
        if (!view || !found.size) return []
        return [...document.querySelectorAll<HTMLElement>(CARD)].flatMap((card): Spot[] => {
          const hit = found.get(card.dataset.instanceId ?? '')
          const parent = card.querySelector(':scope>.flex-col.justify-center')
          const picture = fits ? null : card.firstElementChild
          return hit && parent ? [{ parent, before: null, ...(picture && { marks: { 'data-modranth-find-by-mod-low': picture } }), key: JSON.stringify([hit.best.icon, ...hit.all.map(label)]), found: hit }] : []
        })
      },
      render(element, { found: { best, all } }, onUnmount) {
        element.className = 'modranth-find-by-mod'
        element.append(
          best.icon ? el(document, 'img', { attrs: { src: best.icon, alt: '' } }) : el(document, 'span', { class: 'modranth-find-by-mod-box' }, [icon(document, 16, BOX)]),
          el(document, 'span', { class: 'modranth-find-by-mod-name', text: best.name }),
        )
        if (best.version) element.append(' ', detail('version', best.version))
        if (!best.enabled) element.append(' ', detail('off', strings.state))
        if (all.length > 1) element.append(' ', detail('more', strings.more({ count: all.length - 1 })))
        const names = all.slice(0, NAMED).map(label)
        if (all.length > NAMED) names.push(strings.more({ count: all.length - NAMED }))
        api.tooltip(element, names.join(', '), onUnmount)
      },
    })

    const noteText = () => {
      if (progress) return strings.looking(progress)
      if (!view || !isWanted()) return ''
      if (late) return strings.looking({ done: 0, all: late })
      const count = view.tabInstances.value.filter(({ id }) => contents.get(id)?.failed).length
      return count ? strings.unread({ count }) : ''
    }
    const note = api.island({
      id: 'find-by-mod-note',
      key: noteText,
      place() {
        return page && view && noteText() ? { parent: page } : null
      },
      render(element) {
        element.className = 'modranth-find-by-mod-note'
        element.setAttribute('role', 'status')
        element.textContent = noteText()
      },
    })
    api.markHidden(() => {
      if (!(progress || (query && reading.size)) || !page) return []
      const nothing = api.t('app.library.search.no-results.title')
      return [...page.querySelectorAll(':scope>div>div.text-base.text-primary')].filter((line) => line.textContent?.trim() === nothing)
    }, 'find-by-mod')

    const lookAtPage = () => {
      if (page?.isConnected || (!page && path !== '/')) return
      const next = path === '/' ? document.querySelector(PAGE) : null
      if (!next && !page) return
      restore()
      page = next
      if (!next) return
      const now = api.componentProvide<View>('modrinth:libraryView')
      if (usable(now)) {
        drag = api.componentProvide('modrinth:libraryInstanceGroupDrag')
        attach(now)
      } else api.report('the search of the library cannot look for mods')
    }
    const stopEvents = api.rootProvide<AppEvents>('modrinth:appEvents')?.on('instance', ({ instance_id, event }) => {
      if (NOT_CONTENT.test(event)) return
      for (const id of latest.keys()) outdated.add(id)
      const known = contents.get(instance_id)
      if (known) known.stale = true
      if (!query || progress) return
      const wait = Math.max(0, (known?.at ?? 0) + READ_AGAIN_MS + 1 - Date.now())
      plan(wait)
      stopAsking()
      stopAsking = api.after(wait, () => void ask())
    })
    api.onRoute((route) => {
      path = route.path
      lookAtPage()
    })
    api.onDomChange(lookAtPage)
    api.onDispose(() => {
      stopEvents?.()
      restore()
    })
    lookAtPage()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
