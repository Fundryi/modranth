import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { addingNow, addProjects, changeMods, InstallFailed, NotNow } from '../../shared/add.ts'
import { contentPage, loaderName, type ContentManager, type Item, type Target, type Version } from '../../shared/content.ts'
import { hasModsOff, isSwitching } from '../../shared/crash-search.ts'
import { fileOf, listFilters, tagFilter } from '../../shared/filters.ts'
import { NoProgram } from '../../shared/jobs.ts'
import { readModFiles } from '../../shared/mod-files.ts'
import { allItems, atOdds, loadNeeds, type Needs } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { bestFirst, filesToAsk, findProblems, fitsRenderer, needsInside, ownLoaders, shaderModFor, shortVersion, unmetNeeds, type InstalledItem, type Inside, type Problem, type Project } from './problems.ts'
import { strings } from './strings.ts'

type Managed = { card?: { kind?: string } } | null | undefined
type Manager = ContentManager & { permissions?(item: Item): { changeVersion?: boolean; remove?: boolean } }
type Running = Partial<Record<'playing' | 'loading' | 'stopping', { value: unknown }>>

interface InstancePage extends Running {
  instance?: { value?: { link?: unknown; shared_instance?: { role?: string } | null; content_locked?: boolean; quarantined?: boolean } }
}

interface Repair {
  problem: string
  width: number
  done(items: Item[]): boolean
}

type Name<N> = (title: string) => N

const INSTANCE = 'modrinth:InstancePageContext'
const IGNORED = 'kept.ignored'
const IN_LIST = 3
const MAX_PROJECTS = 100
const SHOWS_UP_MS = 30000
const PATIENCE_MS = 500
const FOCUS_MS = 50
const REASON_MS = 10000
const SURE_MS = 5000
const DOUBLE_CLICK_MS = 500

const report = { lastError: null as string | null, manager: false, problems: 0, ignored: 0 }

const nameOf = (item: InstalledItem) => item.project?.title ?? item.embedded_metadata?.name ?? item.file_name
const sameVersion = (items: Item[]) => new Set(items.map((item) => item.version?.id)).size === 1

function versionNames(items: Item[], versions: ReadonlyMap<string, Version>): string[] {
  const numbers = items.map((item) => item.version?.version_number ?? item.file_name)
  if (sameVersion(items)) return numbers
  const short = items.flatMap((item) => {
    const version = versions.get(item.version?.id ?? '')
    return (version && shortVersion(version.version_number, version.loaders, version.game_versions)) || []
  })
  if (new Set(short).size === items.length) return short
  return new Set(numbers).size < numbers.length ? items.map((item) => item.file_name) : numbers
}

const files = (problem: Problem): string[] => {
  if (problem.kind === 'off' || problem.kind === 'loader') return [problem.item.id]
  if (problem.kind === 'double') return problem.drop.map((item) => item.id)
  if (problem.kind === 'twin') return problem.items.map((item) => item.id)
  if (problem.kind === 'conflict') return [problem.by.id, problem.other.id]
  return problem.kind === 'shader' && problem.off ? [problem.off.id] : []
}

const involved = (problem: Problem): Item[] => {
  if (problem.kind === 'missing') return problem.by
  if (problem.kind === 'off') return [problem.item, ...problem.by]
  if (problem.kind === 'double') return [problem.keep, ...problem.drop]
  if (problem.kind === 'twin') return problem.items
  if (problem.kind === 'loader') return [problem.item]
  if (problem.kind === 'shader') return [...problem.by, ...(problem.off ? [problem.off] : [])]
  return [problem.by, problem.other]
}

const idOf = (problem: Problem) => [problem.keys[0], ...files(problem)].join(' ')

