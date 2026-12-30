import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, loadersFor, loadVersions, type ContentManager, type Item, type Version } from '../../shared/content.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { tool } from '../../shared/places.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { compareEntries, newerVersions, newestBefore, stateOf, type Entry, type GameVersion, type State, type Support } from './ready.ts'
import { strings } from './strings.ts'

interface Project extends Support {
  id: string
}

interface Line extends Entry {
  name: string
  installed: string
  row: HTMLElement
  next: HTMLElement
  status: HTMLElement
  state: State
}

type Named = Item & { embedded_metadata?: { name?: string | null; version?: string | null } | null }

const CHECKED = ['mod', 'datapack']
const MAX_PROJECTS = 100
const OLDER_VERSIONS = 3
const UP: Shape[] = [['path', { d: 'M12 19V5M5 12l7-7 7 7' }]]

const report = { lastError: null as string | null }

const hasLists = (entry: Support): boolean => Array.isArray(entry.game_versions) && Array.isArray(entry.loaders)

function createLine(item: Named, loader: string): Line {
  const name = item.project?.title ?? item.embedded_metadata?.name ?? item.file_name.replace(/\.disabled$/, '')
  const now = item.version?.version_number ?? item.embedded_metadata?.version ?? ''
  const next = el(document, 'span', { class: 'modranth-cut' })
  const status = el(document, 'span', { class: 'modranth-status' })
  const row = el(document, 'li', { class: 'modranth-entry' }, [
    entryIcon(item.project?.icon_url),
    el(document, 'span', { class: 'modranth-ready-name' }, [
      el(document, 'span', { class: 'modranth-strong modranth-cut', text: name, attrs: { title: name } }),
      ...(item.enabled ? [] : [el(document, 'span', { class: 'modranth-tag', text: words.disabled })]),
    ]),
    el(document, 'span', { class: 'modranth-cut', text: now, attrs: { title: now } }),
    next,
    status,
  ])
  return { type: item.project_type, project: item.project?.id ?? null, loaders: loadersFor(loader, item.project_type), name, installed: item.version?.id ?? '', row, next, status, state: { kind: 'looking' } }
}

function drawLine({ state, next, status }: Line, looking: boolean): void {
  const label = state.kind === 'ready' ? strings.ready : state.kind === 'looking' ? (looking ? strings.wait : strings.notChecked) : state.label
  const version = state.kind === 'ready' ? (state.version ?? strings.same) : ''
  if (status.textContent !== label) {
    status.textContent = label
    status.className = `modranth-status${state.kind === 'ready' ? ' good' : state.kind === 'notYet' ? ' warn' : ''}`
  }
  if (next.textContent !== version) {
    next.textContent = version
    next.title = version
    next.classList.toggle('modranth-strong', state.kind === 'ready' && state.version !== null)
  }
}

