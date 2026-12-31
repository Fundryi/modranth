import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed, perLocale } from '../../../loader/src/texts.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { changeMods, NotNow } from '../../shared/add.ts'
import { contentPage, loadVersions, type ContentManager, type Item } from '../../shared/content.ts'
import { isSearching } from '../../shared/crash-search.ts'
import { daysAgo } from '../../shared/days.ts'
import { askProgram, NoProgram } from '../../shared/jobs.ts'
import { allItems } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { createMark, findLogView, plain, shownBy, type Line } from '../../shared/terminal.ts'
import { button, cross, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { actsFor, asFound, isAboutJava, isCrash, isFindable, isInTheWorld, isSame, isSettled, isSure, losesBlocks, marked, nameOf, personIn, related, seenIn, updatesOf, whatHappened, whatToDo, withoutPerson, type Act, type Change, type Found, type Part, type Proof } from './reason.ts'
import { strings } from './strings.ts'

type Manager = ContentManager & { permissions?(item: Item): { toggle?: boolean; changeVersion?: boolean } }

interface Game {
  instance?: { value?: { shared_instance?: { role?: string } | null; quarantined?: boolean } | null }
  playing?: { value: unknown }
  loading?: { value: unknown }
  stopping?: { value: unknown }
  openSettings?(tab: number): void
}

interface Instance {
  id: string
  name: string
  game_version: string
  loader: string
  loader_version?: string
  memory?: { maximum?: number }
  link?: unknown
}

interface Logs {
  logLines: { value: Line[] }
  logSources?: { value?: Array<{ name: string; live?: boolean }> }
  activeLogSourceIndex?: { value: number }
}

interface Run {
  id: string
  isWhole: boolean
  files: string[]
  found?: Found | null
  doing?: boolean
  trouble?: string
  done?: string
  isWithout?: boolean
}

interface Known {
  found: Found
  files: string[]
  isWhole: boolean
}

interface Buttons {
  acts: HTMLElement[]
  saysAll: boolean
  losesBlocks: boolean
}

interface Chosen {
  id: string
  name: string
  found?: Found | null
}

const INSTANCE = 'modrinth:InstancePageContext'
const LOGS = 'modrinth:consoleManagerContext'
const FOLDER = 'plugin:instance|instance_get_full_path'
const KILL = 'plugin:instance|instance_kill'
const KILL_PROCESS = 'plugin:process|process_kill'
const PROCESSES = 'plugin:process|process_get_all'
const SINCE = 'since'
const CLOSED = 'closed'
const STOPPED = 'stopped'
const LATEST = 'latest.log'
const LAUNCHER = 'launcher_log.txt'
const JAVA_REPORT = /^hs_err_pid/
const FINDER = '[data-modranth-island=crash-finder-tool] button'
const INSTALLATION_TAB = 1
const JAVA_TAB = 4
const HEADERLESS_RUN_MS = 20000
const CLOCK_MS = 2000
const NUMBER_LIMIT_MS = 1500
const WAITING_LIMIT_MS = 15000
const STILL_WRITTEN_MS = 30000
const MOST_LOOKS = 5
const MINUTE_MS = 60000
const TOGGLE_LIMIT_MS = 15000
const UPDATE_LIMIT_MS = 20000
const JUMP_LIMIT_MS = 8000
const LINE_IN_VIEW_PX = 300
const NO_FILES: string[] = []
const NO_BUTTONS: Buttons = { acts: [], saysAll: false, losesBlocks: false }

const report = { asked: 0, shown: null as string | null, lastError: null as string | null }

const relative = perLocale((locale) => new Intl.RelativeTimeFormat(locale))

function ago(at: number): string | null {
  const minutes = Math.floor((Date.now() - at) / MINUTE_MS)
  if (minutes < 1) return null
  if (minutes < 60) return relative().format(-minutes, 'minute')
  return minutes < 24 * 60 ? relative().format(-Math.floor(minutes / 60), 'hour') : daysAgo(new Date(at).toISOString())
}

const draw = (parts: Part[], text: (part: string) => string): Array<string | Node> => parts.map((part) => (typeof part === 'string' ? text(part) : el(document, 'b', { class: 'modranth-strong', text: text(part.name) })))

const proofIn = ({ causes: [cause] }: Found): Proof | undefined => (JAVA_REPORT.test(cause?.proof[0]?.file ?? '') ? undefined : cause?.proof[0])

const instanceIn = (path: string) => /^\/instance\/([^/]+)(\/logs)?/.exec(path)

function createReader(api: ReadyApi) {
  const people = new Map<string, string | null>()
  let isMissing = false
  return {
    missing(why: string) {
      isMissing = true
      api.unavailable(`Crashes are not read: ${why}.`)
    },
    clean: (id: string) => (text: string) => withoutPerson(text, people.get(id) ?? null),
    async ask(id: string, items: Item[], more: { since?: number; log?: string }): Promise<Found> {
      const folder = await api.appCommand<string>(FOLDER, { instanceId: id })
      people.set(id, personIn(folder))
      const instance = api.contentQuery<Instance[]>(['instances', 'list'])?.find((one) => one.id === id)
      report.asked++
      const found = asFound(
        await askProgram(api, 'crash', folder, {
          about: { name: instance?.name ?? '', minecraft: instance?.game_version, loader: instance?.loader, loaderVersion: instance?.loader_version, memory: instance?.memory?.maximum },
          mods: items.filter((item) => item.project_type === 'mod').map((item) => ({ name: nameOf(item), file: item.file_path ?? item.file_name, project: item.project?.id, slug: item.project?.slug, version: item.version?.version_number, enabled: item.enabled })),
          ...more,
        }),
      )
      if (!found) throw new Error('the reader gave no answer')
      if (isMissing) api.unavailable(null)
      isMissing = false
      return found
    },
  }
}

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    const reader = createReader(api)
    const known = new Map<string, Known>()
    const page = contentPage(api)
    let game: Game | undefined
    let run: Run | null = null
    let chosen: Chosen | null = null
    let screen: Element | null = null
    let logs: Logs | undefined
    let mark: ReturnType<typeof createMark> | null = null
    let wanted: { id: string; proof: Proof } | null = null
    let waiting: { id: string; act: Change } | null = null
    const numbers = new Map<string, string>()
    let refocus = false

    if ((api.stored<number>(SINCE) ?? Infinity) > Date.now()) api.store(SINCE, Date.now())
    api.onDispose(() => api.store(SINCE, null))

    const times = (name: string) => api.stored<Record<string, number>>(name) ?? {}
    const note = (name: string, id: string, at: number) => {
      const there = api.contentQuery<Instance[]>(['instances', 'list'])
      const kept = Object.entries(times(name)).filter(([one]) => !there || there.some((instance) => instance.id === one))
      api.store(name, { ...Object.fromEntries(kept), [id]: at })
    }
    const closedAt = (id: string) => times(CLOSED)[id] ?? 0
    const after = (id: string) => {
      const closed = closedAt(id)
      return waiting?.id === id ? 0 : Math.max(api.stored<number>(SINCE) ?? Date.now(), closed > Date.now() ? 0 : closed)
    }
    const wasStopped = (id: string, { at, began }: Found) => {
      const stopped = times(STOPPED)[id] ?? 0
      const from = Date.parse(began?.replace(' ', 'T') ?? '') || at - HEADERLESS_RUN_MS
      return stopped >= from && stopped <= at + CLOCK_MS
    }
    api.answerIpc(KILL, ({ args }) => {
      const id = (args as { instanceId?: unknown } | null)?.instanceId
      if (typeof id === 'string') note(STOPPED, id, Date.now())
      return undefined
    })
    const instanceOf = new Map<unknown, string>()
    const remember = (running: unknown) => {
      if (Array.isArray(running)) for (const { uuid, instance_id: id } of running as Array<{ uuid: string; instance_id: string }>) instanceOf.set(uuid, id)
    }
    api.afterCommand(PROCESSES, () => remember)
    api.appCommand(PROCESSES, {}).then(remember, () => {})
    api.answerIpc(KILL_PROCESS, ({ args }) => {
      const id = instanceOf.get((args as { uuid?: unknown } | null)?.uuid)
      if (id) note(STOPPED, id, Date.now())
      return undefined
    })

    const here = () => {
      const { path, params } = api.route()
      const at = instanceIn(path)
      return at && params.id ? { id: params.id, isLogs: !!at[2] } : null
    }
    const isBusy = () => {
      game ??= api.componentProvide<Game>(INSTANCE)
      return !game || !!(game.playing?.value || game.loading?.value || game.stopping?.value)
    }
    let joined: { all: Item[]; pack: unknown; items: Item[] } | null = null
    const itemsOf = (id: string): { items: Item[]; isWhole: boolean } | null => {
      const manager = page.manager()
      if (manager) {
        const items = allItems(api, page)
        return items && manager.persistKey === id ? { items, isWhole: true } : null
      }
      const all = api.contentQuery<{ contentItems?: Item[] | null }>(['instances', 'content', id])?.contentItems
      const pack = api.contentQuery<Item[]>(['linkedModpackContent', id])
      if (!Array.isArray(all)) return null
      if (joined?.all !== all || joined.pack !== pack) joined = { all, pack, items: [...(Array.isArray(pack) ? pack : []), ...all] }
      return { items: joined.items, isWhole: false }
    }
    let concerned: { found: Found; items: Item[]; files: string[]; list: Item[]; isOver: boolean } | null = null
    const concernedBy = (found: Found, items: Item[], files = NO_FILES) => {
      if (concerned?.found !== found || concerned.items !== items || concerned.files !== files) {
        const isGone = items.length > 0 && files.some((file) => !items.some((item) => item.file_name === file))
        concerned = { found, items, files, list: related(found, items), isOver: isGone || isSettled(found, items) }
      }
      return concerned
    }
    const updatesFor = (id: string, found: Found, files?: string[]) => concernedBy(found, itemsOf(id)?.items ?? [], files).list.map((item) => [item.id, item.has_update, numbers.get(item.update_version_id ?? '')])
    const askNumbers = async (found: Found, items: Item[]): Promise<void> => {
      const ids = updatesOf(found, items).flatMap((item) => item.update_version_id ?? []).filter((id) => !numbers.has(id))
      if (!ids.length) return
      const asked = loadVersions(api, ids).then((versions) => {
        for (const id of ids) numbers.set(id, versions.get(id)?.version_number ?? '')
        refresh()
      })
      await Promise.race([asked.catch(() => {}), new Promise<void>((resolve) => void api.after(NUMBER_LIMIT_MS, resolve))])
    }
    const failed = (e: unknown, isAsked = false) => {
      report.lastError = message(e)
      if (e instanceof NoProgram) reader.missing(message(e))
      else if (!isAsked) api.report(`crash not read (${message(e)})`)
      return null
    }

    const refresh = () => {
      card.refresh()
      logCard.refresh()
    }
    const close = (id: string, at: number) => note(CLOSED, id, at)
    const settle = (mine: Run, items: Item[], found: Found) => {
      const before = known.get(mine.id)
      const isSame = !!before && before.found.at === found.at && before.isWhole >= mine.isWhole
      if (isSame) found = before.found
      mine.files = isSame ? before.files : related(found, items).map((item) => item.file_name)
      known.set(mine.id, { found, files: mine.files, isWhole: mine.isWhole || isSame })
      const isNew = found.at > after(mine.id) && (found.at !== closedAt(mine.id) || waiting?.id === mine.id)
      const isShown = isNew && isCrash(found) && !wasStopped(mine.id, found) && !concernedBy(found, items, mine.files).isOver
      if (isNew && !isShown && mine.isWhole) close(mine.id, found.at)
      mine.found = isShown ? found : null
    }
    const look = async (mine: Run, items: Item[], times = 1): Promise<void> => {
      try {
        const before = known.get(mine.id)
        const seen = before && before.isWhole >= mine.isWhole ? before.found.at : 0
        const found = await reader.ask(mine.id, items, { since: Math.max(after(mine.id), seen) })
        if (run !== mine) return
        if (!found.ended && times < MOST_LOOKS && Date.now() - found.at < STILL_WRITTEN_MS) {
          api.after(1000, () => void (run === mine && look(mine, items, times + 1)))
          return
        }
        if (found.crashed) await askNumbers(found, items)
        if (run !== mine) return
        settle(mine, items, found)
      } catch (e) {
        if (run === mine) mine.found = failed(e)
      }
      refresh()
    }
    const current = (): Run | null => {
      const at = here()
      if (!at) return null
      if (isBusy()) {
        if (!run?.doing) run = null
        return null
      }
      const now = itemsOf(at.id)
      if (run?.id !== at.id || (now?.isWhole && !run.isWhole)) {
        if (!now) return null
        const mine: Run = { id: at.id, isWhole: now.isWhole, files: [] }
        run = mine
        void look(mine, now.items)
        return null
      }
      if (!run.found) return null
      if (isSearching(run.id) || (now && !run.doing && !run.done && concernedBy(run.found, now.items, run.files).isOver)) {
        close(run.id, run.found.at)
        run.found = null
        return null
      }
      return run
    }

    const leaveLogs = () => {
      mark?.dispose()
      mark = null
      screen = null
      logs = undefined
    }
    const openConsole = () => {
      const now = here()?.isLogs ? document.querySelector('.app-viewport .xterm') : null
      if (now !== screen) {
        leaveLogs()
        screen = now
      }
      if (screen) logs ??= api.componentProvide<Logs>(LOGS)
      const source = logs?.logSources?.value?.[logs.activeLogSourceIndex?.value ?? -1]
      const box = screen?.closest('.card-surface')?.parentElement
      return logs && source && box?.parentElement ? { logs, source, box, column: box.parentElement } : null
    }
    const chosenLog = (id: string, name: string): Found | null => {
      if (isBusy()) return null
      if (chosen?.id !== id || chosen.name !== name) {
        const mine: Chosen = { id, name }
        chosen = mine
        reader
          .ask(id, itemsOf(id)?.items ?? [], name === LATEST ? {} : { log: name })
          .then(async (found) => {
            if (name === LATEST) await askNumbers(found, itemsOf(id)?.items ?? [])
            return found
          })
          .catch((e: unknown) => failed(e, true))
          .then((found) => {
            mine.found = found && found.causes.length > 0 && isCrash(found) && !(name === LATEST && wasStopped(id, found)) ? found : null
            refresh()
          })
      }
      return chosen.found ?? null
    }
    const inLogs = () => {
      const at = here()
      const now = at?.isLogs ? openConsole() : null
      if (!at || !now) return null
      const { source, box } = now
      const own = source.live ? (current()?.found ?? null) : chosenLog(at.id, source.name)
      const theirs = box.querySelector(':scope>.mb-2.shrink-0')
      const isLast = source.live || source.name === LATEST
      return own && (isSure(own) || !theirs) && !(isLast && isSearching(at.id)) ? { ...now, id: at.id, found: own, theirs, isLast } : null
    }
    const jump = (id: string, proof: Proof, until = Date.now() + JUMP_LIMIT_MS, picked: number | null = null) => {
      if (here()?.id !== id) return
      const now = openConsole()
      const active = now?.logs.activeLogSourceIndex
      if (now && active) {
        const sources = now.logs.logSources?.value ?? []
        const latest = sources.findIndex(({ name }) => name === LATEST)
        const isGone = proof.file === LAUNCHER && !!now.source.live && !now.logs.logLines.value.length && latest >= 0
        const named = isGone ? latest : sources.findIndex(({ name, live }) => (proof.file === LAUNCHER ? live : name === proof.file))
        if (picked !== null && active.value !== picked) return
        if (named >= 0) active.value = picked = named
        if (isGone || (named >= 0 && showLine(now.logs.logLines.value, proof))) return
      }
      if (Date.now() < until) api.after(150, () => jump(id, proof, until, picked))
    }
    const showLine = (lines: Line[], proof: Proof): boolean => {
      const view = findLogView()
      if (!view || !lines.length) return false
      const text = proof.text.replace(/\.{3}$/, '')
      const near = (i: number) => Math.abs(i - proof.line + 1)
      const same = lines.flatMap((line, i) => (plain(line.text).trim().startsWith(text) ? [i] : [])).sort((a, b) => near(a) - near(b))
      const index = same[0] ?? proof.line - 1
      const line = lines[index]
      const shown = shownBy(view.levels(), view.search())
      if (!line || (shown && !shown(line))) return !!line
      mark ??= createMark(view.terminal)
      if (!mark.show(shown ? lines.slice(0, index).filter(shown).length : index, line)) return false
      const surface = screen?.closest('.card-surface')
      const top = surface?.getBoundingClientRect().top ?? 0
      if (top < 0 || top + LINE_IN_VIEW_PX > window.innerHeight) surface?.scrollIntoView({ block: 'nearest' })
      return true
    }
    const ownPath = () => api.route().path.replace(/^(\/instance\/[^/]+).*/, '$1')
    const openLog = (id: string, proof: Proof) => {
      if (here()?.isLogs) return jump(id, proof)
      wanted = { id, proof }
      api.push({ path: `${ownPath()}/logs` })
    }

    const comesTrue = (mine: Run, manager: Manager, test: (items: Item[]) => boolean, ms: number) =>
      new Promise<boolean>((resolve) => {
        let until = Date.now() + ms
        const check = () => {
          if (run !== mine || page.manager() !== manager) return resolve(false)
          if (test(manager.items.value) || test(allItems(api, page) ?? [])) return resolve(true)
          if (manager.busy?.value) until = Date.now() + ms
          if (Date.now() > until) return resolve(false)
          api.after(250, check)
        }
        check()
      })
    const carryOut = async (mine: Run, manager: Manager, act: Change): Promise<string | null> => {
      const { item, mod } = act
      const { project, update_version_id: next } = item
      if (act.do === 'update') {
        if (!project || !next || !manager.applyUpdates) return null
        const version = (await loadVersions(api, [next])).get(next)
        if (!version || run !== mine || page.manager() !== manager || isBusy()) return null
        const { applyUpdates } = manager
        const update = () => {
          if (!navigator.onLine) throw new NotNow(words.offline)
          return applyUpdates([{ id: item.id, projectId: project.id, version }])
        }
        await changeMods(api, mine.id, update, project.id)
        const isThere = await comesTrue(mine, manager, (items) => items.some((one) => one.project?.id === project.id && one.version?.id === next), UPDATE_LIMIT_MS)
        return isThere ? strings.updated({ mod, version: version.version_number }) : null
      }
      const on = act.do === 'turnOn'
      const file = item.file_name.replace(/\.disabled$/i, '')
      await changeMods(api, mine.id, () => manager.setEnabled([item], on))
      const isThere = await comesTrue(mine, manager, (items) => items.some((one) => one.enabled === on && one.file_name.replace(/\.disabled$/i, '') === file), TOGGLE_LIMIT_MS)
      return isThere ? (on ? strings.turnedOn : strings.turnedOff)({ mod }) : null
    }
    const start = async (id: string, wish: Change) => {
      const mine = run
      const manager: Manager | null = page.manager()
      const [cause] = mine?.found?.causes ?? []
      const at = mine?.found?.at
      if (!mine || !manager || !cause || at === undefined || mine.id !== id || manager.persistKey !== id || mine.doing || isBusy() || manager.busy?.value) return
      const act = actsFor(cause, allItems(api, page) ?? [], knownOf(id)).acts.find((one): one is Change => isSame(one, wish))
      mine.doing = true
      mine.trouble = ''
      refocus = true
      refresh()
      try {
        const done = act ? await carryOut(mine, manager, act) : null
        if (act && done) {
          mine.done = done
          mine.isWithout = losesBlocks(cause, [act])
          close(mine.id, at)
        }
      } catch (e) {
        report.lastError = message(e)
        if (e instanceof NotNow) mine.trouble = e.message
        else if (e instanceof Error) api.loadFailed('the change', e)
      }
      mine.doing = false
      mine.trouble = mine.done ? '' : mine.trouble || strings.failed
      refocus = true
      refresh()
    }
    const perform = (id: string, act: Act) => {
      if (isBusy()) return
      if (act.do === 'java' || act.do === 'installation') {
        const own = game?.instance?.value
        const isShared = own?.shared_instance?.role === 'owner' && !own.quarantined
        game?.openSettings?.(act.do === 'installation' ? INSTALLATION_TAB : JAVA_TAB + (isShared ? 1 : 0))
      } else if (act.do === 'find') api.push({ path: '/browse/mod', query: { i: id, q: act.mod } })
      else if (act.do === 'versions') api.push({ path: `/project/${act.item.project?.id ?? ''}/versions`, query: { i: id } })
      else if (page.manager()) void start(id, act)
      else {
        const mine = { id, act }
        waiting = mine
        if (!run?.found) run = null
        api.after(WAITING_LIMIT_MS, () => {
          if (waiting === mine) waiting = null
        })
        api.push({ path: ownPath() })
      }
    }

    const knownOf = (id: string) => {
      const manager: Manager | null = page.manager()
      const may = (right: 'toggle' | 'changeVersion') => (item: Item) => (manager ? manager.permissions?.(item)[right] === true : !item.locked)
      const minecraft = api.contentQuery<Instance[]>(['instances', 'list'])?.find((one) => one.id === id)?.game_version ?? ''
      return { toggle: may('toggle'), changeVersion: may('changeVersion'), minecraft, next: (item: Item) => numbers.get(item.update_version_id ?? '') }
    }
    const buttonsFor = (id: string, found: Found): Buttons => {
      const [cause] = found.causes
      if (!cause || !(isSure(found) || isAboutJava(found))) return NO_BUTTONS
      const items = itemsOf(id)?.items ?? []
      void askNumbers(found, items)
      const { acts, isPick, saysAll } = actsFor(cause, items, knownOf(id))
      const busy = !!run?.doing || !!page.manager()?.busy?.value
      const buttons = acts.map((act, i) => {
        const label = 'mod' in act ? strings[act.do]({ mod: act.mod }) : strings[act.do]
        const one = button(label, () => perform(id, act), 'small')
        if (!i && !isPick && isSure(found)) one.classList.add('main')
        one.disabled = busy
        return one
      })
      return { acts: buttons, saysAll, losesBlocks: losesBlocks(cause, acts) }
    }
    const toWorlds = () => {
      const path = `${ownPath()}/worlds`
      const link = el(document, 'a', { text: strings.backUp, attrs: { href: path } })
      link.addEventListener('click', (event) => {
        event.preventDefault()
        api.push({ path })
      })
      return link
    }
    const render = (element: HTMLElement, id: string, found: Found, titles: [sure: string, unsure: string], head: HTMLElement[], isOnContent: boolean, { acts, saysAll, losesBlocks }: Buttons) => {
      const clean = reader.clean(id)
      const [cause] = found.causes
      const sure = isSure(found)
      const title = el(document, 'b', { text: sure ? titles[0] : titles[1] })
      const seen = seenIn(found)
      const describes = cause && (sure || !seen.length || isInTheWorld(cause))
      const text: Part[] = !cause ? [strings.unknown] : describes ? whatHappened(cause) : strings.seen.parts<Part>({ mods: { name: listed(seen) } })
      const advice = cause && describes && !saysAll ? whatToDo(cause) : []
      element.classList.add('modranth-crash-reason')
      element.setAttribute('role', 'region')
      element.setAttribute('aria-label', title.textContent ?? '')
      element.tabIndex = -1
      element.append(
        el(document, 'div', { class: 'modranth-line modranth-crash-reason-head' }, [
          el(document, 'div', { class: 'modranth-line grow' }, [el(document, 'span', { class: `modranth-dot${sure ? ' bad' : ''}` }), title, ...(sure ? [] : [el(document, 'span', { class: 'modranth-tag warn', text: strings.notSure })])]),
          el(document, 'div', { class: 'modranth-line' }, isOnContent ? head : [...head, ...acts]),
        ]),
        el(document, 'div', { class: 'modranth-crash-reason-body' }, [
          el(document, 'div', { class: 'modranth-crash-reason-text' }, [el(document, 'p', {}, draw(text, clean)), ...(advice.length ? [el(document, 'p', {}, draw(advice, clean))] : []), ...(losesBlocks ? [el(document, 'p', {}, strings.beforeTurnOff.parts<string | Node>({ backUp: toWorlds() }))] : [])]),
          ...(isOnContent && acts.length ? [el(document, 'div', { class: 'modranth-crash-reason-buttons' }, acts)] : []),
        ]),
      )
      report.shown = cause ? `${cause.id} ${cause.sure}` : 'unknown'
      return title
    }
    const proofBox = (id: string, found: Found): HTMLElement[] => {
      const cause = found.causes[0]
      const proof = cause?.proof[0]
      if (!cause || !proof?.text) return []
      const clean = reader.clean(id)
      return [
        el(document, 'div', { class: 'modranth-crash-reason-proof' }, [
          el(document, 'span', { text: strings.line({ line: String(proof.line), file: proof.file }) }),
          ...marked(clean(proof.text.replace(/^- /, '')), cause).map(({ text, isHit }) => (isHit ? el(document, 'mark', { text }) : text)),
        ]),
      ]
    }
    const finder = () => document.querySelector<HTMLButtonElement>(FINDER)

    const card = notice(api, page, 'crash-reason', {
      shown() {
        const now = current()
        if (waiting && now && page.manager()) {
          const { id, act } = waiting
          waiting = null
          void start(id, act)
        }
        return !!now?.found
      },
      key: () => (run?.found ? JSON.stringify([run.id, run.found.at, run.doing, run.done, run.trouble, !!page.manager()?.busy?.value, !!finder(), updatesFor(run.id, run.found, run.files)]) : ''),
      render(element, onUnmount) {
        const mine = run
        const found = mine?.found
        if (!mine || !found) return
        const end = cross(words.close, () => {
          close(mine.id, found.at)
          mine.found = null
          refresh()
        })
        if (refocus) {
          refocus = false
          api.after(0, () => element.focus({ preventScroll: true }))
        }
        if (mine.done) {
          element.classList.add('modranth-crash-reason')
          element.setAttribute('role', 'status')
          element.tabIndex = -1
          element.append(el(document, 'div', { class: 'modranth-line' }, [el(document, 'span', { class: 'modranth-dot good' }), el(document, 'span', { class: 'grow' }, [el(document, 'b', { text: mine.done }), ` ${strings.startAgain} `, ...(mine.isWithout ? strings.beforeWorlds.parts<string | Node>({ backUp: toWorlds() }) : [])]), end]))
          return
        }
        const titles = (): [string, string] => {
          const when = ago(found.at)
          return when ? [strings.why({ ago: when }), strings.crashed({ ago: when })] : [strings.whyNow, strings.crashedNow]
        }
        const proof = proofIn(found)
        const buttons = buttonsFor(mine.id, found)
        const find = !isSure(found) && isFindable(found) ? finder() : null
        if (find) buttons.acts = [button(strings.findTheMod, () => finder()?.click(), 'small')]
        const title = render(element, mine.id, found, titles(), [...(proof ? [button(strings.openLog, () => openLog(mine.id, proof), 'small')] : []), end], true, buttons)
        element.append(...proofBox(mine.id, found))
        if (mine.doing || mine.trouble) element.append(el(document, 'p', { text: mine.doing ? strings.working : (mine.trouble ?? ''), attrs: { role: 'status' } }))
        let stop = () => {}
        const tick = () => {
          stop = api.after(MINUTE_MS, () => {
            title.textContent = titles()[isSure(found) ? 0 : 1]
            tick()
          })
        }
        tick()
        onUnmount(() => stop())
      },
    })

    const logCard = api.island({
      id: 'crash-reason-log',
      place() {
        const now = inLogs()
        if (wanted && here()?.isLogs && openConsole()) {
          const { id, proof } = wanted
          wanted = null
          jump(id, proof)
        }
        return now ? { parent: now.column, before: now.box } : null
      },
      key() {
        const now = inLogs()
        return now ? JSON.stringify([now.id, now.source.name, now.found.at, now.isLast && updatesFor(now.id, now.found, now.source.live ? run?.files : undefined)]) : ''
      },
      render(element) {
        const now = inLogs()
        if (!now) return
        element.className = 'modranth-notice'
        const { id, found, source, isLast } = now
        const proof = proofIn(found)
        const isHere = proof && (proof.file === source.name || (source.live && proof.file === LAUNCHER))
        const head = proof ? [button(isHere ? strings.showLine({ line: String(proof.line) }) : strings.openLog, () => openLog(id, proof), 'small')] : []
        render(element, id, found, [strings.whyHere, strings.crashedHere], head, false, isLast ? buttonsFor(id, found) : { ...NO_BUTTONS, saysAll: true })
      },
    })
    api.markHidden(() => {
      const theirs = here()?.isLogs ? inLogs()?.theirs : null
      return theirs ? [theirs] : []
    }, 'crash-reason')

    api.onRoute(() => {
      const at = here()
      if (!at || at.id !== run?.id) {
        game = undefined
        run = null
      }
      if (waiting?.id !== at?.id) waiting = null
      if (wanted?.id !== at?.id) wanted = null
      if (!at?.isLogs) {
        chosen = null
        leaveLogs()
      }
    })
    api.onDispose(leaveLogs)
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
