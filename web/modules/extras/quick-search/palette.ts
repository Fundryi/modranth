import type { ReadyApi } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { RequestError } from '../../../loader/src/public-api.ts'
import { language } from '../../../loader/src/texts.ts'
import { onCdn } from '../../shared/cdn.ts'
import { openBrowse } from './browse.ts'
import type { Creator, User, Works } from './creators.ts'
import { creatorsFrom, mayNameCreator, startsWith, usersPath, worksPath } from './creators.ts'
import type { Link, Place, RemoteLink } from './here.ts'
import { placeOf, placesHere, placeSoon, readLink } from './here.ts'
import type { IconName } from './icons.ts'
import { icon } from './icons.ts'
import type { RecentSearch } from './recent.ts'
import { addRecent, readRecent, removeRecent } from './recent.ts'
import { kindNames, strings, typeName, typePlural } from './strings.ts'
import type { Chip, Tags, TypeId } from './tags.ts'
import { TYPES, browseQuery, chipsFor, hitType, sameChip, searchPath } from './tags.ts'

const DEBOUNCE_MS = 250
const MIN_LENGTH = 2
const MAX_PROJECTS = 6
const MAX_FILTERS = 4

interface Hit {
  project_id: string
  project_type: string
  all_project_types?: string[]
  title: string
  icon_url?: string | null
  downloads?: number
}

interface Row {
  key: string
  content: Array<Node | string>
  run(): void
  remove?: () => void
  removeLabel?: string
  isFromModrinth?: boolean
}

interface PaletteContext {
  app: ReadyApi
  loadTags(): Promise<Tags>
  blur: boolean
  close(): void
  onResults(count: number | null, error: string | null): void
}

const compact = (count: number) => new Intl.NumberFormat(language(), { notation: 'compact', maximumFractionDigits: 2 }).format(count)

function el<K extends keyof HTMLElementTagNameMap>(tag: K, classes = '', attributes: Record<string, string> = {}, children: Array<Node | string> = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (classes) node.className = classes
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
  node.append(...children)
  return node
}

function iconButton(label: string, classes: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', `modranth-quick-search-button ${classes}`, { type: 'button', 'aria-label': label }, [icon('close', 'size-4')])
  button.addEventListener('click', onClick)
  return button
}

const framed = (drawn: SVGSVGElement) => el('span', 'modranth-quick-search-icon flex size-10 shrink-0 items-center justify-center text-secondary', {}, [drawn])

function pictureOf(url: string | null | undefined, name: IconName = 'project'): HTMLElement {
  const placeholder = () => framed(icon(name, 'size-5'))
  if (!url) return placeholder()
  const image = el('img', 'modranth-quick-search-icon size-10 shrink-0 object-cover', { src: url, alt: '' })
  image.addEventListener('error', () => image.replaceWith(placeholder()))
  return image
}

const lead = (name: IconName) => el('span', 'modranth-quick-search-lead', {}, [icon(name, 'size-5 shrink-0 text-secondary')])

const twoLines = (title: string, kind: string) => el('span', 'flex min-w-0 flex-1 flex-col', {}, [el('span', 'truncate font-semibold text-contrast', {}, [title]), el('span', 'truncate text-sm text-secondary', {}, [kind])])

