import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentManager, type Item } from '../../shared/content.ts'
import { allOff, allOn, answer, asSearch, begin, changes, CHECKS, dependents, find, holdSwitches, isSwitching, missing, othersWereOn, roundsFor, roundsOf, searchKey, SEARCHES, switched, type Mod, type Search } from '../../shared/crash-search.ts'
import { allItems, loadNeeds } from '../../shared/needs.ts'
import { notice, tool } from '../../shared/places.ts'
import { button, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { few, leftText, strings } from './strings.ts'

type Manager = ContentManager & { permissions?(item: Item): { toggle?: boolean } }

interface Game {
  playing?: { value: unknown }
  loading?: { value: unknown }
  stopping?: { value: unknown }
}

interface Running {
  id: string
  manager: Manager
  search: Search
  items: Item[]
}

interface Scan {
  search: Search
  items: Item[]
  there: Map<number, Item>
  wrong: boolean
  gone: Mod[]
}

const LEAST = 4
const BUG: Shape[] = [
  ['path', { d: 'm8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3.003 3.003 0 1 1 6 0v1' }],
  ['path', { d: 'M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9' }],
  ['path', { d: 'M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4' }],
]

const report = { round: null as number | null, end: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let game: Game | undefined
    let loaded: { id: string; search: Search | null } | null = null
    let scanned: Scan | null = null
    let unsaved = false
    let refocus = false

    const page = contentPage(api, {
      arrive() {
        game = api.componentProvide<Game>('modrinth:InstancePageContext')
      },
      leave() {
        game = undefined
        loaded = null
        scanned = null
        unsaved = false
      },
    })
    const read = (id: string): Search | null => asSearch(api.stored<Search>(searchKey(id)))
    const save = (id: string, search: Search | null): boolean => {
      api.store(searchKey(id), search)
      const kept = api.stored<Search>(searchKey(id))
      loaded = { id, search: read(id) }
      return JSON.stringify(kept) === JSON.stringify(search)
    }
    const place = (): { id: string; manager: Manager; search: Search | null } | null => {
      const manager: Manager | null = page.manager()
      const id = manager?.persistKey
      if (!manager || !id || manager.target.value.kind !== 'instance') return null
      if (loaded?.id !== id) loaded = { id, search: read(id) }
      const { search } = loaded
      const items = search?.isDone ? allItems(api, page) : null
      return { id, manager, search: search && items && !missing(search, items).length ? null : search }
    }
    const current = (): Running | null => {
      const at = place()
      const items = at?.search && allItems(api, page)
      return at?.search && items ? { ...at, search: at.search, items } : null
    }
    const canSwitch = (manager: Manager, item: Item) => item.project_type === 'mod' && !!item.file_path && !item.installing && (manager.permissions?.(item).toggle ?? false)
    const switchable = (manager: Manager, items: Item[]) => items.filter((item) => canSwitch(manager, item))
    const gameRuns = () => !!(game?.playing?.value || game?.loading?.value || game?.stopping?.value)

    const redraw = () => {
      const focused = document.activeElement
      line.refresh()
      start.refresh()
      if (!refocus) return
      refocus = false
      if (focused?.isConnected && focused !== document.body) return
      const target = document.querySelector<HTMLElement>('[data-modranth-island=crash-finder-notice]') ?? document.querySelector<HTMLElement>('[data-modranth-island=crash-finder-tool] button')
      target?.focus({ preventScroll: true })
    }
    const carryOut = async ({ id, manager, items }: Running, search: Search) => {
      const release = holdSwitches(id)
      if (!release) return
      refocus = true
      unsaved = !save(id, search)
      if (unsaved) {
        release()
        return redraw()
      }
      const { on, off } = changes(search, items)
      redraw()
      try {
        await Promise.all([off.length ? manager.setEnabled(off, false) : null, on.length ? manager.setEnabled(on, true) : null])
      } catch (e) {
        api.report(`mods not switched (${message(e)})`)
      }
      release()
      refocus = true
      settle()
      redraw()
    }
    const scan = ({ search, items }: Running): Scan => {
      if (scanned?.search === search && scanned.items === items) return scanned
      const there = find(search, items)
      const { on, off } = changes(search, items, there)
      scanned = { search, items, there, wrong: on.length + off.length > 0, gone: search.back ? missing(search, items, there) : [] }
      return scanned
    }
    const settle = () => {
      if (!loaded?.search || isSwitching(loaded.id) || !(loaded.search.back || loaded.search.out?.length)) return
      const now = current()
      if (!now) return
      if (!now.search.back) {
        if (!scan(now).wrong) save(now.id, switched(now.search))
        return
      }
      const { wrong, gone } = scan(now)
      if (wrong || (gone.length && now.search.isDone)) return
      if (gone.length || (!save(now.id, null) && !now.search.isDone)) save(now.id, { ...now.search, isDone: true })
    }
    api.onDomChange(settle)
    api.onStored(SEARCHES, () => {
      loaded = null
      redraw()
    })

    const act = (change: (now: Running) => Search) => () => {
      const now = current()
      if (now && !isSwitching(now.id) && !gameRuns()) void carryOut(now, change(now))
    }
    const putBack = (off: (search: Search) => number[] = () => []) => act(({ search }) => ({ ...search, back: off(search) }))
    const reply = (crashes: boolean) => act(({ search, items }) => answer(search, crashes, items))

    const view = (now: Running) => {
      const { id, manager, search } = now
      const { wrong, gone } = scan(now)
      const kind = search.back ? (wrong ? 'not back' : 'back') : search.end ? search.end : wrong ? 'wrong' : 'round'
      return { kind, switching: isSwitching(id), busy: !!manager.busy?.value, runs: gameRuns(), lost: gone.length }
    }

    const line = notice(api, page, 'crash-finder', {
      shown: () => !!current(),
      key() {
        const now = current()
        return now ? `${JSON.stringify(view(now))} ${now.id} ${now.search.round} ${unsaved}` : ''
      },
      render(element) {
        const now = current()
        if (!now) return
        const { search, id } = now
        const state = view(now)
        const { there, gone } = scan(now)
        const title = (i: number) => search.mods[i]?.title ?? ''
        const started = search.mods.filter((mod) => mod.on).length
        const say = (...parts: Array<Node | string>) => element.append(el(document, 'p', {}, parts))
        const buttons = (...all: HTMLButtonElement[]) => {
          for (const one of all) one.disabled = state.switching || state.busy || state.runs
          element.append(el(document, 'div', { class: 'modranth-line modranth-crash-finder-buttons' }, all))
        }
        const stop = () => {
          const one = button(strings.stop, putBack(), 'small')
          one.classList.add('modranth-crash-finder-stop')
          return one
        }
        const name = (i: number): Node | string => {
          const project = search.mods[i]?.project
          if (!project) return el(document, 'b', { text: title(i) })
          const link = el(document, 'a', { text: title(i), attrs: { href: `/project/${encodeURIComponent(project)}` } })
          link.addEventListener('click', (event) => {
            event.preventDefault()
            api.push({ path: `/project/${encodeURIComponent(project)}`, query: { i: id } })
          })
          return link
        }

        const head = el(document, 'div', { class: 'modranth-line' }, [el(document, 'b', { class: 'grow', text: strings.title })])
        element.classList.add('modranth-crash-finder')
        element.setAttribute('role', 'region')
        element.setAttribute('aria-label', strings.title)
        element.tabIndex = -1
        element.append(head)

        if (!search.end && !search.back) {
          const about = roundsOf(search)
          const bar = el(document, 'div', { class: 'modranth-crash-finder-bar', attrs: { 'aria-hidden': 'true' } }, [el(document, 'span')])
          bar.style.setProperty('--modranth-done', `${Math.round((search.round / about) * 100)}%`)
          head.append(el(document, 'span', { text: strings.round({ round: search.round, about }) }))
          element.append(bar)
        }
        const need = dependents(search).filter((i) => there.has(i)).map(title)
        const needed = need.length > 1 ? strings.neededBy({ count: need.length, mods: few(need) }) : need[0] ? strings.neededByOne({ mod: need[0] }) : ''
        const ends: Record<string, string> = { none: strings.none, never: strings.never, unclear: strings.unclear, changed: strings.changedInSearch }
        const quiet = state.switching ? strings.switching : state.runs ? (state.kind === 'round' ? strings.running : strings.runningEnd) : unsaved ? strings.notSaved : null

        if (state.kind === 'round' || (state.kind === 'wrong' && state.switching)) {
          const off = search.suspects.filter((i) => !search.on.includes(i)).length
          const what = search.check === 'without' ? strings.check({ count: search.suspects.length }) : search.check ? strings.checkAgain : allOn(search) ? strings.allOn : allOff(search) ? strings.noneOn : leftText(search.suspects.length, started, off)
          say(`${what} ${search.changed && search.check !== 'with' ? `${strings.modsChanged} ` : ''}${quiet ?? (search.by === 'ai' ? strings.byAi : strings.ask)}`)
          if (search.check === 'without' && needed) say(needed)
          buttons(...(search.by === 'ai' ? [] : [button(strings.crashes, reply(true)), button(strings.works, reply(false))]), stop())
        } else if (state.kind === 'wrong') {
          say(quiet ?? strings.notSwitched)
          buttons(button(strings.again, act(({ search }) => search), 'main'), stop())
        } else if (state.kind === 'not back' || state.kind === 'back') {
          const names = gone.map((mod) => mod.title)
          if (state.kind === 'back' && !state.switching && names.length) {
            say(strings.gone({ mods: few(names) }))
            const done = button(strings.done, () => {
              save(id, null)
              redraw()
            })
            element.append(el(document, 'div', { class: 'modranth-line' }, [done]))
          } else {
            say(quiet ?? strings.notBack)
            buttons(button(strings.putBack, act(({ search }) => search), 'main'))
          }
        } else if (state.kind === 'found') {
          const { suspects } = search
          const [only = '', ...others] = suspects.map(title)
          const mods = suspects.map(name).reduce<Array<Node | string>>((before, last) => (before.length ? strings.or.parts<Node | string | Array<Node | string>>({ before, last }).flat() : [last]), [])
          say(...strings.likely.parts<Array<Node | string>>({ mods }).flat(), ' ', others.length ? strings.proofTogether : strings.proofOne)
          const more = [
            needed,
            suspects.some((i) => !search.mods[i]?.project) ? strings.notModrinth : '',
            othersWereOn(search) ? strings.together : '',
            quiet ?? '',
          ].filter(Boolean)
          if (more.length) say(more.join(' '))
          buttons(button(others.length ? strings.putBackWithout({ count: suspects.length }) : strings.putBackWithoutOne({ mod: only }), putBack((found) => [...found.suspects, ...dependents(found)]), 'main'), button(strings.putBack, putBack()))
        } else {
          say(`${ends[state.kind] ?? strings.allGone} ${quiet ?? ''}`.trim())
          buttons(button(strings.putBack, putBack(), 'main'))
        }
        report.round = search.round
        report.end = search.end
      },
    })

    const explain = () => {
      const at = place()
      const items = at && allItems(api, page)
      if (!at || !items) return
      const mods = switchable(at.manager, items).filter((item) => item.enabled)
      let open = true
      const opened = openWindow(api, {
        title: strings.title,
        onClose: () => {
          open = false
        },
      })
      const unknown = mods.filter((item) => !item.version).length
      opened.body.append(
        el(document, 'div', { class: 'modranth-crash-finder-how' }, [
          el(document, 'p', { text: strings.how({ rounds: roundsFor(mods.length) + CHECKS }) }),
          el(document, 'div', { class: 'modranth-line' }, [el(document, 'span', { class: 'modranth-dot' }), el(document, 'b', { text: strings.world })]),
          ...(unknown ? [el(document, 'p', { text: strings.unknown({ count: unknown }) })] : []),
        ]),
      )
      const status = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
      const go = button(
        strings.start,
        async () => {
          go.disabled = true
          status.textContent = strings.reading
          const fail = (text: string) => {
            go.disabled = false
            status.textContent = text
          }
          try {
            const on = (all: Item[]) => all.filter((item) => item.project_type === 'mod' && item.enabled)
            const staysOn = on(items).filter((item) => !mods.includes(item))
            const { needs, has } = await loadNeeds(api, [...mods, ...staysOn])
            if (!open) return
            const now = place()
            const listed = now && allItems(api, page)
            const files = (all: Item[]) => all.map((item) => `${item.file_name} ${item.version?.id}`).sort().join()
            if (!now || !listed || now.search || isSwitching(now.id) || now.manager !== at.manager || files(switchable(now.manager, listed).filter((item) => item.enabled)) !== files(mods) || files(on(listed)) !== files(on(items))) return fail(strings.changed)
            if (gameRuns()) return fail(strings.runningEnd)
            const search = begin(switchable(now.manager, listed), (item, other) => (needs.get(item.version?.id ?? '') ?? []).some((need) => need.type === 'required' && has(other, need.project)), staysOn)
            if (search.end) return fail(strings.allNeeded)
            if (!save(now.id, search)) {
              save(now.id, null)
              return fail(strings.notSaved)
            }
            opened.close()
            await carryOut({ ...now, search, items: listed }, search)
          } catch (e) {
            api.loadFailed('what the mods need', e)
            fail(strings.offline)
          }
        },
        'main',
      )
      opened.footer.append(status, button(words.cancel, opened.close), go)
    }

    const start = tool(api, page, 'crash-finder', {
      label: () => strings.tool,
      tip: () => strings.toolTip,
      shapes: BUG,
      shown() {
        const at = place()
        if (!at || at.search || isSwitching(at.id)) return false
        const items = allItems(api, page)
        let on = 0
        return !!items?.some((item) => item.enabled && canSwitch(at.manager, item) && ++on >= LEAST)
      },
      onClick: explain,
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
