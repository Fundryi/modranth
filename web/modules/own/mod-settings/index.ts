import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, type Item } from '../../shared/content.ts'
import { canListNames, listNames, type Place } from '../../shared/file-names.ts'
import { allItems } from '../../shared/needs.ts'
import { settingsOf, type ConfigEntry, type Found } from './match.ts'
import { strings } from './strings.ts'

interface Opened {
  trigger: HTMLElement
  found: Found
}

const TRIGGER = '[data-content-card-item] button[aria-haspopup=menu]'
const REGION = '[data-anchored-scroll-region]'
const ENTRY = '[role=menuitem]'
const FRESH_MS = 30_000
const LONGEST_WAIT_MS = 400
const FILE_COG: Shape[] = [
  ['path', { d: 'M13.85 22H18a2 2 0 0 0 2-2V8a2 2 0 0 0-.586-1.414l-4-4A2 2 0 0 0 14 2H6a2 2 0 0 0-2 2v6.6M14 2v5a1 1 0 0 0 1 1h5m-16.695 11.53.923-.382m0-2.296-.924-.383m2.548-1.241-.383-.923m.383 5.544-.383.924m2.679-5.544.383-.923m-.001 6.468-.382-.924m1.243-3.92.922-.383m-.922 2.679.922.383' }],
  ['circle', { cx: '7', cy: '18', r: '3' }],
]

const report = { read: 0, entries: 0, opened: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let config: { instance: string; at: number; entries: ConfigEntry[] | null; done: Promise<void> } | null = null
    let opened: Opened | null = null
    let passing = false
    let held: { trigger: HTMLElement; event: MouseEvent | KeyboardEvent } | null = null

    const page = contentPage(api, {
      leave() {
        config = null
        opened = null
      },
    })

    const read = async (instance: string): Promise<ConfigEntry[]> => {
      const place = api.contentQuery<Place[]>(['instances', 'list'])?.find(({ id }) => id === instance)
      if (place && canListNames(api)) {
        try {
          const names = (await listNames(api, [place], ['config'])).get(instance)
          if (names && !names.failed) return [...names.files.map((name) => ({ name, type: 'file' })), ...names.folders.map((name) => ({ name, type: 'directory' }))]
        } catch (e) {
          report.lastError = message(e)
        }
      }
      return api.appCommand<ConfigEntry[]>('plugin:files|file_list', { instanceId: instance, path: 'config' })
    }
    const load = (instance: string) => {
      if (config?.instance === instance && Date.now() - config.at < FRESH_MS) return config
      const next: NonNullable<typeof config> = { instance, at: Date.now(), entries: null, done: Promise.resolve() }
      next.done = read(instance).then(
        (entries) => {
          next.entries = entries
          report.read++
          report.entries = entries.length
        },
        (e: unknown) => {
          next.entries = []
          report.lastError = message(e)
        },
      )
      config = next
      return next
    }
    const target = (event: Event): { trigger: HTMLElement; instance: string; item: Item } | null => {
      const trigger = event.target instanceof Element ? event.target.closest<HTMLElement>(TRIGGER) : null
      const manager = trigger && page.manager()
      const instance = manager?.persistKey
      if (!trigger || !instance || manager.target.value.kind !== 'instance' || !page.table()?.contains(trigger)) return null
      const item = page.item(trigger.closest<HTMLElement>('[data-content-card-item]')?.dataset.contentCardItem ?? '')
      return item?.project_type === 'mod' ? { trigger, instance, item } : null
    }

    const onPress = (event: Event) => {
      if (!(event.target instanceof Node && held?.trigger.contains(event.target))) held = null
      const at = target(event)
      if (at) load(at.instance)
    }
    const onOpen = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && (event.key === 'Escape' || event.key === 'Tab')) held = null
      if (event instanceof KeyboardEvent && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const at = target(event)
      if (!at || at.trigger.getAttribute('aria-expanded') === 'true') return
      const { entries, done } = load(at.instance)
      if (entries || passing) {
        const found = entries && settingsOf(at.item, (allItems(api, page) ?? page.items()).filter((item) => item.project_type === 'mod'), entries)
        opened = found ? { trigger: at.trigger, found } : null
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
      const isFirst = !held
      held = { trigger: at.trigger, event }
      if (!isFirst) return
      let stopTimer = () => {}
      const late = new Promise<void>((resolve) => {
        stopTimer = api.after(LONGEST_WAIT_MS, resolve)
      })
      void Promise.race([done, late]).then(() => {
        stopTimer()
        const last = held
        held = null
        if (!last?.trigger.isConnected) return
        passing = true
        if (last.event instanceof KeyboardEvent) last.trigger.dispatchEvent(new KeyboardEvent('keydown', { key: last.event.key, bubbles: true, cancelable: true }))
        else last.trigger.click()
        passing = false
      })
    }

    const open = ({ found }: Opened) => {
      report.opened++
      const path = found.file ? found.path.slice(0, found.path.lastIndexOf('/')) : found.path
      api.push({ path: `${api.route().path.split('/').slice(0, 3).join('/')}/files`, query: { path, ...(found.file && { editing: found.path }) } })
    }
    const region = () => {
      const id = opened?.trigger.getAttribute('aria-controls')
      return id ? (document.getElementById(id)?.querySelector(REGION) ?? null) : null
    }

    api.island({
      id: 'mod-settings-entry',
      key: () => opened?.found.path ?? '',
      place() {
        if (!opened) return null
        const parent = region()
        if (!parent) {
          if (!opened.trigger.isConnected) opened = null
          return null
        }
        return parent.querySelector(ENTRY) ? { parent, before: parent.firstChild } : null
      },
      render(element, onUnmount) {
        const now = opened
        const parent = region()
        const model = parent?.querySelector<HTMLElement>(ENTRY)
        const panel = parent?.closest<HTMLElement>('[role=menu]')
        if (!now || !model || !panel) return
        const entry = el(document, 'button', { class: model.className, attrs: { type: 'button', role: 'menuitem', tabindex: '-1' }, onClick: () => open(now) }, [icon(document, 20, FILE_COG), now.found.file ? strings.file : strings.folder])
        element.className = model.parentElement?.className ?? ''
        element.append(entry)
        const onType = (event: KeyboardEvent) => {
          if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return
          event.stopPropagation()
          const all = [...panel.querySelectorAll<HTMLElement>(ENTRY)]
          const next = all.findIndex((one) => one === document.activeElement) + 1
          const letter = event.key.toLocaleLowerCase()
          ;[...all.slice(next), ...all.slice(0, next)].find((one) => one.textContent?.trim().toLocaleLowerCase().startsWith(letter))?.focus()
        }
        panel.addEventListener('keydown', onType, true)
        onUnmount(() => {
          panel.removeEventListener('keydown', onType, true)
          if (document.activeElement === entry) model.focus()
        })
        if (document.activeElement === model) entry.focus()
      },
    })

    document.addEventListener('pointerdown', onPress, true)
    document.addEventListener('click', onOpen, true)
    document.addEventListener('keydown', onOpen, true)
    api.onDispose(() => {
      document.removeEventListener('pointerdown', onPress, true)
      document.removeEventListener('click', onOpen, true)
      document.removeEventListener('keydown', onOpen, true)
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
