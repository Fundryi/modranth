import type { KeyedPlace, Marks, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { language } from '../../../loader/src/texts.ts'
import { contentPage, LIST_PAGES, type Item } from '../../shared/content.ts'
import { sizeText } from '../../shared/size.ts'
import { perTurn } from '../../shared/turn.ts'
import { addSizeSort, type SizedItem, type SizeSort } from './sort.ts'
import { countText, strings } from './strings.ts'

const TYPES = ['mod', 'plugin', 'resourcepack', 'datapack', 'shader']
const TIGHT = 'modranth-list-numbers-tight'
const GAP = 8
const BORDER = 2

const report = { kinds: [] as number[], updates: 0, sizes: 0, total: 0, sort: false }

const within = (role: string) => (parent: Element | null) => [...(parent?.children ?? [])].filter((child) => child.getAttribute('role') === role)
const waits = (item: Item) => !!(item.has_update && !item.locked && !item.installing && item.project?.id && item.version?.id && item.update_version_id)

const content: StrategyHooks = {
  ready(api) {
    let seen: Item[] | null = null
    let counts = new Map<string, number>()
    let updates = 0
    let sort: SizeSort | null = null
    let sortTried = false
    let spoken = language()
    let row: Element | null = null
    let fitted = ''

    const resized = new ResizeObserver(() => fit())
    const watchRow = (next: Element | null, now = '') => {
      if (next === row && now === fitted) return
      row = next
      fitted = now
      resized.disconnect()
      if (!row?.lastElementChild) return
      resized.observe(row)
      resized.observe(row.lastElementChild)
    }
    const page = contentPage(api, {
      leave() {
        seen = null
        sort = null
        sortTried = false
        watchRow(null)
        Object.assign(report, { kinds: [], updates: 0, sizes: 0, total: 0, sort: false })
      },
    })

    const count = () => {
      const items = page.items()
      if (items === seen) return
      seen = items
      counts = new Map()
      for (const { project_type } of items) counts.set(project_type, (counts.get(project_type) ?? 0) + 1)
      updates = items.filter(waits).length
    }
    const bar = perTurn((_: void) => page.table()?.parentElement?.querySelector('.min-h-\\[42px\\]') ?? null)
    const ownList = () => {
      const manager = page.manager() as (ReturnType<typeof page.manager> & { types?: { value?: string[] } }) | null
      return manager && !manager.managed?.value ? manager : null
    }
    const kinds = () => {
      const given = ownList()?.types?.value
      const tabs = [bar()].flatMap(within('tablist')).flatMap(within('tab'))
      if (!Array.isArray(given)) return []
      count()
      const types = [...given, ...TYPES.filter((type) => counts.has(type) && !given.includes(type))]
      return types.length === tabs.length ? tabs.map((tab, i) => ({ tab, count: counts.get(types[i] ?? '') ?? 0 })) : []
    }
    const fit = () => {
      const [tabs, actions] = row?.children ?? []
      api.setRootClass(TIGHT, false)
      if (row && tabs && actions) api.setRootClass(TIGHT, tabs.scrollWidth + BORDER + GAP + actions.scrollWidth > row.clientWidth)
    }

    api.islands({
      id: 'list-numbers-kind',
      pages: LIST_PAGES,
      places() {
        const all = kinds()
        report.kinds = all.map((kind) => kind.count)
        return all.filter((kind) => kind.count).map(({ tab, count }) => ({ parent: tab, before: null, key: String(count), count }))
      },
      render(element, { count }) {
        element.className = 'modranth-list-number'
        element.textContent = countText(count)
      },
    })

    api.island({
      id: 'list-numbers-updates',
      pages: LIST_PAGES,
      tag: 'span',
      place() {
        const button = bar()?.querySelector(':scope>.ml-auto>.shrink-0>button:only-child')
        if (!button || !page.manager()?.applyUpdates) return null
        count()
        report.updates = updates
        return updates ? { parent: button } : null
      },
      key: () => String(updates),
      render(element) {
        element.className = 'modranth-list-updates'
        element.textContent = strings.updates({ count: updates })
      },
    })

    const versions = new WeakMap<Element, { parent: Element; marks: Marks }>()
    const versionOf = (row: Element) => {
      const known = versions.get(row)
      if (known?.parent.parentNode === row) return known
      const [, ...columns] = row.children
      const parent = columns.find(({ classList }) => classList.contains('gap-0.5') && classList.contains('flex-col'))
      if (!parent) return null
      const version = { parent, marks: { 'data-modranth-sized': parent } }
      versions.set(row, version)
      return version
    }

    api.islands({
      id: 'list-numbers-size',
      pages: LIST_PAGES,
      places() {
        const places = page.cards().flatMap(({ row, item }): Array<KeyedPlace & { size: number }> => {
          const { size } = item as SizedItem
          if (!size) return []
          const version = versionOf(row)
          if (version) {
            const last = version.parent.lastElementChild
            return last?.localName === 'span' ? [{ ...version, before: last, key: String(size), size }] : []
          }
          const parent = row.querySelector('.flex-col.gap-0\\.5')?.children[1]
          return parent ? [{ parent, before: parent.querySelector(':scope>.modranth-note'), key: String(size), marks: { 'data-modranth-sized': parent }, size }] : []
        })
        report.sizes = places.length
        return places
      },
      render(element, { size }) {
        element.className = 'modranth-list-size'
        element.textContent = sizeText(size)
      },
    })

    let summed: SizedItem[] | null = null
    let sum = 0
    const total = api.island({
      id: 'list-numbers-total',
      pages: LIST_PAGES,
      tag: 'span',
      place() {
        const head = ownList() && page.table()?.querySelector('[role=columnheader].min-w-0:not(.flex)')
        const shown = sort?.shown() ?? null
        if (shown !== summed) sum = shown?.reduce((all, item) => all + (item.size ?? 0), 0) ?? 0
        summed = shown
        report.total = head ? sum : 0
        return head && report.total ? { parent: head, marks: { 'data-modranth-total': head } } : null
      },
      key: () => String(report.total),
      render(element) {
        element.className = 'modranth-list-size'
        element.textContent = strings.total({ size: sizeText(report.total) })
      },
    })

    const arrange = () => {
      const manager = page.manager()
      const next = manager && bar()
      if (!manager || !next) return watchRow(null)
      if (!sortTried) {
        sortTried = true
        sort = addSizeSort(manager.items, () => strings.size)
        report.sort = !!sort
        if (sort) total.refresh()
        else api.report('the list cannot be sorted by size')
      }
      if (spoken !== language()) {
        spoken = language()
        sort?.relabel()
      }
      watchRow(next, `${report.kinds}\n${report.updates}\n${next.textContent}`)
    }
    arrange()
    api.onDomChange(arrange)
    api.onDispose(() => {
      sort?.stop()
      resized.disconnect()
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
