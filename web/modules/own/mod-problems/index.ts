import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentManager, type Item, type Target } from '../../shared/content.ts'
import { allItems, loadNeeds, type Needs } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, openWindow, type AppWindow } from '../../shared/window.ts'
import { findProblems, unmetNeeds, type Problem, type Project } from './problems.ts'
import { strings, type Part } from './strings.ts'

type Managed = { card?: { kind?: string } } | null | undefined

interface InstancePage {
  instance?: { value?: { link?: unknown; shared_instance?: { role?: string } | null; content_locked?: boolean; quarantined?: boolean } }
}

const INSTANCE = 'modrinth:InstancePageContext'
const IGNORED = 'kept.ignored'
const IN_LIST = 3

const report = { lastError: null as string | null, manager: false, problems: 0, ignored: 0 }

const nameOf = (item: Item) => item.project?.title ?? item.file_name
const text = (parts: Part[]) => parts.map((part) => (typeof part === 'string' ? part : part.name)).join('')
const same = (a: Item[], b: Item[] | null) => a.length === b?.length && a.every((item, i) => item === b[i])
const sameVersion = (items: Item[]) => new Set(items.map((item) => item.version?.id)).size === 1

function versionNames(items: Item[]): string[] {
  const numbers = items.map((item) => item.version?.version_number ?? item.file_name)
  return new Set(numbers).size < numbers.length && !sameVersion(items) ? items.map((item) => item.file_name) : numbers
}

function words(problem: Problem): Part[] {
  if (problem.kind === 'double') return strings.double(problem.title, versionNames([problem.keep, ...problem.drop].reverse()))
  if (problem.kind === 'conflict') return strings.conflict(nameOf(problem.by), nameOf(problem.other))
  const needed = problem.kind === 'missing' ? problem.project.title : nameOf(problem.item)
  const [first, ...others] = problem.by
  if (first && !others.length) return strings[problem.kind](nameOf(first), needed)
  const packs = problem.by.some((item) => item.project_type !== 'mod')
  return strings[problem.kind === 'missing' ? 'missingFor' : 'offFor'](needed, problem.by.length, packs)
}

