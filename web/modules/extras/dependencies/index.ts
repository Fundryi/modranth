import type { AppRoute, Island, ModuleCode, ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { fetchDirectDependencies, fetchProjects, typeWords } from './data.ts'
import type { Dependency, Instance, Page, Project } from './data.ts'
import { fetchDependents } from './dependents.ts'
import type { Dependents } from './dependents.ts'
import { createDialog } from './dialog.ts'
import type { Dialog } from './dialog.ts'
import { avatar, button, h, icon } from './dom.ts'
import { fadeAway, lessMotion } from '../../shared/motion.ts'
import { link } from '../../shared/project-tab.ts'
import { strings } from './strings.ts'
import { resolveTree } from './tree.ts'

const TARGET = '#sidebar-teleport-target'
const SECTION = '.project-sidebar-section,.project-sidebar-section-legacy'
const SHORT_LIST = 5
const LONGEST_WAIT_MS = 3000
const INSTANCES = ['instances', 'list']

interface ModalBehavior {
  noblur?: { value?: boolean }
}

interface Card {
  key: string
  root: Project
  dependencies: Dependency[]
  projects: Map<string, Project>
  dependents: Dependents | null
  expanded: boolean
}

let facts: () => Record<string, unknown> = () => ({})

const projectOf = ({ path, params }: AppRoute) => (/^\/project\/[^/]+/.test(path) && params.id) || null

function instanceOf(app: ReadyApi, { query: { i, sid } }: AppRoute): Instance | null | undefined {
  if (typeof i !== 'string' || sid) return null
  const all = app.contentQuery<Instance[]>(INSTANCES)
  if (!Array.isArray(all)) return undefined
  const found = all.find(({ id }) => id === i)
  return typeof found?.game_version === 'string' && typeof found.loader === 'string' ? found : null
}

const appSections = () => [...(document.querySelector(TARGET)?.children ?? [])].filter((e) => e.matches(SECTION) && !e.hasAttribute('data-modranth-island'))

function findSection(app: ReadyApi): Element | null {
  const sections = appSections()
  const titles = ['project.about.compatibility.title', 'project.about.compatibility.game-versions'].map(app.t)
  return sections.find((e) => titles.includes(e.querySelector('h2,h3')?.textContent?.trim() ?? '')) ?? sections.at(-1) ?? null
}

function sectionLook() {
  const heading = appSections().flatMap((e) => e.querySelector(':scope>h2,:scope>h3') ?? [])[0]
  const section = heading?.parentElement ?? appSections()[0]
  return {
    section: [...(section?.classList ?? [])].join(' '),
    tag: heading?.localName === 'h3' ? ('h3' as const) : ('h2' as const),
    heading: heading?.className ?? 'm-0 text-lg font-semibold leading-none text-contrast',
    body: `flex flex-col gap-3 font-semibold${section?.matches('.project-sidebar-section') ? ' text-sm' : ''}`,
  }
}

function nextOfApp(section: Element): Node | null {
  let next = section.nextSibling
  while (next instanceof Element && next.hasAttribute('data-modranth-island')) next = next.nextSibling
  return next
}

function start(app: ReadyApi): void {
  const api = app.publicApi
  const behavior = app.rootProvide<ModalBehavior>('modrinth:modalBehavior')
  let key: string | null = null
  let card: Card | null = null
  let dialog: Dialog | null = null
  let dialogOpen = false
  let dialogLeaving = false
  let dialogElement: HTMLElement | null = null
  let stopLeaving = () => {}
  let lastError: string | null = null
  let cardIsland: Island | null = null

  const fail = (what: string, e: unknown) => {
    lastError = `${what} not loaded (${message(e)})`
    app.loadFailed(what, e)
  }
  const openProject = (project: Project) => app.push({ path: `/project/${encodeURIComponent(project.slug ?? project.id)}` })

  const dialogIsland = app.island({
    id: 'dependencies-dialog',
    place: () => (dialogOpen || dialogLeaving ? { parent: document.body } : null),
    render(element, onUnmount) {
      const { root, dependencies } = card!
      const opened = createDialog(element, {
        blur: !behavior?.noblur?.value,
        load: (alive) => resolveTree(api, root, dependencies, alive),
        close: () => closeDialog(true),
        open(node) {
          closeDialog(false)
          if (node.project) openProject(node.project)
        },
        report: fail,
      })
      dialog = opened
      dialogElement = element
      queueMicrotask(() => {
        if (dialog === opened) opened.start()
      })
      onUnmount(() => {
        if (dialog !== opened) return
        opened.destroy()
        dialog = null
      })
    },
  })
  const closeDialog = (returnFocus: boolean) => {
    if (!dialogOpen || !dialog || !dialogElement) return
    const closing = dialog
    closing.destroy()
    dialog = null
    dialogOpen = false
    if (returnFocus) document.querySelector<HTMLElement>('.modranth-dependencies-explore')?.focus({ preventScroll: true })
    dialogLeaving = true
    if (!lessMotion()) closing.parts[1]?.animate({ scale: ['1', '0.97'] }, { duration: 200, easing: 'ease-in-out' })
    stopLeaving = fadeAway(app, dialogElement, closing.parts, () => {
      dialogLeaving = false
      dialogElement = null
      dialogIsland.refresh()
    })
  }
  const openDialog = () => {
    if (dialogOpen) return
    stopLeaving()
    dialogLeaving = false
    dialogOpen = true
    dialogIsland.refresh()
    if (!dialog) dialogOpen = false
  }

  const row = (dependency: Dependency, projects: Map<string, Project>) => {
    const project = projects.get(dependency.projectId ?? '')
    const name = project?.title ?? dependency.fileName ?? strings.unknownProject
    const type = h('span', { class: `text-sm font-normal ${dependency.type === 'incompatible' ? 'text-red' : 'text-secondary'}` }, typeWords(dependency))
    const parts = [avatar(project?.icon_url, 32), h('div', { class: 'flex min-w-0 flex-col' }, h('span', { class: 'truncate group-hover:underline', title: name }, name), type)]
    const layout = 'flex gap-2 items-center w-fit max-w-full text-primary leading-[1.2]'
    if (!project) return h('div', { class: layout }, ...parts)
    return h(
      'a',
      {
        href: `/project/${encodeURIComponent(project.slug ?? project.id)}`,
        class: `${layout} group`,
        click(event) {
          event.preventDefault()
          openProject(project)
        },
      },
      ...parts,
    )
  }

  const dependentsLine = ({ count, fitting, target }: Dependents) => {
    const line = h('a', { class: 'w-fit max-w-full text-sm font-medium leading-[1.3] text-secondary hover:text-contrast hover:underline' }, (fitting ? strings.fittingBuildOnThis : strings.buildOnThis)({ count }))
    link(app, line, target)
    return line
  }

  const toggleList = async (shown: Card, control: HTMLButtonElement) => {
    if (!shown.expanded) {
      control.disabled = true
      try {
        const rest = shown.dependencies.slice(SHORT_LIST)
        shown.projects = new Map([...shown.projects, ...(await fetchProjects(api, rest))])
      } catch (e) {
        fail('rest of the dependency list', e)
        control.disabled = false
        return
      }
    }
    shown.expanded = !shown.expanded
    if (shown !== card) return
    cardIsland?.refresh()
    document.querySelector<HTMLElement>('.modranth-dependencies-toggle')?.focus({ preventScroll: true })
  }

  cardIsland = app.island({
    id: 'dependencies-card',
    place() {
      if (!card || card.key !== key) return null
      const section = findSection(app)
      return section?.parentElement ? { parent: section.parentElement, before: nextOfApp(section) } : { missing: 'no project sidebar section found' }
    },
    key: () => `${key} ${JSON.stringify(sectionLook())}`,
    render(element) {
      const shown = card!
      const look = sectionLook()
      element.className = `${look.section} modranth-dependencies-card`
      const visible = shown.expanded ? shown.dependencies : shown.dependencies.slice(0, SHORT_LIST)
      const controls: HTMLButtonElement[] = []
      if (shown.dependencies.some((d) => d.type !== 'incompatible')) {
        const explore = button(strings.explore, openDialog, icon('graph'))
        explore.classList.add('modranth-dependencies-explore')
        explore.setAttribute('aria-haspopup', 'dialog')
        controls.push(explore)
      }
      if (shown.dependencies.length > SHORT_LIST) {
        const toggle = button(shown.expanded ? strings.showLess : strings.showAll({ count: shown.dependencies.length }), () => void toggleList(shown, toggle))
        toggle.classList.add('modranth-dependencies-toggle')
        toggle.setAttribute('aria-expanded', String(shown.expanded))
        controls.push(toggle)
      }
      element.append(
        h(look.tag, { class: look.heading }, strings.title),
        ...(visible.length ? [h('div', { class: look.body }, ...visible.map((d) => row(d, shown.projects)))] : []),
        ...(controls.length ? [h('div', { class: 'flex flex-wrap gap-2' }, ...controls)] : []),
        ...(shown.dependents ? [dependentsLine(shown.dependents)] : []),
      )
    },
  })

  let turn = 0
  const load = async (route: AppRoute) => {
    const name = projectOf(route)
    const instance = name ? instanceOf(app, route) : null
    const version = route.params.version ?? null
    const next = name && instance !== undefined ? JSON.stringify([name, version, instance && [instance.id, instance.loader, instance.game_version]]) : null
    if (next === key) return
    const mine = ++turn
    closeDialog(false)
    key = next
    card = null
    cardIsland?.refresh()
    if (!name || !next || instance === undefined) return
    try {
      const page = await api.get<Page & { name: string; icon_url: string | null }>(`/v3/project/${encodeURIComponent(name)}`)
      if (typeof page.id !== 'string' || !Array.isArray(page.project_types)) throw new Error('project without id or types')
      if (mine !== turn) return
      const [[dependencies, projects], dependents] = await Promise.all([
        fetchDirectDependencies(app, page, version, instance).then(async (found) => [found, await fetchProjects(api, found.slice(0, SHORT_LIST))] as const),
        Promise.race([
          fetchDependents(app, page, instance).catch((e: unknown) => {
            if (mine === turn) fail('number of mods that build on this', e)
            return null
          }),
          new Promise<null>((resolve) => app.after(LONGEST_WAIT_MS, () => resolve(null))),
        ]),
      ])
      if (mine !== turn || (!dependencies.length && !dependents)) return
      card = { key: next, root: { id: page.id, slug: null, title: page.name, icon_url: page.icon_url, versions: [] }, dependencies, projects, dependents, expanded: false }
      cardIsland?.refresh()
    } catch (e) {
      if (mine === turn) fail('dependencies', e)
    }
  }

  app.onRoute((route) => {
    closeDialog(false)
    void load(route)
  })
  app.onDispose(() => {
    turn++
    key = null
  })
  app.onQueryChange(INSTANCES, () => void load(app.route()))
  void load(app.route())

  facts = () => ({
    cards: document.querySelectorAll('[data-modranth-island="dependencies-card"]').length,
    dependencies: card?.dependencies.length ?? 0,
    dependents: card?.dependents?.count ?? 0,
    expanded: card?.expanded ?? false,
    dialog: dialog?.facts() ?? null,
    lastError,
  })
}

const code: ModuleCode = {
  'sidebar-card': {
    ready: start,
    snapshot: () => facts(),
  },
}

export default code
