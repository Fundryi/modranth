import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, loadersFor, type Item, type Target, type Version } from '../../shared/content.ts'
import { fileOf, listFilters, tagFilter } from '../../shared/filters.ts'
import { allItems, loadNeeds, type Needs } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, openWindow, type AppWindow } from '../../shared/window.ts'
import { findProblems, unmetNeeds, type Problem, type Project } from './problems.ts'
import { strings } from './strings.ts'

type Managed = { card?: { kind?: string } } | null | undefined

interface InstancePage {
  instance?: { value?: { link?: unknown; shared_instance?: { role?: string } | null; content_locked?: boolean; quarantined?: boolean } }
}

const INSTANCE = 'modrinth:InstancePageContext'
const IGNORED = 'kept.ignored'
const IN_LIST = 3

const report = { lastError: null as string | null, manager: false, problems: 0, ignored: 0 }

const nameOf = (item: Item) => item.project?.title ?? item.file_name
const sameVersion = (items: Item[]) => new Set(items.map((item) => item.version?.id)).size === 1

function versionNames(items: Item[]): string[] {
  const numbers = items.map((item) => item.version?.version_number ?? item.file_name)
  return new Set(numbers).size < numbers.length && !sameVersion(items) ? items.map((item) => item.file_name) : numbers
}

function sentence<N>(problem: Problem, name: (title: string) => N): Array<string | N> {
  if (problem.kind === 'double') {
    const versions = versionNames([problem.keep, ...problem.drop].reverse())
    const mod = name(problem.title)
    const count = versions.length
    return new Set(versions).size === 1 ? strings.doubleSameVersion.parts({ mod, count, version: versions[0] ?? '' }) : strings.double.parts({ mod, count, versions: listed(versions) })
  }
  if (problem.kind === 'conflict') return strings.conflict.parts({ mod: name(nameOf(problem.by)), other: name(nameOf(problem.other)) })
  const needed = name(problem.kind === 'missing' ? problem.project.title : nameOf(problem.item))
  const [first, ...others] = problem.by
  if (first && !others.length) return strings[problem.kind].parts({ mod: name(nameOf(first)), needed })
  const who = problem.by.some((item) => item.project_type !== 'mod') ? 'ModsAndPacks' : 'Mods'
  return strings[`${problem.kind}For${who}` as const].parts({ needed, count: problem.by.length })
}
const plain = (problem: Problem) => sentence(problem, (title) => title).join('')

const files = (problem: Problem): string[] => (problem.kind === 'off' ? [problem.item.id] : problem.kind === 'double' ? problem.drop.map((item) => item.id) : problem.kind === 'conflict' ? [problem.by.id, problem.other.id] : [])

const involved = (problem: Problem): Item[] => (problem.kind === 'missing' ? problem.by : problem.kind === 'off' ? [problem.item, ...problem.by] : problem.kind === 'double' ? [problem.keep, ...problem.drop] : [problem.by, problem.other])

