import type { ReadyApi } from '../../../loader/src/api.ts'
import { RequestError } from '../../../loader/src/public-api.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { findComponent, type AppComponent } from '../../shared/components.ts'
import { loadVersions, type Version } from '../../shared/content.ts'
import { button } from '../../shared/window.ts'
import { compare, contentsOf, type Difference, type Update } from './contents.ts'
import { picture } from './list.ts'
import type { Names } from './names.ts'
import { strings } from './strings.ts'

type Section = 'added' | 'gone' | 'updated'

interface Change {
  from: string
  to: string
  versions: [Version, Version] | null
  difference: Difference | null
  lacking: string | null
  state: 'loading' | 'ready' | 'failed'
  open: Set<Section>
}

const CARD = 'pack-content-update'
const TITLE = 'instances.updater-modal.header-modpack'
const FEW = { added: 6, gone: 6, updated: 3 }
const SPACE_FOR_MORE = 88
const GAP = 6

function optionOf(list: Element, number: string, versions: Version[]): Version | undefined {
  const named = versions.filter(({ version_number }) => version_number === number)
  if (named.length < 2) return named[0]
  const options = [...list.querySelectorAll('[role=option]')].filter((option) => option.querySelector('.truncate')?.textContent?.trim() === number)
  return options.length === named.length ? named[options.findIndex((option) => option.getAttribute('aria-selected') === 'true')] : undefined
}

