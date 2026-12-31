import type { ReadyApi } from '../../../loader/src/api.ts'
import { drawing, el, icon } from '../../../loader/src/ui/dom.ts'
import { BOX } from '../../shared/icons.ts'
import type { Contents } from './contents.ts'
import type { Kind, Names, Project } from './names.ts'
import { strings } from './strings.ts'
import { link } from './tab.ts'

export interface Visit {
  kind: Kind | null
  query: string
  top: number
}

const STEP = 40
const AHEAD = '1000000px 0px 1000px 0px'
const KINDS: Array<[Kind, () => string]> = [
  ['mod', () => strings.mods],
  ['resourcepack', () => strings.resourcePacks],
  ['shader', () => strings.shaders],
]

export const picture = (url: string | null, size: string): HTMLElement =>
  url ? el(document, 'img', { class: `modranth-content-icon ${size}`, attrs: { src: url, alt: '', loading: 'lazy', decoding: 'async' } }) : el(document, 'span', { class: `modranth-content-icon ${size}` }, [icon(document, size === 'big' ? 22 : 12, BOX)])

const magnifier = () =>
  drawing(document, { width: '20', height: '20', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'aria-hidden': 'true' }, [
    ['circle', { cx: '11', cy: '11', r: '8' }],
    ['path', { d: 'm21 21-4.3-4.3' }],
  ])

export function searchField(count: number, value: string, onInput: (value: string) => void): HTMLElement {
  const input = el(document, 'input', { attrs: { type: 'text', placeholder: strings.search({ count }), 'aria-label': strings.search({ count }), autocomplete: 'off', spellcheck: 'false' } })
  input.value = value
  input.addEventListener('input', () => onInput(input.value))
  return el(document, 'label', { class: 'modranth-content-search' }, [magnifier(), input])
}

export function drawList(api: ReadyApi, spec: { contents: Contents; names: Names; visit: Visit; query: Record<string, string>; head: HTMLElement; onUnmount(fn: () => void): void }): HTMLElement {
  const { contents, names, visit, head } = spec
  const all = names.sorted(contents.projects.keys()).flatMap((id) => names.project(id) ?? [])
  const viewport = document.querySelector<HTMLElement>('.app-viewport')
  const present = KINDS.filter(([kind]) => all.some((project) => project.kind === kind))
  const rows = el(document, 'ul', { class: 'modranth-content-rows' })
  const end = el(document, 'li', { attrs: { 'aria-hidden': 'true' } })
  const nothing = el(document, 'p', { class: 'modranth-content-message', attrs: { role: 'status' } })
  let shown: Project[] = []
  let drawn = 0

  const row = ({ id, slug, title, description, icon: url }: Project): HTMLElement => {
    const listed = contents.projects.get(id)
    const number = listed?.versions.flatMap((version) => names.number(version) ?? []).join(', ')
    const anchor = el(document, 'a', { class: 'modranth-content-row' }, [
      picture(url, 'big'),
      el(document, 'span', { class: 'grow' }, [
        el(document, 'span', { class: 'title' }, [el(document, 'b', { class: 'modranth-cut', text: title }), ...(listed?.optional ? [el(document, 'span', { class: 'modranth-tag', text: strings.optional })] : [])]),
        el(document, 'span', { class: 'modranth-cut', text: description }),
      ]),
      ...(number ? [el(document, 'span', { class: 'number modranth-cut', text: number })] : []),
    ])
    link(api, anchor, { path: `/project/${encodeURIComponent(slug ?? id)}`, query: spec.query })
    return el(document, 'li', {}, [anchor])
  }
  const draw = (until: number) => {
    end.before(...shown.slice(drawn, until).map(row))
    drawn = Math.min(until, shown.length)
  }
  const watch = new IntersectionObserver(
    (entries) => {
      watch.disconnect()
      if (!entries.at(-1)?.isIntersecting) return watch.observe(end)
      draw(drawn + STEP)
      if (drawn < shown.length) watch.observe(end)
    },
    { root: viewport, rootMargin: AHEAD },
  )
  spec.onUnmount(() => watch.disconnect())

  const buttons = new Map(
    present.map(([kind, name]) => {
      const button = el(document, 'button', { attrs: { type: 'button' }, onClick: () => choose(kind) }, [name(), el(document, 'small')])
      const digits = String(all.filter((project) => project.kind === kind).length).length
      button.style.setProperty('--digits', `${digits}ch`)
      return [kind, button]
    }),
  )
  const choose = (kind: Kind) => {
    visit.kind = kind
    update()
  }
  const update = (top = 0) => {
    const wanted = visit.query.trim().toLowerCase()
    const found = wanted ? all.filter(({ title, description }) => title.toLowerCase().includes(wanted) || description.toLowerCase().includes(wanted)) : all
    const kind = buttons.has(visit.kind ?? 'mod') ? (visit.kind ?? 'mod') : present[0]?.[0]
    for (const [one, button] of buttons) {
      button.setAttribute('aria-pressed', String(one === kind))
      button.lastElementChild?.replaceChildren(String(found.filter((project) => project.kind === one).length))
    }
    shown = found.filter((project) => project.kind === kind)
    drawn = 0
    watch.disconnect()
    rows.replaceChildren(end)
    rows.style.setProperty('--rows', String(shown.length))
    rows.hidden = !shown.length
    nothing.textContent = shown.length || !all.length ? '' : strings.noMatch({ query: visit.query.trim() })
    nothing.hidden = !nothing.textContent
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    draw(Math.max(STEP, Math.ceil((top + (viewport?.clientHeight ?? 0)) / (4 * rem))))
    if (drawn < shown.length) watch.observe(end)
  }
  head.replaceChildren(
    searchField(all.length, visit.query, (value) => {
      visit.query = value
      update()
    }),
    ...(present.length > 1 ? [el(document, 'div', { class: 'modranth-content-kinds', attrs: { role: 'group', 'aria-label': strings.kinds } }, [...buttons.values()])] : []),
  )
  update(visit.top)
  return el(document, 'div', {}, [nothing, rows])
}
