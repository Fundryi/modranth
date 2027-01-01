import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, type Shape } from '../../../loader/src/ui/dom.ts'
import { likeButton } from '../../shared/add.ts'
import { contentPage } from '../../shared/content.ts'
import { canListNames, listNames } from '../../shared/file-names.ts'
import { jumpByLetter } from '../../shared/menu.ts'
import { allItems } from '../../shared/needs.ts'
import { settingsOf, type ConfigEntry, type Found } from './match.ts'
import { strings } from './strings.ts'

interface Menu {
  parent: Element
  panel: HTMLElement
  trigger: Element
  at: number
  found: Found[] | null
}

interface Spot extends KeyedPlace {
  panel: HTMLElement
  found: Found[]
}

const PAGE = /^\/instance\/[^/]+(\/projects\/[^/]+)?\/?$/
const TRIGGER = '[data-content-card-item] button[aria-haspopup=menu][aria-expanded=true]'
const REGION = '[data-anchored-scroll-region]'
const ENTRY = '[role=menuitem]'
const FRESH_MS = 30_000
const JUST_OPENED_MS = 500
const FILE_COG: Shape[] = [
  ['path', { d: 'M13.85 22H18a2 2 0 0 0 2-2V8a2 2 0 0 0-.586-1.414l-4-4A2 2 0 0 0 14 2H6a2 2 0 0 0-2 2v6.6M14 2v5a1 1 0 0 0 1 1h5m-16.695 11.53.923-.382m0-2.296-.924-.383m2.548-1.241-.383-.923m.383 5.544-.383.924m2.679-5.544.383-.923m-.001 6.468-.382-.924m1.243-3.92.922-.383m-.922 2.679.922.383' }],
  ['circle', { cx: '7', cy: '18', r: '3' }],
]

const report = { read: 0, entries: 0, opened: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let id: string | null = null
    let config: { at: number; entries: ConfigEntry[] | null } | null = null
    let table: Element | null = null
    let menus: Menu[] = []
    const page = contentPage(api)

    const read = async (instance: string): Promise<ConfigEntry[]> => {
      if (canListNames(api)) {
        try {
          const names = (await listNames(api, [{ id: instance }], ['config'])).get(instance)
          if (names && !names.failed) return [...names.files.map((name) => ({ name, type: 'file' })), ...names.folders.map((name) => ({ name, type: 'directory' }))]
        } catch (e) {
          report.lastError = message(e)
        }
      }
      return api.appCommand<ConfigEntry[]>('plugin:files|file_list', { instanceId: instance, path: 'config' })
    }
    const refresh = () => {
      if (!id || (config && Date.now() - config.at < FRESH_MS)) return
      const next = { at: Date.now(), entries: config?.entries ?? null }
      config = next
      read(id).then(
        (entries) => {
          next.entries = entries
          report.read++
          report.entries = entries.length
          island.refresh()
        },
        (e: unknown) => {
          report.lastError = message(e)
        },
      )
    }
    const watch = (next: Element | null) => {
      if (next === table) return
      table?.removeEventListener('pointerover', refresh)
      table = next
      table?.addEventListener('pointerover', refresh)
    }
    const arrive = () => {
      const { path, params } = api.route()
      const next = PAGE.test(path) ? (params.id ?? null) : null
      if (next === id) return
      id = next
      config = null
      if (!id) watch(null)
      refresh()
    }

    const find = (trigger: Element): Found[] => {
      const item = page.item(trigger.closest<HTMLElement>('[data-content-card-item]')?.dataset.contentCardItem ?? '')
      const items = item?.project_type === 'mod' && config?.entries ? allItems(api, page) : null
      return item && items && config?.entries ? settingsOf(item, items.filter((one) => one.project_type === 'mod'), config.entries) : []
    }
    const places = (): Spot[] => {
      if (id) watch(page.table())
      menus = menus.filter(({ parent }) => parent.isConnected)
      const trigger = table?.querySelector(TRIGGER)
      const panel = trigger && document.getElementById(trigger.getAttribute('aria-controls') ?? '')
      const region = panel?.querySelector(REGION)
      if (trigger && panel && region?.querySelector(ENTRY) && !menus.some(({ parent }) => parent === region)) {
        menus.push({ parent: region, panel, trigger, at: Date.now(), found: null })
        refresh()
      }
      if (config?.entries) for (const menu of menus) menu.found ??= Date.now() - menu.at < JUST_OPENED_MS ? find(menu.trigger) : []
      return menus.flatMap(({ parent, panel, found }) => (found?.length ? [{ parent, before: parent.firstChild, key: found.map(({ path }) => path).join(' '), panel, found }] : []))
    }

    const open = ({ file, path }: Found) => {
      report.opened++
      api.push({ path: `${api.route().path.split('/').slice(0, 3).join('/')}/files`, query: { path: file ? path.slice(0, path.lastIndexOf('/')) : path, ...(file && { editing: path }) } })
    }
    const island = api.islands<Spot>({
      id: 'mod-settings-entry',
      places,
      render(element, { parent, panel, found }, onUnmount) {
        const model = parent.querySelector<HTMLElement>(ENTRY)
        if (!model) return
        const labelOf = ({ file, path }: Found) => (found.length > 1 ? strings.named({ name: path.slice(path.lastIndexOf('/') + 1) }) : file ? strings.file : strings.folder)
        const entries = found.map((one) =>
          likeButton(model, FILE_COG, labelOf(one), () => {
            panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            api.after(0, () => open(one))
          }),
        )
        element.style.display = 'contents'
        element.append(...entries.map((entry) => el(document, 'div', { class: model.parentElement?.className ?? '' }, [entry])))
        jumpByLetter(panel, onUnmount)
        onUnmount(() => {
          if (entries.some((entry) => document.activeElement === entry)) model.focus()
        })
        if (document.activeElement === model) entries[0]?.focus()
      },
    })
    api.onRoute(arrive)
    api.onDispose(() => watch(null))
    arrive()
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
