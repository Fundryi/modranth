import type { KeyedPlace, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { copyText } from '../../../loader/src/backup.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { jumpByLetter } from '../../shared/menu.ts'
import { createQueue } from '../../shared/queue.ts'
import { sizeOf } from '../../shared/size.ts'
import { button, entryIcon, openWindow, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { findEmptyHeading, findTabs, isPlaying, menuEntry, nameOf, worldMenus, worldRows, worldsOf, WORLDS_PAGE, type World, type WorldMenu } from '../../shared/worlds.ts'
import { strings } from './strings.ts'
import { createWork, inWords, type About, type Info, type Pick } from './work.ts'

interface Line extends KeyedPlace {
  text: string
  isBad: boolean
  isNow: boolean
}

interface Task {
  id: string
  title: string
  world?: World
  picture?: string | undefined
  file?: string
  place?: string | undefined
  about?: About
  picks?: Pick[]
  state: 'looking' | 'ready' | 'working' | 'done' | 'bad'
  text: string
}

const SEED: Shape[] = [['path', { d: 'M12 22v-9M12 13a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3M12 16a5 5 0 0 0-5-5H3v1a5 5 0 0 0 5 5h4' }]]
const DUPLICATE: Shape[] = [['rect', { width: '13', height: '13', x: '9', y: '9', rx: '2' }], ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }]]
const IMPORT: Shape[] = [['path', { d: 'M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4' }]]
const LINE = 'world-tools-line'
const MENU = 'world-tools-menu'
const OTHERS = '[data-modranth-island]'
const TOOLBAR = '.justify-between'
const ACTIONS = '.flex-wrap'
const NEWS_MS = 2500

const report = { lastError: null as string | null }

const isOther = (element: Element | null, own: string): element is Element => !!element?.matches(OTHERS) && element.getAttribute('data-modranth-island') !== own

function beforeOthers({ before }: WorldMenu): Element {
  let first = before
  while (isOther(first.previousElementSibling, MENU)) first = first.previousElementSibling
  return first
}

