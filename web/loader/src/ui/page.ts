import type { Os } from '../api.ts'
import type { AutoUpdate } from '../auto-update.ts'
import type { FeatureGroup, FeatureInfo } from '../modules.ts'
import { createHost, el } from './dom.ts'
import { createFeature } from './feature.ts'
import { createGeneral } from './general.ts'
import { createList, ITSELF, OVERVIEW } from './list.ts'
import { createOverview, isStopped, type StartsOn } from './overview.ts'
import { PAGE_CSS } from './page-css.ts'
import type { PanelActions } from './panel.ts'
import { button, glyph, setText, type OpenLink, type View } from './parts.ts'
import { createReport } from './report.ts'
import { createResults } from './results.ts'
import { fillContent, PAGE_PATH } from './place.ts'

export interface PageSpec {
  actions: PanelActions
  features: Record<string, FeatureInfo>
  groups: FeatureGroup[]
  pictures: Record<string, string>
  startsOn: StartsOn
  autoUpdate: AutoUpdate | null
  note: string | null
  openLink: OpenLink
  os: Os
  leave(): void
}

export interface Page {
  element: HTMLElement
  refresh(): void
  shown(as: 'route' | 'layer'): void
  hidden(): void
  show(feature: string): void
}

export function createPage(win: Window, spec: PageSpec): Page {
  const { actions } = spec
  const doc = win.document
  const first = actions.model()
  const host = createHost(doc, 'page', [PAGE_CSS, ...first.modules.flatMap((m) => m.view?.css ?? [])].join('\n'), 'open')
  let shownAs: 'route' | 'layer' | null = null
  let picked = OVERVIEW
  let target: string | null = null
  let content: Pick<View, 'element' | 'heading' | 'update'> | null = null

  const ordered = spec.groups.flatMap((g) => g.features).flatMap((id) => first.modules.find((m) => m.id === id) ?? [])
  const report = () => createReport(actions.model(), spec.os)
  const toggle = (id: string, on: boolean) => {
    actions.setModule(id, on)
    refresh()
  }
  const clearSearch = () => {
    list.input.value = ''
    search()
    list.input.focus()
  }

  const list = createList(doc, { modules: ordered, features: spec.features, groups: spec.groups, open: (id) => go(id, list.element), toggle, search: () => search() })
  const results = createResults(doc, { modules: ordered, features: spec.features, open: (id) => go(id), toggle, clear: clearSearch })
  const views = new Map<string, View>()
  const viewOf = (id: string): View => {
    const known = views.get(id)
    if (known) return known
    const module = first.modules.find((m) => m.id === id)
    const info = spec.features[id]
    const common = { actions, openLink: spec.openLink, report, refresh: () => refresh() }
    const view = module && info ? createFeature(win, module, info, common)
      : id === ITSELF ? createGeneral(win, { ...common, autoUpdate: spec.autoUpdate, os: spec.os })
      : createOverview(doc, { ...spec, open: (feature) => go(feature), refresh: () => refresh() })
    views.set(id, view)
    return view
  }
  const known = (id: string) => id === OVERVIEW || id === ITSELF || ordered.some((m) => m.id === id)

  const allFeatures = el(doc, 'button', { class: 'back', attrs: { type: 'button' }, onClick: () => {
    split.classList.remove('inside')
    remember(null)
    list.focus(picked)
  } }, [glyph(doc, 'back'), el(doc, 'span', { text: 'All features' })])
  const stage = el(doc, 'div', { class: 'stage' })
  const split = el(doc, 'div', { class: 'split' }, [list.element, stage])

  const barButton = button(doc, '', () => actions.primary(), 'btn primary')
  const bar = el(doc, 'div', { class: 'bar', attrs: { role: 'status' } }, [el(doc, 'span', { text: 'Saved. A reload of the app applies your changes.' }), barButton])
  const close = el(doc, 'div', { class: 'close' }, [button(doc, 'Close', () => spec.leave())])
  list.element.append(close)
  host.root.append(el(doc, 'div', { class: 'page', attrs: { role: 'region', 'aria-label': 'modranth' } }, [split, bar]))

  const remember = (id: string | null) => {
    if (win.location.pathname === PAGE_PATH) win.history.replaceState(win.history.state, '', id === null ? PAGE_PATH : `${PAGE_PATH}?show=${id}`)
  }
  const put = (view: Pick<View, 'element' | 'heading' | 'update'>) => {
    if (content === view) return
    content = view
    if (view !== results) view.element.prepend(allFeatures)
    stage.replaceChildren(view.element)
    stage.scrollTop = 0
  }
  const search = () => {
    const query = list.input.value.trim()
    const hits = query === '' ? null : results.find(query)
    list.filter(hits)
    list.pick(hits ? '' : picked)
    split.classList.toggle('empty', hits?.size === 0)
    if (hits) split.classList.remove('inside')
    put(hits ? results : viewOf(picked))
    refresh()
  }
  const choose = (id: string, inside: boolean) => {
    picked = id
    list.input.value = ''
    split.classList.toggle('inside', inside)
    search()
  }
  const focusContent = () => {
    if (stage.getClientRects().length > 0) content?.heading.focus({ preventScroll: true })
    else list.focus(picked)
  }
  const go = (id: string, from?: HTMLElement) => {
    choose(id, true)
    remember(id)
    if (from && from.getClientRects().length > 0) list.focus(id)
    else focusContent()
  }

  host.element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    if (list.input.value !== '') clearSearch()
    else spec.leave()
  })

  const refresh = () => {
    if (!shownAs) return
    const model = actions.model()
    const ads = model.modules.find((m) => m.id === 'ads')?.run.kind
    fillContent(host.element, shownAs === 'layer' ? null : ads === 'active' || ads === 'checking')
    list.update(model)
    content?.update(model)
    bar.hidden = isStopped(model) || model.primary === null
    setText(barButton, model.primary ?? '')
  }

  return {
    element: host.element,
    refresh,
    shown(as) {
      shownAs = as
      close.hidden = as === 'route'
      const asked = target ?? (win.location.pathname === PAGE_PATH ? new URLSearchParams(win.location.search).get('show') : null)
      const id = asked !== null && known(asked) ? asked : null
      choose(id ?? OVERVIEW, id !== null)
      if (target) remember(id)
      target = null
      actions.opened()
      win.requestAnimationFrame(() => {
        if (shownAs) focusContent()
      })
    },
    hidden() {
      shownAs = null
      fillContent(host.element, null)
      actions.closed()
    },
    show(feature) {
      if (shownAs) go(feature)
      else target = feature
    },
  }
}
