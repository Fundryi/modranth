import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { fadeAway } from '../../shared/motion.ts'
import { guardMouseButtons } from './mouse.ts'
import { renderPalette } from './palette.ts'
import type { Tags } from './tags.ts'
import { loadTags } from './tags.ts'

const APP_MODAL = '[data-modal-root],[aria-modal="true"]'
const OWN_KEYS = '.ace_editor,.cm-editor,.xterm'

const parts = (palette: HTMLElement) => [...palette.querySelectorAll<HTMLElement>(':scope>.modranth-quick-search-overlay,:scope>.modranth-quick-search-panel')]

const facts = { opened: 0, results: null as number | null, lastError: null as string | null }

const palette: StrategyHooks = {
  ready(api) {
    let tags: Promise<Tags> | null = null
    let open = false
    let openedAt = ''
    let opener: Element | null = null
    let input: HTMLInputElement | null = null
    let shown: HTMLElement | null = null
    let stop = () => {}
    let leaving = false
    let stopLeaving = () => {}
    let from = '0'

    const island = api.island({
      id: 'quick-search',
      place: () => (open || leaving ? { parent: document.body } : null),
      render(element, onUnmount) {
        shown = element
        element.style.setProperty('--modranth-quick-search-from', from)
        ;({ input, stop } = renderPalette(element, onUnmount, {
          app: api,
          loadTags: () =>
            (tags ??= loadTags(api.publicApi).catch((e: unknown) => {
              tags = null
              throw e
            })),
          blur: api.rootProvide<{ noblur?: { value?: boolean } }>('modrinth:modalBehavior')?.noblur?.value === false,
          close,
          onResults(count, error) {
            facts.results = count
            facts.lastError = error
          },
        }))
      },
    })

    function close() {
      if (!open) return
      open = false
      input = null
      stop()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      opener = null
      if (!shown) return
      leaving = true
      stopLeaving = fadeAway(api, shown, parts(shown), () => {
        leaving = false
        shown = null
        island.refresh()
      })
    }

    function show() {
      opener = document.activeElement
      openedAt = api.route().path
      open = true
      from = leaving && shown ? getComputedStyle(parts(shown)[0]!).opacity : '0'
      stopLeaving()
      leaving = false
      island.refresh()
      if (!input || !document.elementFromPoint(window.innerWidth / 2, 1)?.closest('.modranth-quick-search')) {
        open = false
        input = null
        island.refresh()
        return
      }
      facts.opened++
      input.focus()
    }

    const onEscape = (event: KeyboardEvent) => {
      if (!open || event.key !== 'Escape') return
      event.stopImmediatePropagation()
      if (event.isComposing) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onEscape, true)
    api.onDispose(() => window.removeEventListener('keydown', onEscape, true))

    api.shortcut({
      key: 'k',
      ctrlOrMeta: true,
      whileTyping: true,
      when: (event) => open || (!document.querySelector(APP_MODAL) && !(event.target instanceof Element && event.target.closest(OWN_KEYS))),
      run: () => (open ? close() : show()),
    })
    api.onRoute((route) => {
      if (route.path !== openedAt) close()
    })
    guardMouseButtons(api, APP_MODAL)
  },
  snapshot() {
    return { ...facts, open: !!document.querySelector('.modranth-quick-search') }
  },
}

const code: ModuleCode = { palette }

export default code