const content: StrategyHooks = {
  ready(api) {
    let game: InstancePage | undefined
    let known: Needs = { items: [], versions: new Map(), needs: new Map(), has: () => false }
    const asked = new Set<string>()
    const projects = new Map<string, Project | null>()
    const fitting = new Map<string, Version[] | null>()
    let inside: Inside = new Map()
    let askedInside: Item[] | null = null
    let isWaiting = false
    let asksLater = false
    let loading = 0
    let installing = false
    let repair: Repair | null = null
    let failed = ''
    let why = ''
    let seen: Item[] | null = null
    let instance = ''
    let seenTarget = ''
    let problems: Problem[] = []
    let hidden: Problem[] = []
    let toFix = new Set<string>()
    let shown = ''
    let turns = 0
    let drawn = ''
    let ignoredHere = false
    let focusNext = false
    let all: AppWindow | null = null

    const knowsGame = () => !!(game?.playing && game.loading && game.stopping)
    const gameRuns = () => !!(game?.playing?.value || game?.loading?.value || game?.stopping?.value)
    const isBusy = () => loading > 0 || installing || !!repair || isSwitching(instance)
    const redraw = () => {
      const next = `${turns} ${isBusy()} ${gameRuns()} ${repair?.problem} ${failed} ${why}`
      if (next === drawn) return
      drawn = next
      fillWindow()
    }
    const show = (found: Problem[], ignored: Problem[]) => {
      problems = found
      hidden = ignored
      report.problems = found.length
      report.ignored = ignored.length
      const next = JSON.stringify([found.map((problem) => [plain(problem), files(problem), fileFor(problem)?.id]), ignored.length])
      if (next !== shown) turns++
      shown = next
      redraw()
    }
    const page = contentPage(api, {
      arrive() {
        game = api.componentProvide<InstancePage>(INSTANCE)
        report.manager = true
        if (!knowsGame()) api.report('the page does not say whether the game runs')
      },
      leave() {
        game = undefined
        instance = ''
        seen = null
        if ([...fitting.values()].includes(null)) {
          projects.clear()
          fitting.clear()
        }
        inside = new Map()
        askedInside = null
        isWaiting = false
        asksLater = false
        installing = false
        repair = null
        failed = ''
        toFix = new Set()
        ignoredHere = false
        focusNext = false
        report.manager = false
        show([], [])
      },
    })
    const manager = (): Manager | null => page.manager()

    const filter = listFilters(api, page, tagFilter({ toFix: () => strings.toFix }, (item) => (toFix.has(fileOf(item)) ? ['toFix'] : [])))

    const fail = (what: string, e: unknown) => {
      report.lastError = message(e)
      api.loadFailed(what, e)
    }
    const load = async (work: () => Promise<void>) => {
      loading++
      redraw()
      await work()
      loading--
      box.refresh()
    }
    const loadVersionNeeds = async (items: Item[]) => {
      const runsOn = seenTarget
      try {
        const more = await loadNeeds(api, items)
        known = { ...more, versions: new Map([...known.versions, ...more.versions]), needs: new Map([...known.needs, ...more.needs]) }
        for (const item of items) if (item.version) asked.add(item.version.id)
        seen = null
      } catch (e) {
        fail('needs of the mods', e)
        repair = null
        if (runsOn === seenTarget) show([], [])
      }
    }
    const lookInside = (id: string, items: Item[]) => {
      asksLater = gameRuns()
      if (asksLater || askedInside === items) return
      askedInside = items
      isWaiting = true
      const goOn = () => {
        if (askedInside !== items) return
        isWaiting = false
        seen = null
        box.refresh()
      }
      api.after(PATIENCE_MS, () => {
        if (isWaiting) goOn()
      })
      readModFiles(api, id, items)
        .then((files) => {
          if (askedInside !== items) return
          inside = new Map(files.map((file) => [file.file, file]))
          goOn()
        })
        .catch((e: unknown) => {
          report.lastError = message(e)
          if (!(e instanceof NoProgram)) api.report(`names in the mod files not read (${message(e)})`)
          goOn()
        })
    }
    const loadFitting = async (missing: string[], others: string[], target: Target) => {
      const runsOn = seenTarget
      const loaders = ownLoaders(target)
      const ids = [...new Set([...missing, ...others])].sort()
      const versions = new Map<string, Version[] | null>(ids.map((id) => [id, null]))
      let found: Project[] = []
      try {
        const answers: Version[] = []
        for (let i = 0; i < ids.length; i += MAX_PROJECTS) {
          const query = Object.entries({ project_ids: ids.slice(i, i + MAX_PROJECTS), loaders: [...loaders, 'datapack'], game_versions: [target.gameVersion] }).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
          answers.push(...(await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)))
        }
        const fits = missing.filter((id) => answers.some((version) => version.project_id === id))
        if (fits.length) found = await api.publicApi.getMany<Project>('/v2/projects', fits)
        for (const id of ids) versions.set(id, answers.filter((version) => version.project_id === id && version.loaders.some((loader) => loaders.includes(loader))))
      } catch (e) {
        fail('files that fit', e)
      }
      if (runsOn !== seenTarget) return
      for (const id of missing) {
        const project = found.find((one) => one.id === id)
        projects.set(id, project ? { ...project, isOnlyPack: !versions.get(id)?.length } : null)
      }
      for (const [id, list] of versions) fitting.set(id, list)
      seen = null
    }

    const readable = (): { id: string; target: Target } | null => {
      const current = manager()
      const id = current?.persistKey
      const own = game?.instance?.value
      if (!current || !id || !own || !knowsGame() || current.target.value.kind !== 'instance') return null
      if (own.shared_instance?.role === 'member' || own.content_locked || own.quarantined || current.busy?.value) return null
      const managed = current.managed?.value as Managed
      if (managed ? managed.card?.kind !== 'modpack' : own.link) return null
      return { id, target: current.target.value }
    }
    const readIgnored = () => api.stored<Record<string, string[]>>(IGNORED) ?? {}

    const check = () => {
      const now = readable()
      const items = now && allItems(api, page)
      if (!now || !items) {
        seen = null
        return show([], [])
      }
      const { id, target } = now
      instance = id
      const runsOn = `${id} ${target.loader} ${target.gameVersion}`
      if (runsOn !== seenTarget) {
        projects.clear()
        fitting.clear()
        repair = null
        failed = ''
        seen = null
        seenTarget = runsOn
        show([], [])
      }
      if (asksLater && !gameRuns()) {
        asksLater = false
        seen = null
      }
      if (loading || (items === seen && !repair?.done(items))) return redraw()
      if (items !== seen) installing = items.some((item) => item.installing)
      seen = items
      if (installing || (repair && !repair.done(items))) return redraw()
      if (hasModsOff(id, items)) {
        repair = null
        toFix = new Set()
        filter.refresh()
        all?.close()
        return show([], [])
      }
      const fresh = items.filter((item) => item.version && !asked.has(item.version.id))
      if (fresh.length) return void load(() => loadVersionNeeds(fresh))
      const needs = { ...known, items }
      const unmet = unmetNeeds(needs, target)
      if (needsInside(needs, target, unmet)) lookInside(id, items)
      if (isWaiting) return redraw()
      const ignored = new Set(readIgnored()[id])
      const found = findProblems(needs, target, projects, (key) => ignored.has(key), inside, unmet)
      const missing = [...unmet].flatMap(([project, { off }]) => (off || projects.has(project) ? [] : [project]))
      const others = found.flatMap(filesToAsk).filter((project) => !fitting.has(project))
      if (missing.length || others.length) return void load(() => loadFitting(missing, others, target))
      known = needs
      toFix = new Set(found.flatMap(involved).map(fileOf))
      filter.refresh()
      const tried = repair?.problem ?? failed
      failed = found.some((problem) => idOf(problem) === tried) ? tried : ''
      repair = null
      show(
        found,
        ignored.size ? findProblems(needs, target, projects, (key) => !ignored.has(key), inside, unmet) : [],
      )
    }

    const ignore = (keys: string[]) => {
      const id = page.manager()?.persistKey
      if (!id) return
      const { [id]: before = [], ...others } = readIgnored()
      const next = keys.length ? { ...others, [id]: [...new Set([...before, ...keys])] } : others
      api.store(IGNORED, Object.keys(next).length ? next : null)
      ignoredHere = keys.length > 0
      focusNext = !all
      seen = null
      box.refresh()
    }
    const refuse = (problem: string, e: unknown) => {
      const isRefused = e instanceof NotNow
      failed = problem
      why = isRefused ? e.message : strings.failed
      if (!isRefused) report.lastError = message(e)
      if (isRefused) {
        api.after(REASON_MS, () => {
          if (failed !== problem || why !== e.message) return
          failed = ''
          box.refresh()
        })
      } else if (!(e instanceof InstallFailed)) api.report(`mods not changed (${message(e)})`)
    }
    const work = (problem: Problem, job: (current: Manager) => Promise<void>) => {
      const current = manager()
      if (!current || isBusy()) return
      failed = ''
      focusNext = !all
      void load(() => changeMods(api, instance, () => job(current)).catch((e: unknown) => refuse(idOf(problem), e)))
    }
    const turn = (problem: Problem, items: Item[], on: boolean) => work(problem, (current) => current.setEnabled(items, on))
    const begin = (problem: Problem, width: number, work: (mine: Repair) => Promise<void>) => {
      if (isBusy()) return
      const mine: Repair = { problem: idOf(problem), width, done: () => false }
      repair = mine
      failed = ''
      why = strings.failed
      focusNext = !all
      box.refresh()
      work(mine)
        .catch((e: unknown) => {
          if (repair !== mine) return
          refuse(mine.problem, e)
          mine.done = () => true
        })
        .finally(() => box.refresh())
    }
    const replace = (item: Item, version: Version) => async (mine: Repair) => {
      const current = manager()
      const id = instance
      for (let other = addingNow(id); other; other = addingNow(id)) await other.done
      if (repair !== mine) return
      await changeMods(api, id, async () => current?.installVersion?.(item, version), version.project_id)
      mine.done = () => true
    }
    const add = (version: Version) => async (mine: Repair) => {
      const project = version.project_id
      const added = new Set<string>()
      let problem: unknown
      const reason = await addProjects(api, instance, [{ project, type: 'mod', version }], added, {
        stopped: () => repair !== mine,
        changed(_, state, e) {
          if (state === 'failed') problem = e
        },
      })
      if (problem) throw problem
      if (reason) throw new NotNow(reason)
      const until = Date.now() + SHOWS_UP_MS
      mine.done = (items) => Date.now() > until || items.some((item) => item.project?.id === project)
      api.after(SHOWS_UP_MS + 1, () => box.refresh())
    }

    const filesFor = (item: Item): Version[] | null | undefined => fitting.get(item.project?.id ?? '')
    const fileFor = (problem: Problem): Version | null | undefined => {
      if (problem.kind === 'loader') return bestFirst(filesFor(problem.item) ?? []).find((one) => !atOdds(known, one))
      if (problem.kind !== 'shader') return null
      if (!problem.off) return shaderModFor(known, fitting)?.version
      const version = known.versions.get(problem.off.version?.id ?? '')
      return version && fitsRenderer(known, version) ? version : null
    }
    const here = (): Target => manager()?.target.value ?? { loader: '', gameVersion: '' }
    const sentence = <N>(problem: Problem, name: Name<N>): Array<string | N> => {
      if (problem.kind === 'double') {
        const versions = versionNames([problem.keep, ...problem.drop].reverse(), known.versions)
        const mod = name(problem.title)
        const count = versions.length
        return new Set(versions).size === 1 ? strings.doubleSameVersion.parts({ mod, count, version: versions[0] ?? '' }) : strings.double.parts({ mod, count, versions: listed(versions) })
      }
      if (problem.kind === 'twin') {
        const { items, versions } = problem
        return strings.double.parts({ mod: name(problem.title), count: items.length, versions: listed(versions ?? items.map((item) => item.file_name)) })
      }
      if (problem.kind === 'conflict') return strings.conflict.parts({ mod: name(nameOf(problem.by)), other: name(nameOf(problem.other)) })
      if (problem.kind === 'loader') {
        const about = { mod: name(nameOf(problem.item)), loaders: listed(problem.loaders.map(loaderName)), runs: loaderName(here().loader), version: here().gameVersion }
        return strings[problem.twice ? 'loaderTwice' : filesFor(problem.item)?.length === 0 ? 'loaderOnly' : 'loader'].parts(about)
      }
      if (problem.kind === 'shader') {
        const count = problem.by.length
        const [first] = problem.by
        const about = { count, shader: name(first ? nameOf(first) : '') }
        if (problem.off) return strings.shaderOff.parts({ ...about, mod: name(nameOf(problem.off)) })
        return shaderModFor(known, fitting) === null ? strings.shaderNone.parts({ ...about, runs: loaderName(here().loader), version: here().gameVersion }) : strings.shader.parts(about)
      }
      const needed = name(problem.kind === 'missing' ? problem.project.title : nameOf(problem.item))
      const [first, ...others] = problem.by
      if (first && !others.length) return strings[problem.kind].parts({ mod: name(nameOf(first)), needed })
      const who = problem.by.some((item) => item.project_type !== 'mod') ? 'ModsAndPacks' : 'Mods'
      return strings[`${problem.kind}For${who}` as const].parts({ needed, count: problem.by.length })
    }
    const plain = (problem: Problem) => sentence(problem, (title) => title).join('')

    const open = (project: string) => api.push({ path: `/project/${project}`, query: { i: manager()?.persistKey ?? '' } })
    const change = (label: string, onClick: (press: HTMLButtonElement) => void) => {
      const press = button(label, () => onClick(press), 'small')
      press.disabled = isBusy() || gameRuns()
      if (gameRuns()) press.title = words.playing
      return press
    }
    const install = (problem: Problem, label: string, busy: string, work: (mine: Repair) => Promise<void>) => {
      const runs = repair?.problem === idOf(problem)
      const press = change(runs ? busy : label, (it) => begin(problem, it.offsetWidth, work))
      if (runs && repair) press.style.minWidth = `${repair.width}px`
      return press
    }
    const remover = (problem: Problem, items: Item[], label: string): HTMLElement[] => {
      const current = manager()
      if (!current || !items.every((item) => page.item(item.id) && !item.locked && current.permissions?.(item).remove !== false)) return []
      let askedAt = 0
      let cancel = () => {}
      const ask = (on: boolean) => {
        askedAt = on ? Date.now() : 0
        cancel()
        cancel = on ? api.after(SURE_MS, () => ask(false)) : () => {}
        press.textContent = on ? strings.sure : label
        press.classList.toggle('danger', on)
      }
      const press = change(label, () => {
        if (!askedAt) return ask(true)
        if (Date.now() - askedAt < DOUBLE_CLICK_MS) return
        ask(false)
        work(problem, (now) => now.remove(items))
      })
      return [press]
    }
    const fixes = (problem: Problem): HTMLElement[] => {
      if (problem.kind === 'missing') return [button(strings.show, () => open(problem.project.id), 'small')]
      if (problem.kind === 'off') return [change(strings.turnItOn, () => turn(problem, [problem.item], true))]
      if (problem.kind === 'twin') {
        const older = problem.items.slice(0, -1)
        const { length: count } = older
        return problem.versions ? [change(strings.turnOffOlder({ count }), () => turn(problem, older, false)), ...remover(problem, older, strings.remove({ count }))] : []
      }
      if (problem.kind === 'conflict') return [problem.by, problem.other].map((item) => change(strings.turnOffMod({ mod: nameOf(item) }), () => turn(problem, [item], false)))
      if (problem.kind === 'loader') {
        const { item, twice } = problem
        if (twice) return [change(strings.turnItOff, () => turn(problem, [item], false))]
        const version = fileFor(problem)
        const current = manager()
        const loader = version && ownLoaders(here()).find((name) => version.loaders.includes(name))
        if (!loader || !current?.installVersion || item.locked || current.permissions?.(item).changeVersion === false) return []
        return [install(problem, strings.getFile({ loader: loaderName(loader) }), strings.getting, replace(item, version))]
      }
      if (problem.kind === 'shader') {
        const { off } = problem
        if (off) return fileFor(problem) ? [change(strings.turnItOn, () => turn(problem, [off], true))] : []
        const mod = shaderModFor(known, fitting)
        if (!mod) return []
        return [mod.version ? install(problem, strings.addMod({ mod: mod.name }), strings.adding, add(mod.version)) : button(strings.showMod({ mod: mod.name }), () => open(mod.id), 'small')]
      }
      const { keep, drop, older } = problem
      const label = sameVersion([keep, ...drop]) ? strings.keepOne : older ? strings.turnOffOlder({ count: drop.length }) : strings.keepVersion({ version: versionNames([keep, ...drop], known.versions)[0] ?? '' })
      return [change(label, () => turn(problem, drop, false)), ...remover(problem, drop, strings[older ? 'remove' : 'removeRest']({ count: drop.length }))]
    }
    const ignorer = (problem: Problem) => {
      const press = el(document, 'button', { class: 'modranth-mod-problems-ignore', text: strings.ignore, attrs: { type: 'button', 'aria-label': strings.ignoreProblem({ problem: plain(problem) }) }, onClick: () => ignore(problem.keys) })
      press.disabled = isBusy()
      return press
    }
    const line = (problem: Problem, className: string, more: HTMLElement[] = []) =>
      el(document, 'div', { class: `${className} modranth-mod-problems` }, [
        el(document, 'span', { class: 'grow' }, [...sentence(problem, (title) => el(document, 'b', { class: 'modranth-strong', text: title })), ...(failed === idOf(problem) ? [` ${why}`] : [])]),
        el(document, 'div', { class: 'modranth-mod-problems-buttons' }, [
          ...fixes(problem).map((fix) => {
            fix.setAttribute('aria-description', plain(problem))
            fix.toggleAttribute('data-modranth-again', failed === idOf(problem))
            return fix
          }),
          ...more,
          ignorer(problem),
        ]),
      ])
    const showAgain = () => button(strings.showAgain, () => ignore([]), 'small')

    const fillWindow = () => {
      if (!all) return
      const focused = all.element.contains(document.activeElement)
      all.body.replaceChildren(...(problems.length ? problems.map((problem) => line(problem, 'modranth-entry')) : [el(document, 'p', { class: 'modranth-mod-problems-empty', text: strings.nothing })]))
      all.footer.replaceChildren(...(hidden.length ? [el(document, 'span', { class: 'grow', text: strings.ignored({ count: hidden.length }) }), showAgain()] : []))
      if (focused && !all.element.contains(document.activeElement)) all.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
    }
    const openAll = () => {
      all = openWindow(api, { title: strings.window, onClose: () => (all = null) })
      fillWindow()
    }

    const box = notice(api, page, 'mod-problems', {
      shown() {
        check()
        const visible = problems.length > 0 || (ignoredHere && hidden.length > 0)
        if (!visible) focusNext = false
        return visible
      },
      key: () => drawn,
      render(element) {
        const dot = el(document, 'span', { class: `modranth-dot${problems.length ? '' : ' good'}` })
        const more = hidden.length || problems.length > IN_LIST ? [button(strings.showAll, openAll, 'small')] : []
        const [first, ...others] = problems
        if (first && !others.length) {
          const only = line(first, 'modranth-line', more)
          only.prepend(dot)
          element.append(only)
        } else {
          element.append(
            el(document, 'div', { class: 'modranth-line' }, [
              dot,
              el(document, 'span', { class: 'grow modranth-strong', text: first ? strings.title({ count: problems.length }) : `${strings.nothing} ${strings.ignored({ count: hidden.length })}` }),
              ...(first ? more : [showAgain()]),
            ]),
            ...problems.slice(0, IN_LIST).map((problem) => line(problem, 'modranth-line')),
          )
        }
        if (!focusNext || !element.querySelector('button:not(:disabled)')) return
        focusNext = false
        api.after(FOCUS_MS, () => {
          const now = document.querySelector('[data-modranth-island=mod-problems-notice]')
          const next = now?.querySelector<HTMLButtonElement>('[data-modranth-again]:not(:disabled)') ?? now?.querySelector<HTMLButtonElement>('button:not(:disabled)')
          if (document.activeElement === document.body) next?.focus({ preventScroll: true })
        })
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