const content: StrategyHooks = {
  ready(api) {
    const page = contentPage(api)
    let listed: GameVersion[] | null = null
    let from = ''
    let choices: string[] = []

    const newer = (manager: ContentManager): string[] => {
      const all = api.rootProvide<{ gameVersions?: { value?: GameVersion[] } }>('modrinth:tags')?.gameVersions?.value
      if (!Array.isArray(all)) return []
      const { gameVersion } = manager.target.value
      if (all !== listed || gameVersion !== from) {
        listed = all
        from = gameVersion
        choices = newerVersions(all, gameVersion)
      }
      return choices
    }

    const show = () => {
      const manager = page.manager()
      const versions = manager ? newer(manager) : []
      const newest = versions[0]
      if (!manager || !newest) return
      const { gameVersion, loader } = manager.target.value
      const order = (listed ?? []).map((entry) => entry.version)
      const lines = page.items().filter((item) => CHECKED.includes(item.project_type) && !item.installing).map((item) => createLine(item, loader))
      const managed = manager.managed?.value as { card?: { kind?: string } } | null | undefined
      const instance = api.componentProvide<{ openSettings?(tab: number): void }>('modrinth:InstancePageContext')

      let target = newest
      let open = true
      let looking = false
      let failed = false
      let installed: Map<string, Version> | null = null
      let projects: Map<string, Project> | null = null
      const found = new Map<string, Version[]>()
      const asked = new Set<string>()
      const askedKey = (line: Line) => `${target} ${line.project} ${line.loaders}`

      const select = el(document, 'select', { class: 'modranth-ready-select', attrs: { id: 'modranth-ready-version' } }, versions.map((version) => el(document, 'option', { text: version, attrs: { value: version } })))
      const counts = el(document, 'span', { class: 'modranth-ready-counts', attrs: { role: 'status' } })
      const bar = el(document, 'div', { class: 'modranth-ready-bar', attrs: { 'aria-hidden': 'true' } })
      const problem = el(document, 'span', { class: 'grow', attrs: { role: 'alert' } })
      const trouble = el(document, 'div', { class: 'modranth-line' }, [el(document, 'span', { class: 'modranth-dot bad' }), problem, button(strings.again, () => void look(), 'small')])
      const list = el(document, 'ul', { class: 'modranth-ready-list', attrs: { tabindex: '0', 'aria-label': strings.list } })

      const judge = (line: Line): State =>
        line.project && (!installed || !projects)
          ? { kind: 'looking' }
          : stateOf(line, target, { order, installed: installed?.get(line.installed), project: projects?.get(line.project ?? ''), found: found.get(line.project ?? '') ?? [], asked: asked.has(askedKey(line)) })

      const draw = (sort = false) => {
        if (!open) return
        const count: Record<State['kind'], number> = { ready: 0, notYet: 0, unknown: 0, looking: 0 }
        for (const line of lines) {
          line.state = judge(line)
          count[line.state.kind]++
          drawLine(line, looking)
        }
        if (sort) list.replaceChildren(...lines.sort(compareEntries).map((line) => line.row))
        const tag = (kind: string, amount: number, text: string) => (amount ? [el(document, 'span', { class: `modranth-tag ${kind}`, text })] : [])
        counts.setAttribute('aria-busy', String(looking))
        counts.replaceChildren(
          ...(looking && count.looking ? [strings.looking({ done: lines.length - count.looking, all: lines.length })] : []),
          ...tag('good', count.ready, strings.readyCount({ count: count.ready })),
          ...tag('warn', count.notYet, strings.notYetCount({ count: count.notYet })),
          ...tag('', count.unknown, strings.unknownCount({ count: count.unknown })),
        )
        const part = (kind: string, amount: number) => {
          const element = el(document, 'span', { class: kind })
          element.style.flexGrow = String(amount)
          return element
        }
        bar.replaceChildren(part('good', count.ready), part('warn', count.notYet), part('rest', count.unknown + count.looking))
        trouble.hidden = looking || !failed || !count.looking
        problem.textContent = trouble.hidden ? '' : strings.failed({ count: count.looking })
      }

      const ask = async (part: Line[], wanted: string[]) => {
        const keys = part.map(askedKey)
        const lists = { project_ids: [...new Set(part.map((line) => line.project))].sort(), loaders: part[0]?.loaders, game_versions: wanted }
        const query = Object.entries(lists).map(([name, list]) => `${name}=${encodeURIComponent(JSON.stringify(list))}`)
        const answer = await api.publicApi.get<Version[]>(`/v2/versions?${query.join('&')}&include_changelog=false`)
        for (const version of answer.filter(hasLists)) {
          const known = found.get(version.project_id)
          if (known) known.push(version)
          else found.set(version.project_id, [version])
        }
        for (const key of keys) asked.add(key)
        draw()
      }
      const askAll = async (): Promise<boolean> => {
        const groups = new Map<string, { lines: Line[]; wanted: Set<string> }>()
        for (const line of lines) {
          const project = line.state.kind === 'looking' && projects?.get(line.project ?? '')
          const version = project && (project.game_versions.includes(target) ? target : newestBefore(target, order, project))
          if (!version) continue
          const key = `${line.loaders} ${version === target}`
          const group = groups.get(key) ?? { lines: [], wanted: new Set() }
          groups.set(key, group)
          group.lines.push(line)
          group.wanted.add(version)
        }
        const parts = [...groups.values()].flatMap((group) => Array.from({ length: Math.ceil(group.lines.length / MAX_PROJECTS) }, (_, i) => ask(group.lines.slice(i * MAX_PROJECTS, (i + 1) * MAX_PROJECTS), order.filter((version) => group.wanted.has(version)).slice(0, OLDER_VERSIONS))))
        await Promise.all(parts)
        return parts.length > 0
      }
      const loadInstalled = async () => {
        installed ??= await loadVersions(api, lines.flatMap((line) => line.installed || []))
      }
      const loadProjects = async () => {
        projects ??= new Map((await api.publicApi.getMany<Project>('/v2/projects', lines.flatMap((line) => line.project ?? []).sort())).filter(hasLists).map((project) => [project.id, project]))
      }
      const look = async () => {
        if (looking) return
        looking = true
        failed = false
        draw()
        try {
          await Promise.all([loadInstalled(), loadProjects()])
          do draw(true)
          while (open && (await askAll()))
        } catch (e) {
          failed = true
          report.lastError = message(e)
          api.loadFailed('versions for a newer Minecraft', e)
        }
        looking = false
        draw(true)
      }
      select.addEventListener('change', () => {
        target = select.value
        draw(true)
        void look()
      })

      const pick = el(document, 'span', { class: 'modranth-ready-pick' }, [select, icon(document, 16, CHEVRON_DOWN)])
      const around = strings.fromVersionTo.parts({ version: gameVersion, choice: pick })
      const label = (parts: Array<string | Node>) => {
        const text = parts.join('').trim()
        return text ? [el(document, 'label', { text, attrs: { for: select.id } })] : []
      }

      const app = openWindow(api, {
        title: strings.title,
        wide: true,
        onClose() {
          open = false
        },
      })
      app.body.classList.add('modranth-ready-body')
      app.body.append(
        el(document, 'div', { class: 'modranth-ready-head' }, [
          el(document, 'div', { class: 'modranth-line' }, [...label(around.slice(0, around.indexOf(pick))), pick, ...label(around.slice(around.indexOf(pick) + 1)), counts]),
          bar,
          trouble,
          ...(managed ? [el(document, 'div', { text: managed.card?.kind === 'modpack' ? strings.packDecides : strings.ownerDecides })] : []),
        ]),
        lines.length ? list : el(document, 'div', { class: 'modranth-ready-empty', text: strings.empty }),
      )
      app.footer.append(
        el(document, 'div', { class: 'grow modranth-ready-note' }, [el(document, 'div', { text: strings.onlyLooks }), el(document, 'div', { text: strings.packs })]),
        button(words.close, app.close),
      )
      if (typeof instance?.openSettings === 'function') {
        const openVersionSetting = () => {
          app.close()
          instance.openSettings?.(1)
        }
        app.footer.append(button(strings.setting, openVersionSetting, 'main'))
      }
      void look()
    }

    tool(api, page, 'pack-ready', {
      label: () => strings.tool,
      tip: () => strings.toolTip,
      shapes: UP,
      shown() {
        const manager = page.manager()
        return manager?.target.value.kind === 'instance' && newer(manager).length > 0
      },
      onClick: show,
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
