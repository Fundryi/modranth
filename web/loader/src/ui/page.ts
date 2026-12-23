import type { Os } from '../api.ts'
import type { AutoUpdate } from '../auto-update.ts'
import type { FeatureGroup, FeatureInfo } from '../modules.ts'
import { createHost, el, icon } from './dom.ts'
import { createFeature, setText, troubleText, type FeatureCard } from './feature.ts'
import { createChoice, type StartsOn } from './choice.ts'
import { createGeneral, linkButton, NEWEST_VERSION, type OpenLink } from './general.ts'
import { PAGE_CSS } from './page-css.ts'
import { PAGE_PATH } from './place.ts'
import type { PanelActions } from './panel.ts'

const ALL = 'all'
const GENERAL = { id: 'modranth', title: 'modranth itself', text: 'Updates, moving your settings, and help when something is wrong.' }

export interface PageSpec {
  actions: PanelActions
  features: Record<string, FeatureInfo>
  groups: FeatureGroup[]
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
  let visible = false
  let tab = new URLSearchParams(win.location.search).get('tab') ?? ALL
  let target: string | null = null

  const cards = first.modules.flatMap((module): FeatureCard[] => {
    const info = spec.features[module.id]
    if (!info) return []
    return [createFeature(doc, module, info, {
      toggle(on) {
        actions.setModule(module.id, on)
        refresh()
      },
      option(id, value) {
        actions.setOption(module.id, id, value)
        refresh()
      },
    })]
  })
  const choice = createChoice(doc, actions, spec.startsOn, () => refresh())
  const general = createGeneral(win, spec, () => refresh())

  const groups = [...spec.groups, { ...GENERAL, features: [] as string[] }].map(({ id, title, text, features }) => {
    const items: Array<{ element: HTMLElement; words: string }> = id === GENERAL.id ? general : features.flatMap((f) => cards.find((c) => c.id === f) ?? [])
    const element = el(doc, 'section', { class: 'group', attrs: { 'aria-labelledby': `group-${id}` } }, [
      el(doc, 'div', {}, [el(doc, 'h2', { text: title, attrs: { id: `group-${id}` } }), el(doc, 'p', { class: 'quiet', text })]),
      ...items.map((i) => i.element),
    ])
    return { id, title, items, element }
  }).filter((g) => g.items.length > 0)
  if (!groups.some((g) => g.id === tab)) tab = ALL

  const heading = el(doc, 'h1', { text: 'modranth', attrs: { id: 'title', tabindex: '-1' } })
  const versions = el(doc, 'p', { class: 'quiet' })
  const back = el(doc, 'button', { class: 'btn', text: 'Close', attrs: { type: 'button' }, onClick: () => spec.leave() })

  const headline = el(doc, 'p', { class: 'headline', attrs: { role: 'status' } })
  const checked = el(doc, 'p', { class: 'small quiet' })
  const troubles = el(doc, 'ul', { class: 'small' })
  const newer = el(doc, 'p', { class: 'small' }, ['A newer version of modranth may already fix this. ', linkButton(doc, 'See the newest version', NEWEST_VERSION, spec.openLink)])
  const again = el(doc, 'button', { class: 'btn primary', attrs: { type: 'button' }, onClick: () => actions.primary() })
  const good = icon(doc, 22, [['circle', { cx: '12', cy: '12', r: '9' }], ['path', { d: 'M8 12.5l2.5 2.5L16 9.5' }]])
  const bad = icon(doc, 22, [['path', { d: 'M12 4L2.8 20h18.4z' }], ['path', { d: 'M12 10v4M12 17v.01' }]])
  const status = el(doc, 'div', { class: 'status' }, [
    good,
    el(doc, 'div', { class: 'text' }, [
      headline,
      troubles,
      newer,
      checked,
      ...(first.readable ? [] : [el(doc, 'p', { class: 'small', text: 'Settings cannot be read or saved right now. You see the defaults.' })]),
    ]),
    again,
  ])

  const search = el(doc, 'input', { attrs: { type: 'search', 'aria-label': 'Search features and settings', placeholder: 'Search features and settings', autocomplete: 'off', spellcheck: 'false' } })
  const found = el(doc, 'p', { class: 'sr', attrs: { role: 'status' } })
  const tabs = [{ id: ALL, title: 'All' }, ...groups].map(({ id, title }) => ({
    id,
    button: el(doc, 'button', { text: title, attrs: { type: 'button' }, onClick: () => choose(id) }),
  }))
  const noneText = el(doc, 'p')
  const none = el(doc, 'div', { class: 'none' }, [
    noneText,
    el(doc, 'button', {
      class: 'btn',
      text: 'Clear search',
      attrs: { type: 'button' },
      onClick() {
        choose(ALL)
        search.focus()
      },
    }),
  ])