export function showUpdates(api: ReadyApi, names: Names, failed: (e: unknown) => void): void {
  let updater: { list: Element; component: AppComponent } | null = null
  let body: Element | null = null
  let change: Change | null = null
  const changes = new Map<string, Change>()

  const forget = () => {
    body = change = null
  }
  const look = (): { from: string; to: Version; versions: Version[]; body: Element } | null => {
    if (updater && !updater.list.isConnected) updater = null
    const modal = [...document.body.children].find((root) => root.hasAttribute('data-modal-root') && root.querySelector('[role=listbox]'))
    const list = modal?.querySelector('[role=listbox]')
    const pane = modal?.querySelector('[aria-live=polite]')
    const number = pane?.querySelector('.text-xl')?.textContent?.trim()
    const place = pane?.querySelector('.overflow-y-auto')
    const title = api.t(TITLE)
    if (!list || !modal || !number || !place || ![...modal.querySelectorAll('.text-lg')].some((one) => one.textContent?.trim() === title)) return null
    if (updater?.list !== list) {
      const component = findComponent(({ props }) => props.projectType === 'modpack' && typeof props.currentVersionId === 'string' && Array.isArray(props.versions) && props.versions.some((version: Version) => version.version_number === number))
      updater = component && { list, component }
    }
    const { versions, currentVersionId } = (updater?.component.props ?? {}) as { versions?: Version[]; currentVersionId?: string }
    const to = versions && optionOf(list, number, versions)
    return versions && to && currentVersionId && currentVersionId !== to.id ? { from: currentVersionId, to, versions, body: place } : null
  }

  const settle = (of: Change, versions: [Version, Version]) => {
    const [before, after] = [contentsOf(versions[0]), contentsOf(versions[1])]
    of.versions = versions
    of.lacking = before.complete ? (after.complete ? null : versions[1].version_number) : versions[0].version_number
    if (before.complete && after.complete) of.difference = compare(before, after)
  }
  const first = (updates: Update[], open: boolean): Update[] => {
    const byProject = new Map(updates.map((update) => [update.project, update]))
    const all = names.sorted(byProject.keys()).flatMap((project) => byProject.get(project) ?? [])
    return open ? all : all.slice(0, FEW.updated)
  }
  const redraw = (of: Change) => {
    if (change === of) card.refresh()
  }
  let fillNumbers: Array<() => void> = []
  const loadNumbers = async (of: Change) => {
    const { updated } = of.difference ?? { updated: [] }
    await names.loadNumbers(first(updated, of.open.has('updated')).flatMap(({ from, to }) => [from, to])).catch(failed)
    if (change === of) for (const fill of fillNumbers) fill()
  }
  const load = async (of: Change) => {
    of.state = 'loading'
    try {
      if (!of.versions) {
        const answer = await loadVersions(api, [of.from, of.to])
        const [before, after] = [answer.get(of.from), answer.get(of.to)]
        if (!before || !after) throw new RequestError(404, 'version not found')
        settle(of, [before, after])
        redraw(of)
      }
      if (change !== of) return void changes.delete(`${of.from} ${of.to}`)
      if (of.difference) {
        const { added, gone, updated } = of.difference
        await names.loadProjects([...added, ...gone, ...updated.map(({ project }) => project)])
      }
      of.state = 'ready'
    } catch (e) {
      of.state = 'failed'
      failed(e)
    }
    redraw(of)
    if (change === of && of.state === 'ready') await loadNumbers(of)
  }

  api.onDomChange(() => {
    const now = look()
    if (!now) return forget()
    body = now.body
    if (change?.from === now.from && change.to === now.to.id) return
    const key = `${now.from} ${now.to.id}`
    const known = changes.get(key)
    change = known ?? { from: now.from, to: now.to.id, versions: null, difference: null, lacking: null, state: 'loading', open: new Set() }
    if (known?.state === 'ready') void loadNumbers(known)
    if (known && known.state !== 'failed') return
    changes.set(key, change)
    const before = now.versions.find(({ id }) => id === now.from)
    if (!change.versions && before?.dependencies && now.to.dependencies) settle(change, [before, now.to])
    void load(change)
  })
  api.onDispose(() => {
    updater = null
    forget()
  })

  const chip = (id: string) => {
    const project = names.project(id)
    return el(document, 'span', { class: 'modranth-update-chip' }, [picture(project?.icon ?? null, 'small'), el(document, 'span', { class: 'modranth-cut', text: project?.title ?? strings.unnamed })])
  }
  const blank = (name: string) => el(document, 'span', { class: `modranth-content-blank ${name}` })
  const section = (name: Section, title: string, kind: string, children: HTMLElement[]) =>
    el(document, 'section', { attrs: { tabindex: '-1', 'aria-label': title, 'data-section': name } }, [el(document, 'h5', { class: kind, text: title }), ...children])

  const card = api.island({
    id: CARD,
    key: () => (change ? `${change.from} ${change.to}` : ''),
    place: () => (change?.versions && body?.isConnected ? { parent: body, before: body.firstChild } : null),
    render(element) {
      fillNumbers = []
      const of = change
      if (!of?.versions) return
      const [before, after] = of.versions
      const older = Date.parse(after.date_published) < Date.parse(before.date_published)
      const { added, gone, updated, filesAdded, filesGone } = of.difference ?? { added: [], gone: [], updated: [], filesAdded: 0, filesGone: 0 }
      const tag = (kind: string, text: string, count: number) => (count ? [el(document, 'span', { class: `modranth-tag ${kind}`, text })] : [])
      element.className = 'modranth-update'
      element.setAttribute('role', 'region')
      element.setAttribute('aria-live', 'off')
      element.setAttribute('aria-label', older ? strings.olderTitle : strings.updateTitle)
      element.append(
        el(document, 'h4', {}, [
          el(document, 'span', { class: 'grow', text: older ? strings.olderTitle : strings.updateTitle }),
          ...tag('good', strings.newCount({ count: added.length }), added.length),
          ...tag('bad', strings.goneCount({ count: gone.length }), gone.length),
          ...tag('', (older ? strings.changedCount : strings.updatedCount)({ count: updated.length }), updated.length),
        ]),
      )
      const more = (name: Section, count: number) =>
        button(
          strings.more({ count }),
          () => {
            of.open.add(name)
            const next = draw[name]()
            element.querySelector(`[data-section=${name}]`)?.replaceWith(next)
            next.focus({ preventScroll: true })
            if (name === 'updated') void loadNumbers(of)
          },
          'quiet',
        )
      const chips = (name: 'added' | 'gone', ids: string[]) => {
        const open = of.open.has(name)
        const row = el(document, 'div', { class: `modranth-update-chips${open ? ' open' : ''}` })
        if (of.state === 'loading') {
          row.append(...ids.slice(0, 3).map(() => blank('chip')))
          return row
        }
        const sorted = names.sorted(ids)
        const all = (open ? sorted : sorted.slice(0, FEW[name])).map(chip)
        row.append(...all)
        if (open) return row
        queueMicrotask(() => {
          const space = row.clientWidth
          let used = 0
          let fitting = 0
          for (const one of all) {
            used += one.offsetWidth + (fitting ? GAP : 0)
            if (used > space - (fitting + 1 < ids.length ? SPACE_FOR_MORE : 0)) break
            fitting++
          }
          for (const one of all.slice(Math.max(1, fitting))) one.remove()
          const left = ids.length - Math.max(1, fitting)
          if (left) row.append(more(name, left))
        })
        return row
      }
      const line = ({ project, from, to }: Update) => {
        const known = names.project(project)
        const numbers = el(document, 'span', { class: 'modranth-cut' })
        const fill = () => {
          const [old, next] = [names.number(from), names.number(to)]
          if (old && next) numbers.textContent = old === next ? next : strings.fromTo({ from: old, to: next })
        }
        fill()
        fillNumbers.push(fill)
        return el(document, 'div', { class: 'modranth-update-line' }, [
          picture(known?.icon ?? null, 'small'),
          el(document, 'span', { class: 'grow modranth-cut', text: known?.title ?? strings.unnamed }),
          numbers,
        ])
      }
      const draw: Record<Section, () => HTMLElement> = {
        added: () => section('added', strings.new, 'good', [chips('added', added)]),
        gone: () => section('gone', strings.gone, 'bad', [chips('gone', gone)]),
        updated() {
          const open = of.open.has('updated')
          const lines = of.state === 'loading' ? updated.slice(0, FEW.updated).map(() => el(document, 'div', { class: 'modranth-update-line' }, [blank('small'), blank('line')])) : first(updated, open).map(line)
          const left = open ? 0 : updated.length - lines.length
          return section('updated', older ? strings.changed : strings.updated, '', [...lines, ...(left > 0 ? [more('updated', left)] : [])])
        },
      }
      if (of.state === 'failed') {
        element.append(el(document, 'div', { class: 'modranth-update-note modranth-line' }, [el(document, 'span', { class: 'grow', text: strings.namesFailed }), button(strings.again, () => (void load(of), redraw(of)), 'small')]))
        return
      }
      if (added.length) element.append(draw.added())
      if (gone.length) element.append(draw.gone())
      if (updated.length) element.append(draw.updated())
      const files = [...(filesAdded ? [strings.filesNew({ count: filesAdded })] : []), ...(filesGone ? [strings.filesGone({ count: filesGone })] : [])]
      const nothing = !added.length && !gone.length && !updated.length
      const notes = of.lacking !== null ? [strings.cannotCompare({ version: of.lacking })] : [...(nothing ? [strings.same] : []), ...files]
      if (notes.length) element.append(el(document, 'p', { class: 'modranth-update-note', text: notes.join(' ') }))
    },
  })
}