function findCorner(api: ReadyApi): { parent: Element; isAlone: boolean } | null {
  const tabs = findTabs(api)
  const parent = tabs ? tabs.isWorlds && tabs.element.closest(TOOLBAR) : findEmptyHeading(api)?.parentElement?.parentElement?.querySelector(`:scope>${ACTIONS}`)
  return parent ? { parent, isAlone: !tabs } : null
}

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('The page cannot reach the program of Modranth in this start of the app.')
    useStyles(api)
    const work = createWork(api)
    const inTurn = createQueue<string>()
    const known = new Map<string, Map<string, Info>>()
    const rows = worldRows(api)
    let counted = new Map<string, string>()
    let id: string | null = null
    let task: Task | null = null
    let isUnseen = false
    let draw: (() => void) | null = null
    let news: { path: string; text: string; isBad: boolean } | null = null
    let stopNews = () => {}
    let stopQuery = () => {}

    const infoOf = ({ path }: World) => (id ? known.get(id)?.get(path) : undefined)
    const isWorking = () => task?.state === 'working'
    const redraw = () => {
      lines.refresh()
      corner.refresh()
      draw?.()
    }

    const countNow = async (instance: string) => {
      const tried = new Set<string>()
      for (;;) {
        if (instance !== id) return
        const left = worldsOf(api, instance).filter(({ path, last_played }) => !tried.has(path) && counted.get(path) !== (last_played ?? ''))
        if (!left.length) return
        const visit = counted
        const told = await work.infos(instance, left.map(({ path }) => path))
        const infos = known.get(instance) ?? new Map<string, Info>()
        known.set(instance, infos)
        for (const { path, last_played } of left) {
          const info = told[path]
          if (!info) tried.add(path)
          else if (info.size === undefined) infos.set(path, { ...infos.get(path), seed: info.seed })
          else {
            infos.set(path, info)
            visit.set(path, last_played ?? '')
          }
        }
        lines.refresh()
      }
    }
    const count = (instance: string) =>
      void inTurn(instance, () => countNow(instance)).catch((e) => {
        report.lastError = message(e)
        api.loadFailed('worlds', e)
      })

    const tell = (path: string, text: string, isBad: boolean) => {
      stopNews()
      news = { path, text, isBad }
      stopNews = api.after(NEWS_MS, () => {
        news = null
        lines.refresh()
      })
      lines.refresh()
    }
    const copySeed = ({ path }: World, seed: string) =>
      copyText(window, seed).then((isCopied) => tell(path, isCopied ? strings.seedCopied : strings.seedNotCopied, !isCopied))

    const ended = (one: Task, state: Task['state'], text: string) => {
      one.state = state
      one.text = text
      redraw()
    }
    const endedUnseen = (one: Task) => {
      isUnseen = !draw
      if (isUnseen && one.id === id && !document.querySelector('[data-modal-root]')) show(one)
    }
    const look = async (one: Task, { path }: World) => {
      one.state = 'looking'
      one.text = strings.looking
      redraw()
      try {
        one.about = await work.about(one.id, path)
        ended(one, 'ready', '')
      } catch (e) {
        report.lastError = message(e)
        ended(one, 'bad', inWords(e))
      }
    }
    const make = async (one: Task) => {
      if (isWorking()) return
      one.state = 'working'
      one.text = strings.starting
      redraw()
      try {
        const told = await work.make(one.id, one.world ? { does: 'copy', world: one.world.path } : { does: 'import', file: one.file ?? '', ...(one.place === undefined ? {} : { place: one.place }) }, (text) => {
          one.text = text
          redraw()
        })
        if (told.worlds) {
          one.picks = told.worlds
          ended(one, 'ready', '')
          return endedUnseen(one)
        }
        for (const key of [['worlds', one.id], ['worlds', 'recent']]) api.refreshQuery(key)
        ended(one, 'done', strings.done({ world: nameOf({ type: 'singleplayer', name: told.name ?? '', path: told.world ?? '' }) }))
      } catch (e) {
        report.lastError = message(e)
        ended(one, 'bad', inWords(e))
        endedUnseen(one)
      }
    }

    const show = (one: Task) => {
      isUnseen = false
      task = one
      const app = openWindow(api, {
        title: one.title,
        onClose() {
          draw = null
          stopWatching()
        },
      })
      const note = el(document, 'div', { class: 'grow modranth-world-tools-note', attrs: { role: 'status' } })
      const body = el(document, 'div', { class: 'modranth-world-tools-body' })
      const main = button('', () => {
        if (one.state === 'bad' && !one.world) void pickFor(one)
        else void (one.world && !one.about ? look(one, one.world) : make(one))
      }, 'main')
      const aboutWorld = (world: World) => [
        el(document, 'div', { class: 'modranth-world-tools-about' }, [
          entryIcon(one.picture),
          el(document, 'div', {}, [
            el(document, 'div', { class: 'modranth-strong modranth-cut', text: nameOf(world) }),
            ...(one.about ? [el(document, 'div', { class: 'modranth-world-tools-small', text: strings.sizes({ size: sizeOf(one.about.size), free: sizeOf(one.about.free) }) })] : []),
          ]),
        ]),
        ...(one.about ? [el(document, 'p', { text: strings.becomes({ name: one.about.name, world: nameOf(world) }) })] : []),
      ]
      const pickOf = ({ place, folder, name }: Pick) => {
        const called = name || folder || (one.file ?? '')
        const choose = button(strings.importOne, () => {
          one.place = place
          void make(one)
        }, 'small')
        choose.dataset.for = place
        choose.setAttribute('aria-label', strings.importOf({ world: called }))
        choose.disabled = isWorking() || isPlaying(api)
        return el(document, 'li', { class: 'modranth-entry' }, [entryIcon(), el(document, 'div', { class: 'grow' }, [el(document, 'div', { class: 'modranth-strong modranth-cut', text: called }), ...(place ? [el(document, 'div', { class: 'modranth-world-tools-small modranth-cut', text: place })] : [])]), choose])
      }
      const aboutFile = (file: string) => [
        el(document, 'div', { class: 'modranth-world-tools-about' }, [entryIcon(), el(document, 'div', { class: 'modranth-strong modranth-cut', text: file.split(/[\\/]/).pop() ?? '' })]),
        el(document, 'p', { text: one.picks ? strings.pick({ count: one.picks.length }) : strings.becomesNew }),
        ...(one.picks ? [el(document, 'ul', { class: 'modranth-world-tools-list', attrs: { 'aria-label': strings.list } }, one.picks.map(pickOf))] : []),
      ]
      let drawn = ''
      const drawNow = () => {
        const blocked = isPlaying(api)
        const isBusy = one.state === 'looking' || one.state === 'working'
        const text = one.text || (blocked ? words.playing : one.picks ? strings.becomesNew : '')
        if (note.textContent !== text) note.textContent = text
        note.setAttribute('aria-busy', String(isBusy))
        note.classList.toggle('bad', one.state === 'bad')
        const label = one.world ? (one.state === 'bad' ? strings.again : strings.duplicate) : one.state === 'bad' && !one.picks ? strings.other : ''
        main.textContent = label
        main.hidden = !label || one.state === 'done'
        main.disabled = isBusy || blocked
        const key = JSON.stringify([isBusy, blocked, one.about, one.file, one.picks])
        if (key !== drawn) {
          const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.for : undefined
          drawn = key
          body.replaceChildren(...(one.world ? aboutWorld(one.world) : aboutFile(one.file ?? '')))
          if (focused !== undefined) [...body.querySelectorAll<HTMLButtonElement>('[data-for]')].find((next) => next.dataset.for === focused && !next.disabled)?.focus({ preventScroll: true })
        }
        const active = document.activeElement
        if (!app.element.contains(active) || (active instanceof HTMLButtonElement && (active.disabled || active.hidden))) app.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })
      }
      const stopWatching = api.onDomChange(drawNow)
      app.body.append(body)
      app.footer.append(note, main)
      draw = drawNow
      drawNow()
    }

    const duplicate = (instance: string, world: World) => {
      if (task && isWorking()) return show(task)
      const picture = rows(instance).find((row) => row.world.path === world.path)?.card.querySelector('img')?.src
      const one: Task = { id: instance, title: strings.duplicateTitle({ world: nameOf(world) }), world, picture, state: 'looking', text: strings.looking }
      show(one)
      void look(one, world)
    }
    const pickFile = () =>
      work.pickFile().catch((e) => {
        report.lastError = message(e)
        api.report(`no file could be picked (${message(e)})`)
        return null
      })
    const pickFor = async (one: Task) => {
      const file = await pickFile()
      if (!file || !draw || one !== task) return
      one.file = file
      void make(one)
    }
    const importWorld = async (instance: string) => {
      if (task && isWorking()) return show(task)
      const file = await pickFile()
      if (!file || instance !== id || isWorking()) return
      const one: Task = { id: instance, title: strings.import, file, state: 'looking', text: '' }
      show(one)
      void make(one)
    }

    const lineOf = (world: World): { text: string; isBad: boolean; isNow: boolean } | null => {
      if (task && isWorking() && task.id === id && task.world?.path === world.path) return { text: task.text, isBad: false, isNow: true }
      if (news?.path === world.path) return { ...news, isNow: true }
      const size = infoOf(world)?.size
      return size ? { text: sizeOf(size), isBad: false, isNow: false } : null
    }
    const lines = api.islands<Line>({
      id: LINE,
      places: () =>
        id ? rows(id).flatMap(({ line, world }) => {
          const found = lineOf(world)
          const others = [...line.children].find((one) => isOther(one, LINE))
          return found ? [{ parent: line, before: others ?? null, key: `${world.path} ${found.text}`, ...found }] : []
        }) : [],
      render(element, { text, isBad, isNow }) {
        element.className = `modranth-world-tools-line${isBad ? ' bad' : ''}${isNow ? ' now' : ''}`
        element.append(el(document, 'span', { attrs: { 'aria-hidden': 'true' } }), el(document, 'span', { text, ...(news?.text === text ? { attrs: { role: 'status' } } : {}) }))
      },
    })

    const menus = worldMenus(api, rows)
    api.islands<WorldMenu & { key: string; seed: string | null; hindrance: string | null }>({
      id: MENU,
      places: () =>
        menus.open().map((menu) => {
          const seed = infoOf(menu.world)?.seed ?? null
          const hindrance = isPlaying(api) ? words.playing : menu.world.locked ? strings.inUse : null
          return { ...menu, before: beforeOthers(menu), key: `${menu.world.path} ${seed} ${hindrance ?? ''}`, seed, hindrance }
        }),
      render(element, { seed, hindrance, ...menu }, onUnmount) {
        const instance = id
        if (!instance) return
        element.className = 'modranth-world-tools-menu'
        element.append(...(seed ? [menuEntry(api, menu, SEED, strings.copySeed, null, () => void copySeed(menu.world, seed), onUnmount)] : []), menuEntry(api, menu, DUPLICATE, strings.duplicate, hindrance, () => duplicate(instance, menu.world), onUnmount))
        jumpByLetter(menu.panel, onUnmount)
      },
    })

    const corner = api.island({
      id: 'world-tools-import',
      key: () => `${!!findTabs(api)} ${isPlaying(api)}`,
      place() {
        const parent = id ? findCorner(api)?.parent : null
        return parent ? { parent } : null
      },
      render(element, onUnmount) {
        const instance = id
        if (!instance) return
        const blocked = isPlaying(api)
        element.className = `modranth-world-tools-import${findCorner(api)?.isAlone ? ' alone' : ''}`
        const open = button('', () => {
          if (!blocked) void importWorld(instance)
        })
        open.append(icon(document, 20, IMPORT), strings.import)
        if (blocked) {
          open.setAttribute('aria-disabled', 'true')
          api.tooltip(open, words.playing, onUnmount)
        }
        element.append(open)
      },
    })

    const arrive = () => {
      const { path, params } = api.route()
      const next = WORLDS_PAGE.test(path) ? (params.id ?? null) : null
      if (next === id) return
      stopQuery()
      stopQuery = () => {}
      id = next
      counted = new Map()
      if (!next) return
      stopQuery = api.onQueryChange(['worlds', next], () => count(next))
      count(next)
      if (task && isUnseen && task.id === next) show(task)
    }
    api.onRoute(arrive)
    arrive()
    api.onDispose(() => {
      id = null
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
