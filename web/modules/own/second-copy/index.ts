import type { KeyedPlace, ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { el, type Shape } from '../../../loader/src/ui/dom.ts'
import { likeButton } from '../../shared/add.ts'
import { jumpByLetter } from '../../shared/menu.ts'
import { showCopy } from './show.ts'
import { strings } from './strings.ts'
import { createCopies, type Instance } from './work.ts'

interface Place extends KeyedPlace {
  panel: HTMLElement
  model: HTMLElement
  instance: Instance
}

interface Popups {
  addPopupNotification(popup: { contentType: 'standard'; type: 'success' | 'error'; title: string; text: string; autoCloseMs: number }): unknown
}

const DUPLICATE = 'app.library.instance.action.duplicate'
const PAGE = /^\/instance\/[^/]+/
const CONTEXT = '[role=menu][id^=context-menu-]'
const TRIGGER = 'button[aria-haspopup=menu][aria-expanded=true]'
const LINK = 'a[href^="/instance/"]'
const POPUP_MS = 8000
const COPY_PERSON: Shape[] = [
  ['path', { d: 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2' }],
  ['rect', { x: '8', y: '8', width: '14', height: '14', rx: '2' }],
  ['circle', { cx: '15', cy: '13', r: '2' }],
  ['path', { d: 'M11.5 19a3.5 3.5 0 0 1 7 0' }],
]

const idIn = (link: Element) => decodeURIComponent(link.getAttribute('href')?.split(/[/?#]/)[2] ?? '')

function instanceAt(start: Element): string | null {
  const card = start.closest<HTMLElement>('[data-instance-id]')
  if (card) return card.dataset.instanceId ?? null
  for (let at: Element | null = start; at && at !== document.body; at = at.parentElement) {
    const ids = new Set([...(at.matches(LINK) ? [at] : []), ...at.querySelectorAll(LINK)].map(idIn))
    if (ids.size) return ids.size === 1 ? ([...ids][0] ?? null) : null
  }
  return null
}

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('the program of Modranth cannot be reached in this start of the app')
    let pointedAt: string | null = null
    let shown: { draw(): void } | null = null

    const tell = () => {
      const run = copies.now()
      if (!run || run.now.kind === 'running' || document.querySelector('.modranth-window .modranth-copy')) return
      const isDone = run.now.kind === 'done'
      const text = run.now.kind === 'stopped' ? [run.now.why, ...(run.now.left ? [strings.left({ name: run.now.left })] : [])].join(' ') : strings.noUpdates
      api.rootProvide<Popups>('modrinth:popupNotificationManager')?.addPopupNotification({ contentType: 'standard', type: isDone ? 'success' : 'error', title: isDone ? strings.ready({ name: run.name }) : strings.notMade, text, autoCloseMs: POPUP_MS })
      copies.leave()
    }
    const copies = createCopies(api, (isOver) => {
      shown?.draw()
      if (isOver) tell()
    })

    const placeIn = (panel: HTMLElement | null, id: string | null): Place[] => {
      const label = api.t(DUPLICATE)
      const region = panel?.querySelector('[data-anchored-scroll-region]')
      const model = [...(region?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])].find((item) => item.textContent?.trim() === label)
      const instance = model && id ? api.contentQuery<Instance[]>(['instances', 'list'])?.find((one) => one.id === id) : null
      const row = [...(region?.children ?? [])].find((child) => model && child.contains(model))
      if (!panel || !region || !model || !row || !instance?.synced_options) return []
      let next = row.nextSibling
      if (next instanceof Element && next.getAttribute('data-modranth-island') === 'second-copy-entry') next = next.nextSibling
      return [{ parent: region, before: next, key: `${instance.id} ${isOff(model)}`, panel, model, instance }]
    }
    const isOff = (item: HTMLElement) => item.getAttribute('aria-disabled') === 'true' || item.hasAttribute('disabled')
    const places = (): Place[] => {
      const { path, params } = api.route()
      const trigger = document.querySelector(TRIGGER)
      return [
        ...(trigger ? placeIn(document.getElementById(trigger.getAttribute('aria-controls') ?? ''), PAGE.test(path) ? (params.id ?? null) : instanceAt(trigger)) : []),
        ...placeIn(document.querySelector<HTMLElement>(CONTEXT), pointedAt),
      ]
    }
    api.islands<Place>({
      id: 'second-copy-entry',
      places,
      render(element, { panel, model, instance }, onUnmount) {
        element.style.display = 'contents'
        const entry = likeButton(model, COPY_PERSON, strings.entry, () => {
          if (isOff(entry)) return
          panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
          api.after(0, () => {
            shown = showCopy(api, copies, instance)
          })
        })
        element.append(el(document, 'div', { class: model.parentElement === element.parentElement ? '' : (model.parentElement?.className ?? '') }, [entry]))
        jumpByLetter(panel, onUnmount)
      },
    })

    const onPoint = (event: Event) => {
      if (event instanceof KeyboardEvent && !(event.key === 'Enter' && event.shiftKey)) return
      if (!(event.target instanceof Element)) pointedAt = null
      else if (!event.target.closest('[role=menu]')) pointedAt = instanceAt(event.target)
    }
    for (const kind of ['contextmenu', 'keydown', 'pointerdown']) document.addEventListener(kind, onPoint, true)
    api.onDispose(() => {
      for (const kind of ['contextmenu', 'keydown', 'pointerdown']) document.removeEventListener(kind, onPoint, true)
    })
  },
}

const code: ModuleCode = { content }

export default code