export function renderPalette(root: HTMLElement, { app, loadTags, blur, close, onResults }: PaletteContext): { input: HTMLInputElement; stop(): void } {
  let type: TypeId | null = null
  let chips: Chip[] = []
  let tags: Tags | null = null
  let hits: Hit[] = []
  let creators: Creator[] = []
  let areCreatorsPending = false
  let settled = true
  let failed = false
  let link: Link | null = null
  let behind: Place | null = null
  let isLookingUp = false
  let opensWhenFound = false
  let trouble = ''
  let rows: Row[] = []
  let selected: string | null = null
  let moved = false
  let search = 0
  let timer = 0
  let alive = true

  const text = () => input.value.trim()
  const tagName = (chip: Chip) => {
    if (chip.kind === 'version') return chip.value
    const id = `tag.${chip.kind}.${chip.value}`
    const name = app.t(id)
    return name === id ? chip.value.replace(/(^|-)(\w)/g, (_, dash: string, letter: string) => (dash && ' ') + letter.toUpperCase()) : name
  }

  const input = el('input', 'min-w-0 appearance-none !min-h-0 !border-0 !bg-transparent !p-0 font-medium text-primary !shadow-none !outline-none placeholder:text-secondary focus:text-contrast focus:ring-0 flex-1 text-base', {
    type: 'text',
    role: 'combobox',
    placeholder: strings.placeholder,
    'aria-label': strings.title,
    'aria-autocomplete': 'list',
    'aria-expanded': 'false',
    'aria-controls': 'modranth-quick-search-list',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: '256',
  })
  const clearText = iconButton(strings.clearText, 'text-secondary hover:text-contrast', () => {
    input.value = ''
    changed()
  })
  const chipSlot = el('span', 'modranth-quick-search-chips')
  const field = el(
    'div',
    'modranth-quick-search-field group/input min-w-0 touch-manipulation border font-medium text-primary transition-[background-color,border-color,box-shadow,color] focus-within:text-contrast focus-within:ring-4 focus-within:ring-brand-shadow flex flex-wrap items-center gap-2 rounded-[14px] px-4 border-surface-5 bg-surface-4 shadow-[0_1px_1px_rgba(0,0,0,0.12)]',
    {},
    [icon('search', 'size-5 shrink-0 text-secondary'), chipSlot, input, clearText],
  )
  const typeButtons = [null, ...TYPES].map((id) => {
    const button = el('button', 'modranth-quick-search-button modranth-quick-search-type flex shrink-0 items-center justify-center whitespace-nowrap text-sm font-semibold', { type: 'button' }, [id ? typePlural[id] : strings.allTypes])
    button.addEventListener('click', () => setType(id))
    return { id, button }
  })
  const typeSwitch = el('div', 'modranth-quick-search-types flex flex-wrap max-w-full self-start border border-surface-5 gap-1 rounded-[14px] p-[3px]', { role: 'group', 'aria-label': strings.types }, typeButtons.map((t) => t.button))
  const clearRecent = el('button', 'modranth-quick-search-button text-sm font-medium text-secondary hover:text-contrast', { type: 'button' }, [strings.clear])
  clearRecent.addEventListener('click', () => {
    removeRecent(app)
    drawRows()
    input.focus()
  })
  const recentHead = el('div', 'modranth-quick-search-head flex items-center justify-between gap-2 px-3', {}, [el('span', 'text-sm font-semibold text-secondary', {}, [strings.recent]), clearRecent])
  const status = el('p', 'modranth-quick-search-status m-0 px-3 py-2 text-sm text-secondary', { role: 'status' })
  const list = el('div', 'flex flex-col', { id: 'modranth-quick-search-list', role: 'listbox', 'aria-label': strings.results })
  const panel = el('div', 'modranth-quick-search-panel flex flex-col gap-3 bg-bg-raised rounded-2xl border border-surface-5 p-4', { role: 'dialog', 'aria-modal': 'true', 'aria-label': strings.title }, [
    field,
    typeSwitch,
    el('div', 'modranth-quick-search-body flex flex-col min-h-0 flex-1 overflow-y-auto', {}, [recentHead, status, list]),
  ])
  root.append(el('div', `modranth-quick-search-overlay${blur ? ' modranth-quick-search-blur' : ''}`), el('div', 'modranth-quick-search-drag', { 'data-tauri-drag-region': '' }), panel)

  const remember = () => addRecent(app, { text: text(), type, chips })
  const runBrowse = () => {
    remember()
    const target = type ?? 'mod'
    const query = browseQuery(text(), target, chips)
    close()
    openBrowse(app, target, query)
  }
  const runProject = (hit: Hit) => {
    remember()
    close()
    app.push({ path: `/project/${encodeURIComponent(hit.project_id)}` })
  }

  function setType(next: TypeId | null) {
    if (tags) {
      const options = chipsFor(tags, next ?? 'mod')
      chips = chips.flatMap((chip) => options.find((o) => sameChip(o, chip)) ?? [])
    }
    type = next
    changed()
  }

  function restore(recent: RecentSearch) {
    input.value = recent.text
    type = recent.type
    chips = [...recent.chips]
    changed()
  }

  function filterRows(): Row[] {
    const wanted = text().toLowerCase()
    if (wanted.length < MIN_LENGTH) return []
    const filterRow = (key: string, name: IconName, label: string, kind: string, run: () => void): Row => ({
      key,
      content: [lead(name), el('span', 'min-w-0 flex-1 truncate font-semibold text-contrast', {}, [label]), el('span', 'shrink-0 text-sm text-secondary', {}, [kind])],
      run() {
        input.value = ''
        run()
      },
    })
    const types = TYPES.filter((id) => id !== type && [id, typePlural[id].toLowerCase()].some((name) => name.startsWith(wanted)))
    const options = tags ? chipsFor(tags, type ?? 'mod').filter((o) => !chips.some((c) => sameChip(c, o)) && [o.value.toLowerCase(), tagName(o).toLowerCase()].some((name) => name.startsWith(wanted))) : []
    return [
      ...types.map((id) => filterRow(`type:${id}`, 'project', typePlural[id], kindNames.type, () => setType(id))),
      ...options.map((chip) =>
        filterRow(`${chip.kind}:${chip.value}`, 'tag', tagName(chip), kindNames[chip.kind], () => {
          chips = [...chips, chip]
          changed()
        }),
      ),
    ].slice(0, MAX_FILTERS)
  }

  function projectRow(hit: Hit): Row {
    const kind = hit.project_type
    const downloads = hit.downloads && kind !== 'server' ? [el('span', 'flex shrink-0 items-center gap-2 text-primary', { 'aria-label': strings.downloads({ count: hit.downloads }) }, [icon('download', 'size-5 shrink-0'), el('span', 'font-medium', {}, [compact(hit.downloads)])])] : []
    return {
      key: `project:${hit.project_id}`,
      isFromModrinth: true,
      content: [pictureOf(onCdn(hit.icon_url) ? hit.icon_url : null), twoLines(hit.title, typeName[kind as keyof typeof typeName] ?? ''), ...downloads],
      run: () => runProject(hit),
    }
  }

  const creatorRow = (creator: Creator): Row => ({
    key: `creator:${creator.id}`,
    isFromModrinth: true,
    content: [pictureOf(onCdn(creator.picture) ? creator.picture : null, 'user'), twoLines(creator.name, creator.made)],
    run() {
      remember()
      close()
      app.push({ path: `/user/${encodeURIComponent(creator.name)}` })
    },
  })

  function placeRow(place: Place): Row {
    const picture = place.picture && 'shapes' in place.picture ? framed(icon(place.picture.shapes, 'size-5')) : pictureOf(place.picture?.url)
    return {
      key: place.key,
      content: [picture, twoLines(place.title, place.kind)],
      run() {
        if (isLookingUp) {
          opensWhenFound = true
          return
        }
        close()
        place.open()
      },
    }
  }

  function recentRow(recent: RecentSearch, index: number): Row {
    const names = [...(recent.type ? [typePlural[recent.type]] : []), ...recent.chips.map(tagName)]
    const label = recent.text || names.join(', ')
    return {
      key: `recent:${index}`,
      content: [
        lead('recent'),
        el('span', 'min-w-0 truncate font-semibold text-contrast', {}, [label]),
        ...(recent.text && names.length ? [el('span', 'modranth-quick-search-names truncate text-sm text-secondary', {}, [names.join(', ')])] : []),
      ],
      run: () => restore(recent),
      removeLabel: strings.remove({ label }),
      remove() {
        removeRecent(app, recent)
        drawRows()
        input.focus()
      },
    }
  }

  function paintSelection(scroll: boolean) {
    let active: Element | null = null
    for (const option of list.querySelectorAll('[role=option]')) {
      const on = option.getAttribute('data-key') === selected
      option.setAttribute('aria-selected', String(on))
      if (on) active = option
    }
    if (active) input.setAttribute('aria-activedescendant', active.id)
    else input.removeAttribute('aria-activedescendant')
    if (scroll) active?.scrollIntoView({ block: 'nearest' })
  }

  const searchLabel = () => {
    if (text()) return strings.searchTextIn({ text: text(), type: type ?? 'mod' })
    return type ? strings.searchIn({ type }) : strings.openMods
  }

  function drawRows() {
    const idle = !text() && !chips.length && !type
    const recents = idle ? readRecent(app) : []
    const searchRow: Row = {
      key: 'search',
      content: [lead('search'), el('span', 'min-w-0 flex-1 truncate font-semibold text-contrast', {}, [searchLabel()])],
      run: runBrowse,
    }
    const here = link || type || chips.length || text().length < MIN_LENGTH ? [] : placesHere(app, text())
    rows = link ? (behind ? [placeRow(behind)] : []) : idle ? recents.map(recentRow) : [...filterRows(), ...here.map(placeRow), ...hits.map(projectRow), ...creators.map(creatorRow), searchRow]
    if (!moved || !rows.some((r) => r.key === selected)) {
      moved = false
      const first = rows[0]
      const isEarly = first === searchRow ? areCreatorsPending : first?.isFromModrinth && !settled
      selected = first && !isEarly ? first.key : null
    }
    recentHead.hidden = !recents.length
    const line = link ? trouble : idle ? (recents.length ? '' : strings.hint) : failed ? strings.failed : settled && text().length >= MIN_LENGTH && !hits.length && !here.length ? strings.noResults : ''
    if (status.textContent !== line) status.textContent = line
    input.setAttribute('aria-expanded', String(rows.length > 0))
    list.replaceChildren(
      ...rows.map((row, index) => {
        const option = el('div', 'modranth-quick-search-option flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-3 py-2', { role: 'option', id: `modranth-quick-search-option-${index}`, 'data-key': row.key }, row.content)
        option.addEventListener('click', row.run)
        option.addEventListener('pointermove', () => {
          if (selected === row.key) return
          selected = row.key
          moved = true
          paintSelection(false)
        })
        if (!row.remove) return option
        return el('div', 'flex items-center', { role: 'presentation' }, [option, iconButton(row.removeLabel ?? '', 'modranth-quick-search-remove text-secondary hover:text-contrast', row.remove)])
      }),
    )
    paintSelection(false)
  }

  async function follow(remote: RemoteLink) {
    const id = search
    try {
      const place = await placeOf(app, remote)
      if (!alive || id !== search) return
      behind = place
      isLookingUp = false
      if (opensWhenFound) return placeRow(place).run()
    } catch (e) {
      if (!alive || id !== search) return
      const missing = e instanceof RequestError && e.status === 404
      behind = null
      isLookingUp = false
      trouble = missing ? strings.linkNotFound : strings.linkFailed
      if (!missing) app.loadFailed('link', e)
    }
    drawRows()
  }

  async function load() {
    const id = ++search
    const wanted = text()
    let next: Hit[] = []
    let error: string | null = null
    try {
      const answer = await app.publicApi.get<{ hits: Hit[] }>(searchPath(wanted, type, chips, MAX_PROJECTS))
      if (!Array.isArray(answer.hits)) throw new Error('search answer without hits')
      next = answer.hits.map((hit) => ({ ...hit, project_type: hitType(hit, type) }))
    } catch (e) {
      error = message(e)
      app.loadFailed('search results', e)
    }
    if (!alive || id !== search) return
    hits = next
    settled = true
    failed = error !== null
    onResults(failed ? null : hits.length, error)
    drawRows()
  }

  async function loadCreators(projects: Promise<void>) {
    const id = search
    const wanted = text()
    let next: Creator[] = []
    try {
      const users = await app.publicApi.get<User[]>(usersPath(wanted))
      if (!alive || id !== search) return
      const path = worksPath(users)
      if (path) next = creatorsFrom(wanted, users, await app.publicApi.get<Works>(path))
    } catch (e) {
      app.loadFailed('creators', e)
    }
    await projects
    if (!alive || id !== search) return
    creators = next
    areCreatorsPending = false
    drawRows()
  }

  function changed(event?: Event) {
    window.clearTimeout(timer)
    search++
    moved = false
    failed = false
    link = readLink(text())
    behind = link && placeSoon(app, link)
    const remote = link?.kind === 'project' || link?.kind === 'version' ? link : null
    isLookingUp = !!remote
    opensWhenFound = false
    trouble = link && !behind ? strings.linkNotFound : ''
    settled = !!link || text().length < MIN_LENGTH
    if (settled) hits = []
    areCreatorsPending = !link && !type && !chips.length && mayNameCreator(text())
    creators = areCreatorsPending ? creators.filter(({ name }) => startsWith(name, text())) : []
    if (remote) timer = window.setTimeout(() => void follow(remote), (event as InputEvent | undefined)?.inputType === 'insertFromPaste' ? 0 : DEBOUNCE_MS)
    else if (!settled)
      timer = window.setTimeout(() => {
        const projects = load()
        if (areCreatorsPending) void loadCreators(projects)
      }, DEBOUNCE_MS)
    clearText.hidden = !input.value
    chipSlot.replaceChildren(
      ...chips.map((chip) =>
        el('span', 'inline-flex h-7 max-w-full items-center overflow-hidden rounded-lg border text-sm font-semibold border-brand bg-brand-highlight text-brand', { 'data-chip': chip.kind }, [
          el('span', 'truncate pl-2', {}, [tagName(chip)]),
          iconButton(strings.remove({ label: tagName(chip) }), 'modranth-quick-search-chip-remove', () => {
            chips = chips.filter((c) => c !== chip)
            changed()
          }),
        ]),
      ),
    )
    for (const { id, button } of typeButtons) button.setAttribute('aria-pressed', String(id === type))
    drawRows()
    input.focus()
  }

  function move(step: number) {
    if (!rows.length) return
    const at = rows.findIndex((r) => r.key === selected)
    const next = at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length
    selected = rows[next]!.key
    moved = true
    paintSelection(true)
    input.focus()
  }

  function onKeydown(event: KeyboardEvent) {
    event.stopPropagation()
    if (event.isComposing) return
    if (event.key === 'ArrowDown') move(1)
    else if (event.key === 'ArrowUp') move(-1)
    else if (event.key === 'Tab') {
      const stops = [...panel.querySelectorAll<HTMLElement>('input,button')].filter((e) => e.getClientRects().length)
      const at = stops.indexOf(document.activeElement as HTMLElement)
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
    } else if (event.key === 'Enter' && event.target === input) {
      const row = rows.find((r) => r.key === selected)
      if (row) row.run()
      else if (rows.length) runBrowse()
    } else if (event.key === 'Backspace' && event.target === input && !input.value && !event.repeat && (chips.length || type)) {
      if (chips.length) chips = chips.slice(0, -1)
      else type = null
      changed()
    } else return
    event.preventDefault()
  }

  root.addEventListener('keydown', onKeydown)
  root.addEventListener('mousedown', (event) => {
    if (event.target !== input) event.preventDefault()
    if (!panel.contains(event.target as Node)) close()
  })
  input.addEventListener('input', changed)
  changed()
  loadTags().then(
    (loaded) => {
      tags = loaded
      if (alive) drawRows()
    },
    (e: unknown) => {
      if (!alive) return
      onResults(null, message(e))
      app.loadFailed('filters', e)
    },
  )
  return {
    input,
    stop() {
      alive = false
      window.clearTimeout(timer)
    },
  }
}
