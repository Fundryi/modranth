import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { strings } from './strings.ts'
import { misfit, type Misfit, type Support, type Target } from './support.ts'

interface Item {
  id: string
  project_type: string
  enabled: boolean
  installing?: boolean
  project?: { id: string }
  version?: { id: string }
  synced_pack?: unknown
}

interface Selection {
  id: string
  projectId: string
  version: { id: string }
}

interface UpdateRow {
  row: Element
  title: HTMLElement
  item: Item
  target: Target
}

interface ContentManager {
  items: { value: Item[] }
  target: { value: Target }
  persistKey?: string
  setEnabled(items: Item[], enabled: boolean): Promise<void>
  applyUpdates?(selections: Selection[], ...rest: unknown[]): Promise<void>
}

const MANAGER = 'modrinth:contentManagerContext'
const VERSIONS = '/v2/versions?include_changelog=false'
const ROWS = '[data-content-card-item]'
const UPDATES = '.update-all-modal'
const BREAKS_BETWEEN_VERSIONS = ['mod', 'datapack']
const TAG = 'modranth-version-check-tag'

const report = { lastError: null as string | null, manager: false, marked: 0 }

const usable = (found: ContentManager | undefined): found is ContentManager => Array.isArray(found?.items?.value) && typeof found.target?.value?.gameVersion === 'string' && typeof found.setEnabled === 'function'