const content: StrategyHooks = {
  ready(api) {
    let instance: InstancePage['instance']
    let known: Needs = { items: [], versions: new Map(), needs: new Map(), has: () => false }
    const asked = new Set<string>()
    const projects = new Map<string, Project | null>()
    let loading = 0
    let seen: Item[] | null = null
    let seenTarget = ''
    let problems: Problem[] = []
    let hidden: Problem[] = []
    let toFix = new Set<string>()
    let drawn = ''
    let ignoredHere = false
    let focusNext = false
    let all: AppWindow | null = null

    const show = (found: Problem[], ignored: Problem[]) => {
      problems = found
      hidden = ignored
      report.problems = found.length
      report.ignored = ignored.length
      const next = JSON.stringify([found.map((problem) => [plain(problem), files(problem)]), ignored.length])
      if (next === drawn) return
      drawn = next
      fillWindow()
    }
    const page = contentPage(api, {
      arrive() {
        instance = api.componentProvide<InstancePage>(INSTANCE)?.instance
        report.manager = true
      },
      leave() {
        instance = undefined
        seen = null
        toFix = new Set()
        ignoredHere = false
        focusNext = false
        report.manager = false
        show([], [])
      },
    })

    const filter = listFilters(api, page, tagFilter({ toFix: () => strings.toFix }, (item) => (toFix.has(fileOf(item)) ? ['toFix'] : [])))

    const load = async (what: string, work: () => Promise<void>) => {
      loading++
      try {
        await work()
        seen = null
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed(what, e)
      }
      loading--
      box.refresh()
    }
    const loadVersionNeeds = async (items: Item[]) => {
      const more = await loadNeeds(api, items)
      known = { ...more, versions: new Map([...known.versions, ...more.versions]), needs: new Map([...known.needs, ...more.needs]) }
      for (const item of items) if (item.version) asked.add(item.version.id)
    }
    const loadProjects = async (ids: string[], { loader, gameVersion }: Target) => {
      const query = Object.entries({ project_ids: ids.sort(), loaders: loadersFor(loader), game_versions: [gameVersion] }).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
      const versions = await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)
      const fitting = ids.filter((id) => versions.some((version) => version.project_id === id))
      const found = await api.publicApi.getMany<Project>('/v2/projects', fitting)
      for (const id of ids) projects.set(id, found.find((project) => project.id === id) ?? null)
    }

    const readable = (): { id: string; target: Target } | null => {
      const manager = page.manager()
      const id = manager?.persistKey
      const own = instance?.value
      if (!manager || !id || !own || manager.target.value.kind !== 'instance') return null
      if (own.shared_instance?.role === 'member' || own.content_locked || own.quarantined || manager.busy?.value) return null
      const managed = manager.managed?.value as Managed
      if (managed ? managed.card?.kind !== 'modpack' : own.link) return null
      return { id, target: manager.target.value }
    }
    const readIgnored = () => api.stored<Record<string, string[]>>(IGNORED) ?? {}

    const check = () => {
      const now = readable()
      const items = now && allItems(api, page)
      if (!now || !items) seen = null
      if (!now || !items || loading) return show([], [])
      const { id, target } = now
      const runsOn = `${id} ${target.loader} ${target.gameVersion}`
      if (items === seen && runsOn === seenTarget) return
      if (runsOn !== seenTarget) projects.clear()
      seen = items
      seenTarget = runsOn
      if (items.some((item) => item.installing)) return show([], [])
      const fresh = items.filter((item) => item.version && !asked.has(item.version.id))
      if (fresh.length) {
        show([], [])
        return void load('needs of the mods', () => loadVersionNeeds(fresh))
      }
      const needs = { ...known, items }
      const unknown = [...unmetNeeds(needs, target)].flatMap(([project, { off }]) => (off || projects.has(project) ? [] : [project]))
      if (unknown.length) {
        show([], [])
        return void load('missing mods', () => loadProjects(unknown, target))
      }
      const ignored = new Set(readIgnored()[id])
      const found = findProblems(needs, target, projects, (key) => ignored.has(key))
      toFix = new Set(found.flatMap(involved).map(fileOf))
      filter.refresh()
      show(
        found,
        ignored.size ? findProblems(needs, target, projects, (key) => !ignored.has(key)) : [],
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
    const turn = (items: Item[], on: boolean) => {
      focusNext = !all
      page
        .manager()
        ?.setEnabled(items, on)
        .catch((e: unknown) => api.report(`mods not turned ${on ? 'on' : 'off'} (${message(e)})`))
    }

    const fixes = (problem: Problem): HTMLElement[] => {
      if (problem.kind === 'missing') return [button(strings.show, () => api.push({ path: `/project/${problem.project.id}`, query: { i: page.manager()?.persistKey ?? '' } }), 'small')]
      if (problem.kind === 'off') return [button(strings.turnItOn, () => turn([problem.item], true), 'small')]
      if (problem.kind === 'conflict') return [problem.by, problem.other].map((item) => button(strings.turnOffMod({ mod: nameOf(item) }), () => turn([item], false), 'small'))
      const { keep, drop, older } = problem
      const label = sameVersion([keep, ...drop]) ? strings.keepOne : older ? strings.turnOffOlder({ count: drop.length }) : strings.keepVersion({ version: keep.version?.version_number ?? '' })
      return [button(label, () => turn(drop, false), 'small')]
    }
    const line = (problem: Problem, className: string, more: HTMLElement[] = []) =>
      el(document, 'div', { class: `${className} modranth-mod-problems` }, [
        el(document, 'span', { class: 'grow' }, sentence(problem, (title) => el(document, 'b', { class: 'modranth-strong', text: title }))),
        el(document, 'div', { class: 'modranth-mod-problems-buttons' }, [
          ...fixes(problem),
          ...more,
          el(document, 'button', { class: 'modranth-mod-problems-ignore', text: strings.ignore, attrs: { type: 'button', 'aria-label': strings.ignoreProblem({ problem: plain(problem) }) }, onClick: () => ignore(problem.keys) }),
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
        if (!focusNext) return
        focusNext = false
        api.after(0, () => element.querySelector('button')?.focus({ preventScroll: true }))
      },
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
