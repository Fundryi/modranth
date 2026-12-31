import type { KeyedPlace, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { likeButton } from '../../shared/add.ts'
import { folderNamed, isCut, ownersOf, readBackupName } from '../../shared/backups.ts'
import { perTurn } from '../../shared/turn.ts'
import { button, entryIcon, openWindow, useStyles } from '../../shared/window.ts'
import { agoOf, dayOf, percent, sizeOf, strings, timeOf } from './strings.ts'
import { createWork, inWords, reasonOf, Trouble, troubleIn, type AppWorld, type Inside, type Restoring, type Told } from './work.ts'

interface World extends AppWorld {
  path: string
}

interface Backup {
  file: string
  world: string
  at: number
  bytes: number
  doubt?(): string
}

interface Row {
  card: Element
  line: Element
  world: World
}

interface Menu extends KeyedPlace {
  before: Element
  panel: Element
  model: HTMLElement
  world: World
  hindrance: string | null
}

interface Running {
  id: string
  world: string
  does: 'backup' | 'restore' | 'delete'
  text: string
}

interface Shown {
  world: World
  draw(): void
  say(): void
  done(text: string): void
}

const ARCHIVE: Shape[] = [['rect', { width: '20', height: '5', x: '2', y: '3', rx: '1' }], ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4' }]]
const HISTORY: Shape[] = [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5M12 7v5l4 2' }]]
const BIN: Shape[] = [['path', { d: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6' }]]
const PAGE = /^\/instance\/[^/]+\/worlds\/?$/
const CARD = '.card-surface.clickable-card'
const NAME = '.text-lg.text-contrast.truncate'
const FORMATTING = /\u00a7[0-9a-fk-orx]?/gi
const TABS = '[role=tablist]'
const COLUMN = '.flex.flex-col.gap-4'
const GONE: World = { type: 'singleplayer', name: '', path: '' }
const RESTORING = 'restoring'
const FRESH_MS = 2000

const report = { lastError: null as string | null }

const nameOf = ({ name, path }: World): string => name.replace(FORMATTING, '').trim() || path

function countOf(names: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return counts
}

function findRows(api: ReadyApi, id: string): Row[] {
  const worlds = (api.contentQuery<AppWorld[]>(['worlds', id]) ?? []).filter((world): world is World => world.type === 'singleplayer' && typeof world.path === 'string')
  const singleplayer = api.t('label.singleplayer')
  const cards = [...document.querySelectorAll(CARD)].flatMap((card) => {
    const name = card.querySelector(NAME)
    const heading = name?.parentElement
    const line = heading?.nextElementSibling
    return line && heading?.lastElementChild?.textContent?.trim() === singleplayer ? [{ card, line, name: name?.textContent?.trim() ?? '' }] : []
  })
  const shown = countOf(cards.map(({ name }) => name))
  const known = countOf(worlds.map(nameOf))
  const left = [...worlds]
  return cards.flatMap(({ card, line, name }) => {
    if (shown.get(name) !== known.get(name)) return []
    const [world] = left.splice(left.findIndex((one) => nameOf(one) === name), 1)
    return world ? [{ card, line, world }] : []
  })
}

function findColumn(api: ReadyApi, hasWorlds: boolean): Element | null {
  const label = api.t('app.instance.worlds.tabs-label')
  const tabs = [...document.querySelectorAll(TABS)].find((one) => one.getAttribute('aria-label') === label)
  if (tabs) return tabs.querySelector('[role=tab][aria-selected=true]')?.textContent?.trim() === api.t('app.instance.worlds.tab.worlds') ? (tabs.closest(COLUMN)?.parentElement?.closest(COLUMN) ?? null) : null
  if (hasWorlds) return null
  const heading = api.t('app.instance.worlds.no-servers-heading')
  return [...document.querySelectorAll('h2')].find((one) => one.textContent?.trim() === heading)?.closest(COLUMN) ?? null
}

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('The page cannot reach the program of Modranth in this start of the app.')
    useStyles(api)
    const work = createWork(api)
    const troubles = new Map<string, string>()
    let id: string | null = null
    let files: Backup[] | null = null
    let backups: Map<string, Backup[]> | null = null
    let looking = 0
    let unread = false
    let readAt = 0
    let isReadDue = false
    let lastWorlds: AppWorld[] | undefined
    let pointedAt: Element | null = null
    let running: Running | null = null
    let shown: Shown | null = null
    let stopQuery = () => {}
    const insides = new Map<string, Inside | null>()

    const keyOf = (instance: string, world: string) => `${instance}\n${world}`
    const rows = perTurn((instance: string) => findRows(api, instance))
    const backupsOf = ({ path }: World): Backup[] => backups?.get(path) ?? []
    const isUnclear = () => backupsOf(GONE).some(({ doubt }) => doubt)
    const isPlaying = () => {
      const game = api.componentProvide<Partial<Record<'playing' | 'loading', { value: boolean }>>>('modrinth:InstancePageContext')
      return !!(game?.playing?.value || game?.loading?.value)
    }
    const hindrance = (): string | null => (running ? strings.otherWork : isPlaying() ? strings.playing : null)
    const isAt = ({ path }: World) => running?.id === id && running?.world === path

    const refresh = () => {
      lines.refresh()
      goneLine.refresh()
    }
    const lookInside = async (instance: string, unsure: Backup[]): Promise<(backup: Backup) => Inside | null> => {
      const keyOf = ({ file, bytes }: Backup) => `${instance}\n${file}\n${bytes}`
      const unknown = unsure.filter((backup) => !insides.has(keyOf(backup)))
      looking++
      try {
        const found = unknown.length ? await work.inside(instance, unknown.map(({ file }) => file)) : {}
        for (const backup of unknown) insides.set(keyOf(backup), found[backup.file] ?? null)
      } catch (e) {
        report.lastError = reasonOf(e)
      } finally {
        looking--
      }
      return (backup) => insides.get(keyOf(backup)) ?? null
    }
    const sortOut = async (instance: string) => {
      const all = files
      const known = api.contentQuery<AppWorld[]>(['worlds', instance])
      if (!all || !known) return
      const isCurrent = () => instance === id && all === files
      const names = all.map(({ file }) => file)
      const share = (place: (backup: Backup) => [owners: string[], doubt?: () => string]) => {
        const shares = new Map<string, Backup[]>()
        for (const backup of all) {
          const [owners, doubt] = place(backup)
          for (const owner of owners) shares.set(owner, [...(shares.get(owner) ?? []), { ...backup, doubt }])
        }
        backups = shares
      }
      const foldersOf = (worlds: AppWorld[]) => worlds.flatMap(({ path }) => path ?? [])
      const clear = ownersOf(names, foldersOf(known))
      const isClear = ({ file }: Backup) => clear.get(file)?.length === 1
      const shareClear = () => share((backup) => [isClear(backup) ? (clear.get(backup.file) ?? []) : []])
      if (!backups || all.every(isClear)) shareClear()
      if (all.every(isClear)) return
      const [worlds, there] = await Promise.all([work.readWorlds(instance), work.folders(instance).catch(() => [])]).catch(() => [])
      if (!isCurrent()) return
      if (!worlds || !there) return shareClear()
      const folders = foldersOf(worlds)
      const owners = ownersOf(names, folders)
      const lost = there.filter((folder) => !folders.includes(folder))
      const ownersLost = ownersOf(names, lost)
      const inside = await lookInside(instance, all.filter(({ file }) => owners.get(file)?.length !== 1))
      if (!isCurrent()) return
      share((backup) => {
        const { file } = backup
        const fitting = owners.get(file) ?? []
        if (fitting.length === 1) return [fitting]
        const content = inside(backup)
        const own = content && folderNamed(content.folder, folders)
        if (own) return [[own]]
        if (fitting.length) return [fitting, () => strings.fits({ worlds: listed(fitting) })]
        if (content ? folderNamed(content.folder, lost) : ownersLost.get(file)?.length) return [[GONE.path], () => strings.unreadableWorld]
        const isPerhapsHere = content ? worlds.some(({ name }) => name === content.name) : isCut(file) || !readBackupName(file)
        return [[GONE.path], isPerhapsHere ? () => strings.perhapsHere : undefined]
      })
    }
    const read = async () => {
      const instance = id
      if (!instance) return
      readAt = Date.now()
      try {
        const found = await work.files(instance)
        if (instance !== id) return
        files = found
          .map(({ name: file, size, modified }) => ({ file, bytes: size ?? 0, ...(readBackupName(file) ?? { world: file, at: modified * 1000 }) }))
          .sort((a, b) => b.at - a.at || b.file.localeCompare(a.file))
        unread = false
        await sortOut(instance)
      } catch (e) {
        report.lastError = reasonOf(e)
        unread = true
        api.loadFailed('backups', new Error(reasonOf(e)))
      }
      if (instance !== id) return
      refresh()
      shown?.draw()
    }
    const readSoon = () => {
      if (isReadDue) return
      isReadDue = true
      api.after(Math.max(0, readAt + FRESH_MS - Date.now()), () => {
        isReadDue = false
        void read()
      })
    }

    const say = (text: string) => {
      if (running) running.text = text
      shown?.say()
    }
    const ensureClosed = async (instance: string) => {
      if (await work.isRunning(instance)) throw new Trouble(strings.playing)
    }
    const run = async (task: Running, act: () => Promise<string>): Promise<void> => {
      if (running) return
      const key = keyOf(task.id, task.world)
      const isShown = () => shown?.world.path === task.world && id === task.id
      troubles.delete(key)
      running = task
      refresh()
      shown?.draw()
      let done = ''
      try {
        done = await act()
      } catch (e) {
        report.lastError = reasonOf(e)
        troubles.set(key, inWords(e))
      }
      running = null
      await read()
      refresh()
      if (isShown()) {
        shown?.draw()
        if (done) shown?.done(done)
      } else if (troubles.has(key) && id === task.id && !document.querySelector('[data-modal-root]')) {
        const world = task.world ? rows(task.id).find((row) => row.world.path === task.world)?.world : GONE
        if (world) show(world)
      }
    }

    const backUp = (instance: string, world: World) =>
      run({ id: instance, world: world.path, does: 'backup', text: strings.checkingSpace }, async () => {
        await work.ensureSpace(instance, world.path)
        await ensureClosed(instance)
        say(strings.copying({ world: nameOf(world) }))
        await work.backUp(instance, world.path)
        return strings.made
      })
    const showProgress = ({ done = 0, all = 0 }: Told) => {
      const part = all ? (done / all) * 2 : 0
      say(part < 1 ? strings.checking({ percent: percent(part) }) : strings.unpacking({ percent: percent(Math.min(part - 1, 1)) }))
    }
    const follow = async (restoring: Restoring, isResumed = false): Promise<string> => {
      const told = await work.restored(restoring, showProgress)
      const isUnknown = !told && isResumed && !(await work.hasRest(restoring))
      if (!told?.over) await work.sweep(restoring)
      api.store(RESTORING, null)
      if (isUnknown) return ''
      if (!told) throw new Trouble(strings.stopped)
      const folder = told.world
      if (!folder) throw troubleIn(told)
      const world = await work.giveName(restoring.id, folder, restoring.at).catch(() => folder)
      for (const key of [['worlds', restoring.id], ['worlds', 'recent']]) api.refreshQuery(key)
      return strings.back({ world })
    }
    const bringBack = (instance: string, world: World, { file, at }: Backup) =>
      run({ id: instance, world: world.path, does: 'restore', text: strings.checking({ percent: percent(0) }) }, async () => {
        await ensureClosed(instance)
        const restoring = { id: instance, instance: await work.fullPath(instance), token: work.newToken(), world: world.path, at }
        api.store(RESTORING, restoring)
        work.startRestore(restoring, file)
        return follow(restoring)
      })

    const show = (world: World) => {
      const instance = id
      if (!instance) return
      const key = keyOf(instance, world.path)
      let asking: string | null = null
      let result = ''
      let lastHindrance = hindrance()
      const isGone = world === GONE
      const picture = rows(instance).find((row) => row.world.path === world.path)?.card.querySelector('img')?.src
      const app = openWindow(api, {
        title: isGone ? (isUnclear() ? strings.othersTitle : strings.goneTitle) : strings.title({ world: nameOf(world) }),
        onClose() {
          shown = null
          stopWatching()
          troubles.delete(key)
          refresh()
        },
      })
      const note = el(document, 'div', { class: 'grow modranth-backups-note', attrs: { role: 'status' } })
      const intro = el(document, 'p', { class: 'modranth-backups-intro', text: isGone ? strings.comesBack : strings.staysAsItIs({ world: nameOf(world) }) })
      const main = button(strings.now, () => {
        result = ''
        void backUp(instance, world)
      }, 'main')
      const focusWindow = () => app.element.querySelector<HTMLElement>('[role=dialog]')?.focus({ preventScroll: true })

      const drawNote = () => {
        const reason = hindrance()
        const trouble = troubles.get(key)
        const hint = isGone || backupsOf(world).length ? '' : strings.fullCopy
        const text = isAt(world) ? (running?.text ?? '') : (trouble ?? (reason || result || hint))
        if (note.textContent !== text) note.textContent = text
        note.setAttribute('aria-busy', String(isAt(world)))
        note.classList.toggle('bad', !isAt(world) && trouble !== undefined)
      }
      const remove = ({ file }: Backup) => {
        asking = null
        result = ''
        void run({ id: instance, world: world.path, does: 'delete', text: '' }, async () => {
          await ensureClosed(instance)
          await work.remove(instance, file)
          return strings.removed
        })
      }
      const act = (found: HTMLButtonElement, name: string): HTMLButtonElement => {
        found.dataset.for = name
        found.disabled = lastHindrance !== null
        return found
      }
      const drawRow = (backup: Backup, day: string, isOnlyOne: boolean) => {
        const date = isOnlyOne ? day : strings.withTime({ day, time: timeOf(backup.at) })
        const when = isGone ? strings.ofWorld({ world: backup.world, when: date }) : date
        const size = sizeOf(backup.bytes)
        const doubt = backup.doubt ? [el(document, 'div', { class: 'modranth-backups-size', text: backup.doubt() })] : []
        const entry = (texts: HTMLElement[], buttons: HTMLElement[]) => el(document, 'li', { class: 'modranth-entry' }, [entryIcon(picture), el(document, 'div', { class: 'grow' }, texts), ...buttons])
        const about = [el(document, 'div', { class: 'modranth-strong modranth-cut', text: isGone ? backup.world : date }), el(document, 'div', { class: 'modranth-backups-size', text: isGone ? strings.sized({ when: date, size }) : size }), ...doubt]
        if (asking === backup.file) {
          const sure = act(button(strings.remove, () => remove(backup), 'danger'), `sure ${backup.file}`)
          sure.classList.add('small')
          return entry([el(document, 'div', { class: 'modranth-strong', text: strings.ask }), el(document, 'div', { class: 'modranth-backups-size', text: strings.sized({ when, size }) }), ...doubt], [act(button(strings.keep, () => ask(null, `bin ${backup.file}`), 'small'), `keep ${backup.file}`), sure])
        }
        const back = act(button(strings.bringBack, () => {
          result = ''
          void bringBack(instance, world, backup)
        }, 'small'), `back ${backup.file}`)
        back.setAttribute('aria-label', strings.bringBackOf({ when }))
        const bin = act(el(document, 'button', { class: 'modranth-backups-bin', attrs: { type: 'button', 'aria-label': strings.removeOf({ when }) }, onClick: () => ask(backup.file, `keep ${backup.file}`) }, [icon(document, 18, BIN), el(document, 'span', { text: strings.remove })]), `bin ${backup.file}`)
        return entry(about, [back, bin])
      }
      const focusOn = (name: string | undefined) => ([...app.body.querySelectorAll<HTMLButtonElement>('[data-for]')].find((one) => one.dataset.for === name && !one.disabled) ?? null)?.focus({ preventScroll: true })
      const ask = (file: string | null, next: string) => {
        asking = file
        draw()
        focusOn(next)
      }
      const draw = () => {
        lastHindrance = hindrance()
        const focused = document.activeElement
        const name = focused instanceof HTMLElement && app.body.contains(focused) ? focused.dataset.for : undefined
        const top = app.body.scrollTop
        const all = backupsOf(world)
        const days = all.map(({ at }) => dayOf(at))
        const dayKeys = all.map(({ world: name }, i) => `${name}\n${days[i]}`)
        const perDay = countOf(dayKeys)
        const blank = (text: string, more: HTMLElement[] = []) => el(document, 'div', { class: 'modranth-backups-blank' }, [el(document, 'div', { text }), ...more])
        app.body.replaceChildren(
          unread ? blank(strings.unread, [button(strings.again, () => void read(), 'small')])
          : !backups || (looking && !all.length) ? blank(strings.looking)
          : all.length ? el(document, 'ul', { class: 'modranth-backups-list', attrs: { 'aria-label': strings.list } }, all.map((backup, i) => drawRow(backup, days[i] ?? '', perDay.get(dayKeys[i] ?? '') === 1)))
          : blank(isGone ? strings.noneLeft : strings.none),
        )
        intro.hidden = !all.length
        app.body.scrollTop = top
        main.disabled = lastHindrance !== null
        drawNote()
        if (name) focusOn(name)
        if (!app.element.contains(document.activeElement) || (document.activeElement as HTMLButtonElement).disabled) focusWindow()
      }
      const stopWatching = api.onDomChange(() => {
        if (hindrance() !== lastHindrance) draw()
      })
      app.body.before(intro)
      app.footer.append(note, ...(isGone ? [] : [main]))
      shown = {
        world,
        draw,
        say: drawNote,
        done(text) {
          result = text
          drawNote()
        },
      }
      draw()
    }

    const lineOf = (world: World): { key: string; text(): string; short?(): string; isBad: boolean } | null => {
      if (isAt(world) && running?.does !== 'delete') return { key: `at ${running?.does}`, text: () => (running?.does === 'backup' ? strings.backingUp : strings.bringingBack), isBad: false }
      if (id && troubles.has(keyOf(id, world.path))) return { key: 'bad', text: () => strings.failedLine, isBad: true }
      const all = backupsOf(world)
      const [newest] = all
      if (world === GONE) return newest ? { key: `${all.length} ${isUnclear()}`, text: () => (isUnclear() ? strings.others : strings.gone)({ count: all.length }), isBad: false } : null
      return newest ? { key: `${all.length} ${newest.at} ${new Date().getDate()}`, text: () => strings.line({ count: all.length, when: agoOf(newest.at) }), short: () => strings.count({ count: all.length }), isBad: false } : null
    }
    const lines = api.islands<KeyedPlace & { world: World }>({
      id: 'world-backups-line',
      places: () => (id && (backups || running) ? rows(id).flatMap(({ line, world }) => {
        const found = lineOf(world)
        return found ? [{ parent: line, before: null, key: `${world.path} ${found.key}`, marks: { 'data-modranth-backups-row': line }, world }] : []
      }) : []),
      render(element, { world }) {
        const found = lineOf(world)
        if (!found) return
        const text = found.text()
        element.className = `modranth-backups-line${found.isBad ? ' bad' : ''}`
        const piece = (kind: string, words: string) => el(document, 'span', { class: `modranth-cut ${kind}`, text: words, attrs: { title: text } })
        element.append(el(document, 'span', { class: 'modranth-backups-dot', attrs: { 'aria-hidden': 'true' } }), ...(found.short ? [piece('long', text), piece('short', found.short())] : [piece('', text)]))
      },
    })

    const hasWorlds = () => !!lastWorlds?.some(({ type }) => type === 'singleplayer')
    const goneLine = api.island({
      id: 'world-backups-gone',
      key: () => `${lineOf(GONE)?.key} ${hasWorlds()}`,
      place() {
        const column = id && lineOf(GONE) ? findColumn(api, hasWorlds()) : null
        return column ? { parent: column } : null
      },
      render(element) {
        const found = lineOf(GONE)
        if (!found) return
        const open = button(strings.showGone, () => show(GONE), 'quiet')
        open.setAttribute('aria-label', isUnclear() ? strings.showOthersOf : strings.showGoneOf)
        element.className = `modranth-backups-gone${found.isBad ? ' bad' : ''}${hasWorlds() ? '' : ' alone'}`
        element.append(icon(document, 20, HISTORY), el(document, 'span', { text: found.text() }), open)
      },
    })

    const menuIn = (panel: Element | null, card: Element | null): Menu[] => {
      const world = id && card && rows(id).find((row) => row.card === card)?.world
      const parent = panel?.querySelector('[data-anchored-scroll-region]')
      const before = [...(parent?.children ?? [])].filter((one) => one.getAttribute('role') === 'separator').at(-1)
      const model = parent?.querySelector<HTMLElement>('[role=menuitem]:not([data-tone],[aria-disabled=true])')
      if (!world || !panel || !parent || !before?.nextElementSibling?.querySelector('[data-tone=red]') || !model) return []
      const reason = hindrance()
      return [{ parent, before, key: `${world.path} ${reason ?? ''}`, panel, model, world, hindrance: reason }]
    }
    const openMenus = (): Menu[] => {
      if (!id) return []
      const trigger = document.querySelector(`${CARD} button[aria-haspopup=menu][aria-expanded=true]`)
      return [
        ...(trigger ? menuIn(document.getElementById(trigger.getAttribute('aria-controls') ?? ''), trigger.closest(CARD)) : []),
        ...(pointedAt ? menuIn(document.querySelector('[role=menu][id^=context-menu-]'), pointedAt) : []),
      ]
    }
    api.islands<Menu>({
      id: 'world-backups-menu',
      places: openMenus,
      render(element, { before, panel, model, world, hindrance: reason }, onUnmount) {
        const instance = id
        if (!instance) return
        element.className = 'modranth-backups-menu'
        const entry = (shapes: Shape[], label: string, blocked: string | null, act: () => void) => {
          const item = likeButton(model, shapes, label, () => {
            if (blocked) return
            panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            api.after(0, act)
          })
          if (blocked) {
            item.setAttribute('aria-disabled', 'true')
            api.tooltip(item, blocked, onUnmount)
          }
          return el(document, 'div', { class: model.parentElement?.className ?? '' }, [item])
        }
        element.append(before.cloneNode(), entry(ARCHIVE, strings.now, reason, () => void backUp(instance, world)), entry(HISTORY, strings.show, null, () => show(world)))
        const onKey = (event: Event) => {
          const { key, ctrlKey, metaKey, altKey } = event as KeyboardEvent
          if (key.length !== 1 || key === ' ' || ctrlKey || metaKey || altKey) return
          event.stopImmediatePropagation()
          const items = [...panel.querySelectorAll<HTMLElement>('[role=menuitem]')]
          const next = items.findIndex((item) => item === document.activeElement) + 1
          const wanted = key.toLocaleLowerCase()
          ;[...items.slice(next), ...items.slice(0, next)].find((item) => item.textContent?.trim().toLocaleLowerCase().startsWith(wanted))?.focus()
        }
        panel.addEventListener('keydown', onKey, true)
        onUnmount(() => panel.removeEventListener('keydown', onKey, true))
      },
    })
    const onPoint = ({ target }: Event) => {
      pointedAt = id && target instanceof Element ? target.closest(CARD) : null
    }

    const arrive = () => {
      const { path, params } = api.route()
      const next = PAGE.test(path) ? (params.id ?? null) : null
      if (next === id) return
      stopQuery()
      stopQuery = () => {}
      id = next
      files = null
      backups = null
      unread = false
      pointedAt = null
      document[next ? 'addEventListener' : 'removeEventListener']('contextmenu', onPoint, true)
      if (!next) return
      const query = ['worlds', next]
      lastWorlds = api.contentQuery<AppWorld[]>(query)
      stopQuery = api.onQueryChange(query, () => {
        const worlds = api.contentQuery<AppWorld[]>(query)
        if (worlds === lastWorlds) return
        if (lastWorlds) readSoon()
        lastWorlds = worlds
        void sortOut(next).then(() => {
          refresh()
          shown?.draw()
        })
      })
      void read()
    }
    api.onRoute(arrive)
    arrive()
    api.onDispose(() => {
      document.removeEventListener('contextmenu', onPoint, true)
      id = null
      pointedAt = null
    })

    const left = api.stored<Restoring>(RESTORING)
    if (left) void run({ id: left.id, world: left.world, does: 'restore', text: strings.checking({ percent: percent(0) }) }, () => follow(left, true))
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