const content: StrategyHooks = {
  ready(api) {
    const supported = new Map<string, Support | null>()
    const turnsOn = new Set<string>()
    const waiting = new Map<string, Map<string, string>>()
    let manager: ContentManager | null = null
    let release = () => {}
    let windowOpen = false
    let indexed: Item[] | null = null
    let byId = new Map<string, Item>()
    let updateRows: UpdateRow[] = []

    const canTurnOn = (item: Item) => !item.enabled && !item.synced_pack

    const attach = (found: ContentManager) => {
      const real = found.applyUpdates
      if (!real) return
      const own = (selections: Selection[], ...rest: unknown[]) => {
        const chosen = selections.filter((selection) => turnsOn.has(selection.id))
        if (found.persistKey && chosen.length) waiting.set(found.persistKey, new Map([...(waiting.get(found.persistKey) ?? []), ...chosen.map((selection): [string, string] => [selection.projectId, selection.version.id])]))
        return real(selections, ...rest)
      }
      found.applyUpdates = own
      release = () => {
        if (found.applyUpdates === own) found.applyUpdates = real
        release = () => {}
      }
    }
    const forget = () => {
      release()
      manager = null
      indexed = null
      byId = new Map()
      report.manager = false
      report.marked = 0
    }
    const current = (): ContentManager | null => {
      if (!document.querySelector(ROWS)) {
        if (manager) forget()
        return null
      }
      if (manager) return manager
      const found = api.componentProvide<ContentManager>(MANAGER)
      if (!usable(found)) return null
      manager = found
      report.manager = true
      attach(found)
      return found
    }

    const load = async (ids: string[]) => {
      for (const id of ids) supported.set(id, null)
      try {
        for (const version of await api.publicApi.getMany<Support & { id: string }>(VERSIONS, ids)) {
          if (Array.isArray(version.game_versions) && Array.isArray(version.loaders)) supported.set(version.id, version)
        }
        marks.refresh()
        updateMarks.refresh()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('supported versions', e)
      }
    }
    const index = (items: Item[]) => {
      if (items === indexed) return
      indexed = items
      byId = new Map(items.map((item) => [item.id, item]))
      const unknown = items.flatMap((item) => (item.version && BREAKS_BETWEEN_VERSIONS.includes(item.project_type) && !supported.has(item.version.id) ? [item.version.id] : []))
      if (unknown.length) void load(unknown)
    }
    const gap = (item: Item, target: Target): Misfit | null => {
      const support = item.version && BREAKS_BETWEEN_VERSIONS.includes(item.project_type) && supported.get(item.version.id)
      return support ? misfit(support, target, item.project_type) : null
    }

    const marks = api.islands({
      id: 'version-check-mark',
      places() {
        const page = current()
        if (!page) return []
        index(page.items.value)
        const places = [...document.querySelectorAll<HTMLElement>(ROWS)].flatMap((row) => {
          const item = byId.get(row.dataset.contentCardItem ?? '')
          const found = item && gap(item, page.target.value)
          const title = found && row.querySelector('a[href*="/project/"]')
          return found && title?.parentElement ? [{ parent: title.parentElement, before: title.nextSibling, key: found.why, found }] : []
        })
        report.marked = places.length
        return places
      },
      render(element, { found }, onUnmount) {
        element.className = `${TAG} old`
        element.textContent = found.label
        api.tooltip(element, found.why, onUnmount)
      },
    })

    const readUpdateRows = (): UpdateRow[] => {
      const updates = document.querySelector(UPDATES)
      const page = updates && current()
      if (!page) return []
      index(page.items.value)
      return [...updates.querySelectorAll<HTMLElement>('tr [data-changelog-id]')].flatMap((title) => {
        const row = title.closest('tr')
        const item = byId.get(title.dataset.changelogId ?? '')
        return row && item ? [{ row, title, item, target: page.target.value }] : []
      })
    }
    api.onDomChange(() => {
      updateRows = readUpdateRows()
    })
    const redraw = () => {
      states.refresh()
      all.refresh()
    }
    const states = api.islands({
      id: 'version-check-state',
      places: () =>
        updateRows.flatMap(({ title, item }) =>
          title.parentElement && canTurnOn(item) ? [{ parent: title.parentElement, before: title.nextSibling, key: `${item.id} ${turnsOn.has(item.id)}`, id: item.id }] : [],
        ),
      render(element, { id }, onUnmount) {
        const on = turnsOn.has(id)
        const button = el(document, 'button', { class: `${TAG} ${on ? 'on' : 'off'}`, text: on ? strings.turnsOn : strings.disabled, attrs: { type: 'button', 'aria-pressed': String(on) } })
        button.addEventListener('click', (event) => {
          event.stopPropagation()
          if (on) turnsOn.delete(id)
          else turnsOn.add(id)
          redraw()
        })
        element.className = `modranth-version-check-state${on ? ' on' : ''}`
        element.append(button)
        api.tooltip(button, on ? strings.turnsOnWhy : strings.disabledWhy, onUnmount)
      },
    })
    const updateMarks = api.islands({
      id: 'version-check-update',
      places: () =>
        updateRows.flatMap(({ row, item, target }) => {
          const found = gap(item, target)
          const versions = found && row.querySelector('td>div')
          return found && versions ? [{ parent: versions, before: null, key: found.why, why: strings.supportsWhy(found.label, target.gameVersion), runs: target.gameVersion }] : []
        }),
      render(element, { why, runs }, onUnmount) {
        element.className = `${TAG} new`
        element.textContent = strings.supports(runs)
        api.tooltip(element, why, onUnmount)
      },
    })

    const disabledIds = () => updateRows.flatMap(({ item }) => (canTurnOn(item) ? [item.id] : []))
    const all = api.island({
      id: 'version-check-all',
      key: () => disabledIds().map((id) => `${id} ${turnsOn.has(id)}`).join('|'),
      place() {
        const footer = disabledIds().length ? document.querySelector(`${UPDATES}>[data-modal-content]>.border-t`) : null
        return footer?.parentElement ? { parent: footer.parentElement, before: footer } : null
      },
      render(element) {
        const ids = disabledIds()
        const on = ids.every((id) => turnsOn.has(id))
        const knob = el(document, 'span')
        const button = el(document, 'button', { class: 'modranth-version-check-switch', attrs: { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-labelledby': 'modranth-version-check-label' } }, [knob])
        const label = el(document, 'span', { text: strings.turnOnAll(ids.length), attrs: { id: 'modranth-version-check-label' } })
        element.className = 'modranth-version-check-all'
        element.append(button, label)
        element.addEventListener('click', () => {
          for (const id of ids) {
            if (on) turnsOn.delete(id)
            else turnsOn.add(id)
          }
          api.remember('turnOn', !on)
          redraw()
        })
      },
    })

    const finish = () => {
      const page = waiting.size ? current() : null
      const chosen = page?.persistKey ? waiting.get(page.persistKey) : undefined
      if (!page || !chosen) return
      const updated = page.items.value.filter((item) => item.project && item.version && !item.installing && chosen.get(item.project.id) === item.version.id)
      for (const item of updated) if (item.project) chosen.delete(item.project.id)
      if (!chosen.size && page.persistKey) waiting.delete(page.persistKey)
      const off = updated.filter(canTurnOn)
      if (off.length) page.setEnabled(off, true).catch((e: unknown) => api.report(`updated projects not turned on (${message(e)})`))
    }
    api.onDomChange(() => {
      const open = updateRows.length > 0
      if (open && !windowOpen && api.remembered('turnOn')) for (const id of disabledIds()) turnsOn.add(id)
      if (!open && windowOpen) turnsOn.clear()
      if (open !== windowOpen) {
        windowOpen = open
        redraw()
      }
      finish()
    })
    api.onRoute(() => {
      forget()
      for (const [id, support] of supported) if (!support) supported.delete(id)
    })
    api.onDispose(forget)
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