  const filter = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
    const searching = words.length > 0
    let hits = 0
    for (const group of groups) {
      let inGroup = 0
      for (const item of group.items) {
        const hit = searching ? words.every((w) => item.words.includes(w)) : tab === ALL || tab === group.id
        item.element.hidden = !hit
        if (hit) inGroup++
      }
      group.element.hidden = inGroup === 0
      hits += inGroup
    }
    for (const { id, button } of tabs) button.setAttribute('aria-pressed', String(id === (searching ? ALL : tab)))
    none.hidden = hits > 0
    setText(noneText, hits > 0 ? '' : `Nothing found for “${search.value.trim()}”.`)
    setText(found, searching ? (hits === 1 ? '1 result' : `${hits} results`) : '')
  }
  const choose = (id: string) => {
    tab = id
    search.value = ''
    filter()
    if (win.location.pathname === PAGE_PATH) win.history.replaceState(win.history.state, '', id === ALL ? PAGE_PATH : `${PAGE_PATH}?tab=${id}`)
  }
  search.addEventListener('input', filter)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || search.value === '') return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    filter()
  })

  const barText = el(doc, 'p')
  const barButton = el(doc, 'button', { class: 'btn primary', attrs: { type: 'button' }, onClick: () => actions.primary() })
  const bar = el(doc, 'div', { class: 'bar' }, [el(doc, 'div', {}, [barText, barButton])])

  const page = el(doc, 'div', { class: 'page', attrs: { role: 'region', 'aria-labelledby': 'title' } }, [
    el(doc, 'div', { class: 'inner' }, [
      el(doc, 'div', { class: 'top' }, [el(doc, 'div', {}, [heading, versions, ...(spec.note ? [el(doc, 'p', { class: 'small quiet', text: spec.note })] : [])]), back]),
      status,
      choice.element,
      el(doc, 'div', { class: 'tools' }, [
        el(doc, 'div', { class: 'search' }, [icon(doc, 18, [['circle', { cx: '11', cy: '11', r: '7' }], ['path', { d: 'M20 20l-4-4' }]]), search]),
        el(doc, 'div', { class: 'tabs', attrs: { role: 'group', 'aria-label': 'Show' } }, tabs.map((t) => t.button)),
        found,
      ]),
      ...groups.map((g) => g.element),
      none,
    ]),
    bar,
  ])
  host.root.append(page)
  filter()

  host.element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    spec.leave()
  })

  const reveal = (id: string) => {
    const card = cards.find((c) => c.id === id)
    if (!card) return
    if (search.value !== '' || (tab !== ALL && card.element.hidden)) choose(ALL)
    card.element.scrollIntoView({ block: 'center' })
    card.heading.focus({ preventScroll: true })
    card.element.classList.remove('found')
    void card.element.offsetWidth
    card.element.classList.add('found')
  }

  const refresh = () => {
    if (!visible) return
    const model = actions.model()
    const stopped = model.modules.some((m) => m.run.kind === 'stopped')
    const broken = model.modules.filter((m) => m.run.kind !== 'unavailable' && troubleText(m) !== null)
    setText(versions, model.versions)
    setText(headline, model.status.text)
    status.classList.toggle('warn', model.status.warn)
    const sign = model.status.warn ? bad : good
    if (!sign.isConnected) status.firstElementChild?.replaceWith(sign)
    if (troubles.dataset.ids !== broken.map((m) => m.id).join()) {
      troubles.dataset.ids = broken.map((m) => m.id).join()
      troubles.replaceChildren(...broken.map((m) => el(doc, 'li', {}, [el(doc, 'button', { class: 'link', text: m.title, attrs: { type: 'button' }, onClick: () => reveal(m.id) })])))
    }
    troubles.hidden = newer.hidden = broken.length === 0
    checked.hidden = model.checked === null
    setText(checked, model.checked ?? '')
    again.hidden = !stopped || model.primary === null
    setText(again, model.primary ?? '')
    bar.hidden = stopped || model.primary === null
    setText(barText, 'Saved. A reload of the app applies your changes.')
    setText(barButton, model.primary ?? '')
    for (const module of model.modules) cards.find((c) => c.id === module.id)?.update(module)
    choice.update(model)
    for (const setting of general) setting.update(model)
  }

  return {
    element: host.element,
    refresh,
    shown(as) {
      visible = true
      back.hidden = as === 'route'
      refresh()
      actions.opened()
      win.requestAnimationFrame(() => {
        if (!visible) return
        if (target) reveal(target)
        else heading.focus({ preventScroll: true })
        target = null
      })
    },
    hidden() {
      visible = false
      actions.closed()
    },
    show(feature) {
      if (visible) reveal(feature)
      else target = feature
    },
  }
}
