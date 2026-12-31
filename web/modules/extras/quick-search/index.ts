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
    let shown: HTMLElement | null = null
    let stop = () => {}
    let stopLeaving = () => {}

    const remove = () => {
      stop()
      shown?.remove()
      shown = null
    }

    function close() {
      if (!open || !shown) return
      open = false
      stop()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      opener = null
      stopLeaving = fadeAway(api, shown, parts(shown), remove)
    }

    function show() {
      const from = shown ? getComputedStyle(parts(shown)[0]!).opacity : '0'
      stopLeaving()
      remove()
      const root = document.createElement('div')
      root.setAttribute('data-modranth-island', 'quick-search')
      root.className = 'modranth-quick-search'
      root.style.setProperty('--modranth-quick-search-from', from)
      shown = root
      document.body.append(root)
      if (document.elementFromPoint(window.innerWidth / 2, 1) !== root) return remove()
      opener = document.activeElement
      const drawn = renderPalette(root, {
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
      })
      stop = drawn.stop
      open = true
      openedAt = api.route().path
      facts.opened++
      drawn.input.focus()
    }

    const onEscape = (event: KeyboardEvent) => {
      if (!open || event.key !== 'Escape') return
      event.stopImmediatePropagation()
      if (event.isComposing) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onEscape, true)
    api.onDispose(() => {
      window.removeEventListener('keydown', onEscape, true)
      remove()
    })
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