const files = (problem: Problem): string[] => (problem.kind === 'off' ? [problem.item.id] : problem.kind === 'double' ? problem.drop.map((item) => item.id) : problem.kind === 'conflict' ? [problem.by.id, problem.other.id] : [])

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
    let drawn = ''
    let ignoredHere = false
    let focusNext = false
    let all: AppWindow | null = null

    const show = (found: Problem[], ignored: Problem[]) => {
      problems = found
      hidden = ignored
      report.problems = found.length
      report.ignored = ignored.length
    }
    const page = contentPage(api, {
      arrive() {
        instance = api.componentProvide<InstancePage>(INSTANCE)?.instance
        report.manager = true
      },
      leave() {
        instance = undefined
        seen = null
        ignoredHere = false
        focusNext = false
        report.manager = false
        show([], [])
      },
    })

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
    const loadProjects = async (ids: string[]) => {
      const found = await api.publicApi.getMany<Project>('/v2/projects', ids)
      for (const id of ids) projects.set(id, found.find((project) => project.id === id && Array.isArray(project.loaders) && Array.isArray(project.game_versions)) ?? null)
    }

    const readable = (): { id: string; items: Item[]; target: Target } | null => {
      const manager = page.manager()
      const id = manager?.persistKey
      const own = instance?.value
      if (!manager || !id || !own || manager.target.value.kind !== 'instance') return null
      if (own.shared_instance?.role === 'member' || own.content_locked || own.quarantined || manager.busy?.value) return null
      const managed = manager.managed?.value as Managed
      if (managed ? managed.card?.kind !== 'modpack' : own.link) return null
      const items = allItems(api, page)
      return items && !items.some((item) => item.installing) ? { id, items, target: manager.target.value } : null
    }
    const readIgnored = () => api.stored<Record<string, string[]>>(IGNORED) ?? {}

    const check = () => {
      const now = readable()
      if (!now) seen = null
      if (!now || loading) return show([], [])
      const { id, items, target } = now
      const runsOn = `${id} ${target.loader} ${target.gameVersion}`
      if (same(items, seen) && runsOn === seenTarget) return
      seen = items
      seenTarget = runsOn
      show([], [])
      const fresh = items.filter((item) => item.version && !asked.has(item.version.id))
      if (fresh.length) return void load('needs of the mods', () => loadVersionNeeds(fresh))
      const needs = { ...known, items }
      const unknown = [...unmetNeeds(needs, target)].flatMap(([project, { off }]) => (off || projects.has(project) ? [] : [project]))
      if (unknown.length) return void load('missing mods', () => loadProjects(unknown))
      const ignored = new Set(readIgnored()[id])
      show(
        findProblems(needs, target, projects, (key) => ignored.has(key)),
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
      if (problem.kind === 'off') return [button(strings.turnOn, () => turn([problem.item], true), 'small')]
      if (problem.kind === 'conflict') return [problem.by, problem.other].map((item) => button(strings.turnOff(nameOf(item)), () => turn([item], false), 'small'))
      const { keep, drop, older } = problem
      const label = sameVersion([keep, ...drop]) ? strings.keepOne : older ? strings.turnOffOlder(drop.length) : strings.keep(keep.version?.version_number ?? '')
      return [button(label, () => turn(drop, false), 'small')]
    }
    const line = (problem: Problem, className: string) => {
      const parts = words(problem)
      return el(document, 'div', { class: `${className} modranth-mod-problems` }, [
        el(document, 'span', { class: 'grow' }, parts.map((part) => (typeof part === 'string' ? part : el(document, 'b', { class: 'modranth-strong', text: part.name })))),
        el(document, 'div', { class: 'modranth-mod-problems-buttons' }, [
          ...fixes(problem),
          el(document, 'button', { class: 'modranth-mod-problems-ignore', text: strings.ignore, attrs: { type: 'button', 'aria-label': strings.ignoreWhat(text(parts)) }, onClick: () => ignore(problem.keys) }),
        ]),
      ])
    }
    const showAgain = () => button(strings.showAgain, () => ignore([]), 'small')

    const fillWindow = () => {
      if (!all) return
      const focused = all.element.contains(document.activeElement)
      all.body.replaceChildren(...(problems.length ? problems.map((problem) => line(problem, 'modranth-entry')) : [el(document, 'p', { class: 'modranth-mod-problems-empty', text: strings.nothing })]))
      all.footer.replaceChildren(...(hidden.length ? [el(document, 'span', { class: 'grow', text: strings.ignored(hidden.length) }), showAgain()] : []))
      if (focused && !all.element.contains(document.activeElement)) all.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
    }
    const openAll = () => {
      all = openWindow(api, { title: strings.window, onClose: () => (all = null) })
      fillWindow()
    }

    const box = notice(api, page, 'mod-problems', {
      shown() {
        check()
        const next = JSON.stringify([problems.map((problem) => [text(words(problem)), files(problem)]), hidden.length])
        if (next !== drawn) {
          drawn = next
          fillWindow()
        }
        const visible = problems.length > 0 || (ignoredHere && hidden.length > 0)
        if (!visible) focusNext = false
        return visible
      },
      key: () => drawn,
      render(element) {
        const buttons = problems.length > IN_LIST || (problems.length && hidden.length) ? [button(strings.showAll, openAll, 'small')] : problems.length ? [] : [showAgain()]
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: `modranth-dot${problems.length ? '' : ' good'}` }),
            el(document, 'span', { class: 'grow modranth-strong', text: problems.length ? strings.title(problems.length) : `${strings.nothing} ${strings.ignored(hidden.length)}` }),
            ...buttons,
          ]),
          ...problems.slice(0, IN_LIST).map((problem) => line(problem, 'modranth-line')),
        )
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
