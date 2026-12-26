import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { language, listed } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentManager, type Item } from '../../shared/content.ts'
import { addFrozenFilter, type FrozenFilter } from './filter.ts'
import { strings } from './strings.ts'

interface MenuEntry {
  id?: string
  action?(): unknown
}

type Manager = ContentManager & {
  menu?(item: Item): MenuEntry[]
  permissions?(item: Item): { toggle?: boolean }
}

const UPDATES = '.update-all-modal'
const LOCK: Shape[] = [
  ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2' }],
  ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
]

const report = { frozen: 0, filter: false, leftOut: 0, lastError: null as string | null }

const nameOf = (item: Item) => item.project?.title ?? item.file_name
const hasUpdate = (item: Item) => !!(item.has_update && !item.installing && item.project?.id && item.version?.id && item.update_version_id)

const content: StrategyHooks = {
  ready(api) {
    const kept = new Map<string, string>()
    let filter: FrozenFilter | null = null
    let list = ''
    let spoken = language()
    let tried = false
    let seen: Item[] | null = null
    let leftOut: Item[] = []

    const leave = () => {
      const type = filter?.chosenFor()
      if (type) kept.set(list, type)
      else if (filter) kept.delete(list)
      filter?.stop()
      filter = null
      tried = false
      seen = null
      leftOut = []
      Object.assign(report, { frozen: 0, filter: false, leftOut: 0 })
    }
    const page = contentPage(api, { leave })
    const manager = (): Manager | null => page.manager()
    const entry = (item: Item, id: string) => manager()?.menu?.(item).find((option) => option.id === id)

    const offerFilter = () => {
      const items = page.items()
      if (items === seen) return
      seen = items
      report.frozen = items.filter((item) => item.locked).length
      if (tried || !report.frozen) return
      tried = true
      list = manager()?.persistKey ?? ''
      filter = addFrozenFilter(manager()?.items)
      report.filter = !!filter
      const type = kept.get(list)
      if (type) filter?.choose(type)
      if (!filter) api.report('filter for frozen projects not added (the filters of the list were not found)')
    }
    const readLeftOut = (): Item[] => {
      const updates = document.querySelector(UPDATES)
      if (!updates) return []
      const candidates = page.items().filter(hasUpdate)
      const frozen = candidates.filter((item) => item.locked)
      if (!frozen.length) return []
      const listedIds = new Set([...updates.querySelectorAll<HTMLElement>('tr [data-changelog-id]')].map((title) => title.dataset.changelogId))
      return candidates.every((item) => item.locked || listedIds.has(item.id)) ? frozen : []
    }
    api.onDomChange(() => {
      try {
        offerFilter()
        if (spoken !== language()) {
          spoken = language()
          filter?.relabel()
        }
        leftOut = readLeftOut()
        report.leftOut = leftOut.length
      } catch (e) {
        report.lastError = message(e)
        api.report(`frozen projects not read (${report.lastError})`)
      }
    })

    const unfreeze = async (id: string, slot: Element) => {
      const item = page.item(id)
      const action = item?.locked && entry(item, 'unfreeze-content')?.action
      if (!action) return
      try {
        await action()
        api.after(100, () => {
          if (document.activeElement !== document.body) return
          const next = slot.isConnected ? slot.querySelector<HTMLElement>('button:not(:disabled)') : document.querySelector<HTMLElement>('.modranth-unfreeze-button')
          next?.focus({ preventScroll: true })
        })
      } catch (e) {
        report.lastError = message(e)
        api.report(`project not unfrozen (${report.lastError})`)
      }
    }

    api.islands({
      id: 'unfreeze-lock',
      places() {
        const now = manager()
        if (!now?.menu || !now.permissions) return []
        return [...(page.table()?.querySelectorAll<HTMLElement>('[data-content-card-item]') ?? [])].flatMap((row) => {
          const item = page.item(row.dataset.contentCardItem ?? '')
          const slot = item?.locked && now.permissions?.(item).toggle ? row.querySelector('.w-9>button:disabled')?.parentElement : null
          const off = !!now.busy?.value || !!item?.installing
          return item && slot ? [{ parent: slot, before: null, key: `${item.id} ${off}`, item, off }] : []
        })
      },
      render(element, { parent, item, off }, onUnmount) {
        const button = el(document, 'button', { class: 'modranth-unfreeze-button', attrs: { type: 'button', 'aria-label': strings.unfreeze({ title: nameOf(item) }) }, onClick: () => void unfreeze(item.id, parent) }, [icon(document, 20, LOCK)])
        button.disabled = off
        element.className = 'modranth-unfreeze-lock'
        element.append(button)
        api.tooltip(button, strings.clickToUnfreeze, onUnmount)
      },
    })

    api.island({
      id: 'unfreeze-left-out',
      key: () => leftOut.map((item) => item.id).join('|'),
      place() {
        const footer = leftOut.length ? document.querySelector(`${UPDATES}>[data-modal-content]>.border-t`) : null
        const parent = footer?.parentElement
        return parent ? { parent, before: parent.querySelector(':scope>[data-modranth-island=version-check-all]') ?? footer } : null
      },
      render(element, onUnmount) {
        const names = listed(leftOut.map(nameOf))
        const text = strings.leftOut({ count: leftOut.length })
        const line = el(document, 'span', { attrs: { tabindex: '0', role: 'note', 'aria-label': `${text}: ${names}` } }, [icon(document, 16, LOCK), el(document, 'span', { text })])
        element.className = 'modranth-unfreeze-left-out'
        element.append(line)
        api.tooltip(line, names, onUnmount)
      },
    })
    api.onDispose(leave)
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
