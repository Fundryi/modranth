import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, loadVersions, onUpdates, type ContentManager, type Item, type Target } from '../../shared/content.ts'
import { isSearching } from '../../shared/crash-search.ts'
import { listFilters, tagFilter } from '../../shared/filters.ts'
import { markedLine } from '../../shared/places.ts'
import { useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'
import { labelOf, misfit, reasonOf, updateReasonOf, type Misfit, type Support } from './support.ts'

interface UpdateRow {
  row: Element
  title: HTMLElement
  item: Item
  target: Target
}

const UPDATES = '.update-all-modal'
const BREAKS_BETWEEN_VERSIONS = ['mod', 'datapack']
const TAG = 'modranth-tag modranth-version-check-tag'

const report = { lastError: null as string | null, manager: false, marked: 0 }

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    const supported = new Map<string, Support | null>()
    const turnsOn = new Set<string>()
    const waiting = new Map<string, Map<string, string>>()
    let windowOpen = false
    let searching = false
    let seen: Item[] | null = null
    let finished: Item[] | null = null
    let updateRows: UpdateRow[] = []
    let disabled: string[] = []

    const canTurnOn = (item: Item) => !searching && !item.enabled && !item.synced_pack

    let current: ContentManager | null = null
    let release = () => {}
    const page = contentPage(api, {
      arrive(manager) {
        current = manager
        report.manager = true
        release = onUpdates(manager, (selections) => {
          const chosen = selections.filter((selection) => turnsOn.has(selection.id))
          if (manager.persistKey && chosen.length) waiting.set(manager.persistKey, new Map([...(waiting.get(manager.persistKey) ?? []), ...chosen.map((selection): [string, string] => [selection.projectId, selection.version.id])]))
        })
      },
      leave() {
        release()
        current = null
        seen = null
        finished = null
        report.manager = false
        report.marked = 0
        for (const [id, support] of supported) if (!support) supported.delete(id)
      },
    })

    const load = async (ids: string[]) => {
      for (const id of ids) supported.set(id, null)
      try {
        for (const [id, version] of await loadVersions(api, ids)) supported.set(id, version)
        filter.refresh()
        marks.refresh()
        updateMarks.refresh()
      } catch (e) {
        report.lastError = message(e)
        api.loadFailed('supported versions', e)
      }
    }
    const learn = (items: Item[]) => {
      if (items === seen) return
      seen = items
      const unknown = items.flatMap((item) => (item.version && BREAKS_BETWEEN_VERSIONS.includes(item.project_type) && !supported.has(item.version.id) ? [item.version.id] : []))
      if (unknown.length) void load(unknown)
    }
    const gap = (item: Item, target: Target): Misfit | null => {
      const support = item.version && BREAKS_BETWEEN_VERSIONS.includes(item.project_type) && supported.get(item.version.id)
      return support ? misfit(support, target, item.project_type) : null
    }

    const filter = listFilters(api, page, tagFilter({ misfit: () => strings.misfit }, (item) => (current && gap(item, current.target.value) ? ['misfit'] : [])))

    const marks = api.islands({
      id: 'version-check-mark',
      places() {
        const target = page.manager()?.target.value
        if (!target) return []
        learn(page.items())
        const places = page.rows().flatMap(({ item, title }) => {
          const found = gap(item, target)
          return found && title.parentElement ? [{ parent: title.parentElement, before: title.nextSibling, key: JSON.stringify(found), marks: { ...markedLine(title.parentElement), 'data-modranth-marked-version': title.parentElement }, found }] : []
        })
        report.marked = places.length
        return places
      },
      render(element, { found }, onUnmount) {
        element.className = `${TAG} warn`
        element.textContent = labelOf(found)
        api.tooltip(element, reasonOf(found), onUnmount)
      },
    })

    const readUpdateRows = (): UpdateRow[] => {
      const target = page.manager()?.target.value
      const updates = target && document.querySelector(UPDATES)
      if (!updates) return []
      return [...updates.querySelectorAll<HTMLElement>('tr [data-changelog-id]')].flatMap((title) => {
        const row = title.closest('tr')
        const item = page.item(title.dataset.changelogId ?? '')
        return row && item ? [{ row, title, item, target }] : []
      })
    }
    const finish = () => {
      const manager = waiting.size ? page.manager() : null
      const chosen = manager?.persistKey ? waiting.get(manager.persistKey) : undefined
      if (!manager?.persistKey || !chosen || manager.items.value === finished) return
      finished = manager.items.value
      const updated = finished.filter((item) => item.project && item.version && !item.installing && chosen.get(item.project.id) === item.version.id)
      for (const item of updated) if (item.project) chosen.delete(item.project.id)
      if (!chosen.size) waiting.delete(manager.persistKey)
      const off = updated.filter(canTurnOn)
      if (off.length && !isSearching(manager.persistKey)) manager.setEnabled(off, true).catch((e: unknown) => api.report(`updated projects not turned on (${message(e)})`))
    }
    api.onDomChange(() => {
      updateRows = readUpdateRows()
      const open = updateRows.length > 0
      if (open && !windowOpen) searching = isSearching(page.manager()?.persistKey ?? '')
      disabled = updateRows.flatMap(({ item }) => (canTurnOn(item) ? [item.id] : []))
      if (open && !windowOpen && api.remembered('turnOn')) for (const id of disabled) turnsOn.add(id)
      if (!open && windowOpen) turnsOn.clear()
      windowOpen = open
      finish()
    })
    const redraw = () => {
      states.refresh()
      all.refresh()
    }
    const states = api.islands({
      id: 'version-check-state',
      places: () =>
        updateRows.flatMap(({ title, item }) =>
          title.parentElement && canTurnOn(item) ? [{ parent: title.parentElement, before: title.nextSibling, key: `${item.id} ${turnsOn.has(item.id)}`, marks: turnsOn.has(item.id) ? undefined : { 'data-modranth-stays-off': title.parentElement }, id: item.id }] : [],
        ),
      render(element, { id }, onUnmount) {
        const on = turnsOn.has(id)
        const button = el(document, 'button', { class: `${TAG}${on ? ' on' : ''}`, text: on ? strings.turnsOn : words.disabled, attrs: { type: 'button', 'aria-pressed': String(on) } })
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
          return found && versions ? [{ parent: versions, before: null, key: JSON.stringify(found), found, runs: target.gameVersion }] : []
        }),
      render(element, { found, runs }, onUnmount) {
        element.className = `${TAG} good`
        element.textContent = strings.updateSupports({ version: runs })
        api.tooltip(element, updateReasonOf(found, runs), onUnmount)
      },
    })

    const all = api.island({
      id: 'version-check-all',
      key: () => disabled.map((id) => `${id} ${turnsOn.has(id)}`).join('|'),
      place() {
        const footer = disabled.length ? document.querySelector(`${UPDATES}>[data-modal-content]>.border-t`) : null
        return footer?.parentElement ? { parent: footer.parentElement, before: footer } : null
      },
      render(element) {
        const ids = disabled
        const on = ids.every((id) => turnsOn.has(id))
        const knob = el(document, 'span')
        const button = el(document, 'button', { class: 'modranth-version-check-switch', attrs: { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-labelledby': 'modranth-version-check-label' } }, [knob])
        const label = el(document, 'span', { text: strings.turnOnAll({ count: ids.length }), attrs: { id: 'modranth-version-check-label' } })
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
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
