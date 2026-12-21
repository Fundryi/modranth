import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { createPublicApi } from '../shared/features/public-api.ts'
import { featureApi, modifierShortcut } from './host.ts'
import { renderPalette } from './palette.ts'
import type { Tags } from './tags.ts'
import { loadTags } from './tags.ts'

const APP_MODAL = '[data-modal-root],[aria-modal="true"]'
const OWN_KEYS = '.ace_editor,.cm-editor,.xterm'

const facts = { opened: 0, results: null as number | null, lastError: null as string | null }

const palette: StrategyHooks = {
  ready(api) {
    const app = featureApi(api)
    const publicApi = createPublicApi()
    let tags: Promise<Tags> | null = null
    let open = false
    let openedAt = ''
    let opener: Element | null = null
    let input: HTMLInputElement | null = null

    const island = app.island({
      id: 'quick-search',
      place: () => (open ? { parent: document.body } : null),
      render(element, onUnmount) {
        input = renderPalette(element, onUnmount, {
          app,
          api: publicApi,
          loadTags: () =>
            (tags ??= loadTags(publicApi).catch((e: unknown) => {
              tags = null
              throw e
            })),
          blur: app.rootProvide<{ noblur?: { value?: boolean } }>('modrinth:modalBehavior')?.noblur?.value === false,
          close,
          onResults(count, error) {
            facts.results = count
            facts.lastError = error
          },
        })
      },
    })

    function close() {
      if (!open) return
      open = false
      input = null
      island.refresh()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
      opener = null
    }

    function show() {
      opener = document.activeElement
      openedAt = app.route().path
      open = true
      island.refresh()
      if (input) facts.opened++
      else open = false
      input?.focus()
    }

    const allowed = (event: KeyboardEvent) => open || (!document.querySelector(APP_MODAL) && !(event.target instanceof Element && event.target.closest(OWN_KEYS)))
    modifierShortcut(app, 'k', allowed, () => (open ? close() : show()))
    app.onRoute((route) => {
      if (route.path !== openedAt) close()
    })
  },
  snapshot() {
    return { ...facts, open: !!document.querySelector('.modranth-quick-search') }
  },
}

const code: ModuleCode = { palette }

export default code
