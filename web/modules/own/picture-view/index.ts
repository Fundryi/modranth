import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'

interface Ref<T> {
  value: T
  dep?: { trigger?(): void }
}

interface Browse {
  view: { layout: Ref<string>; maxResultsOptions: Ref<unknown>; isServerType: Ref<boolean> }
  projectType: Ref<string>
  display?: { mode: Ref<string>; cycle(): void }
}

const RESULTS = '.search.mt-2'

const report = { attached: false, mode: null as string | null }

const usable = (browse: Browse | undefined): browse is Browse => {
  const view = browse?.view
  return !!view && !browse.display && typeof browse.projectType?.value === 'string' && typeof view.isServerType?.value === 'boolean' && [view.layout, view.maxResultsOptions].every((ref) => typeof ref?.dep?.trigger === 'function')
}

const content: StrategyHooks = {
  ready(api) {
    let page: Element | null = null
    let restore = () => {}
    const saved = api.stored<string[]>('pictures')
    const pictures = new Set(Array.isArray(saved) ? saved : [])

    const attach = (browse: Browse) => {
      const { view, projectType } = browse
      const { layout, maxResultsOptions, isServerType } = view
      const mode = {
        get value() {
          const shown = layout.value
          const next = !isServerType.value && pictures.has(projectType.value) ? 'grid' : shown
          report.mode = next
          return next
        },
      }
      const display = {
        mode,
        cycle() {
          const kind = projectType.value
          if (!pictures.delete(kind)) pictures.add(kind)
          api.store('pictures', [...pictures])
          layout.dep?.trigger?.()
        },
      }
      const redraw = () => {
        layout.dep?.trigger?.()
        maxResultsOptions.dep?.trigger?.()
      }
      view.layout = mode
      Object.defineProperty(browse, 'display', { configurable: true, get: () => (isServerType.value ? undefined : display) })
      redraw()
      report.attached = true
      restore = () => {
        view.layout = layout
        delete browse.display
        redraw()
        report.attached = false
        report.mode = null
        restore = () => {}
      }
    }

    const look = () => {
      if (page?.isConnected) return
      const found = document.querySelector(RESULTS)
      if (!found && !page) return
      restore()
      page = found
      if (!found) return
      const browse = api.componentProvide<Browse>('modrinth:browseManagerContext')
      if (usable(browse)) attach(browse)
      else api.report('the list in Discover cannot be switched to pictures')
    }
    api.onDomChange(look)
    look()
    api.onDispose(() => restore())
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
