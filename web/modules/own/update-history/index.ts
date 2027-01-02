import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, type Shape } from '../../../loader/src/ui/dom.ts'
import { changeMods, NotNow } from '../../shared/add.ts'
import { contentPage, loadVersions, onUpdates, type ContentManager, type Item } from '../../shared/content.ts'
import { moment } from '../../shared/days.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { notice, tool } from '../../shared/places.ts'
import { button, cross, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { begin, confirm, happened, stateOf, trim, type Entry, type Histories, type History, type Mod } from './history.ts'
import { states, strings } from './strings.ts'

interface Job {
  kind?: string
  status?: string
  instance_id?: string | null
  target?: { instance_id?: string | null }
}

interface AppEvents {
  on?(type: 'install_job', fn: (job: Job) => void): () => void
}

interface HistoryWindow {
  view: AppWindow
  draw(): void
  say(texts: string[], buttons?: HTMLButtonElement[]): void
  ask(mods: Mod[]): Promise<void>
}

interface Run {
  id: string
  mods: Mod[]
  until: number
  failed: boolean
}

type Manager = ContentManager & { persistKey: string; applyUpdates: NonNullable<ContentManager['applyUpdates']>; permissions?(item: Item): { changeVersion?: boolean } }

const KEY = 'kept.history'
const NOTICE_DAYS = 7
const QUIET_MS = 10000
const AFTER_FAILURE_MS = 3000
const FAILED = ['failed', 'interrupted', 'canceled']
const CLOCK: Shape[] = [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2' }]]

const happenedText = ({ mods, back }: Entry) => (back ? strings.areBack : strings.updated)({ count: mods.length })

const report = { manager: false, entries: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let all: Histories = {}
    let recent: { from: Entry[]; entries: Entry[] } | null = null
    let seen: Item[] | null = null
    let goingBack = false
    let open: HistoryWindow | null = null
    let run: Run | null = null
    let release = () => {}

    const read = () => {
      const kept = api.stored<Histories>(KEY)
      all = kept && typeof kept === 'object' ? Object.fromEntries(Object.entries(kept).filter(([, history]) => Array.isArray(history?.entries))) : {}
    }
    read()

    const page = contentPage(api, {
      arrive(manager) {
        report.manager = true
        release = onUpdates(manager, (selections) => {
          try {
            const here = current()
            if (!here) return
            const history = all[here.persistKey]
            const entries = begin(history?.entries ?? [], here.items.value, selections, Date.now(), goingBack)
            if (entries.length && entries !== history?.entries) save(here.persistKey, { ...history, entries })
          } catch (e) {
            report.lastError = message(e)
            api.report(`update not remembered (${message(e)})`)
          }
        })
      },
      leave() {
        release()
        seen = null
        report.manager = false
      },
    })
    const current = (): Manager | null => {
      const manager = page.manager()
      return manager?.target.value.kind === 'instance' && manager.persistKey && manager.applyUpdates ? (manager as Manager) : null
    }
    const past = (): Entry[] => {
      const from = all[current()?.persistKey ?? '']?.entries
      if (!from) return []
      if (recent?.from !== from) recent = { from, entries: happened(from) }
      return recent.entries
    }
    const refresh = () => {
      report.entries = past().length
      line.refresh()
      history.refresh()
      open?.draw()
    }
    const save = (id: string, history: History) => {
      all = trim({ ...all, [id]: history }, Date.now())
      api.store(KEY, all)
      refresh()
    }

    const newest = (): Entry | null => {
      const entry = past()[0]
      return entry && entry.at > (all[current()?.persistKey ?? '']?.closed ?? 0) && Date.now() - entry.at < NOTICE_DAYS * 86400e3 ? entry : null
    }
    const installed = (manager: Manager): Map<string, Item[]> => {
      const found = new Map<string, Item[]>()
      for (const item of manager.items.value) if (item.project) found.set(item.project.id, [...(found.get(item.project.id) ?? []), item])
      return found
    }
    const stateFor = (manager: Manager, items: Map<string, Item[]>) => (mod: Mod) => stateOf(mod, items.get(mod.project) ?? [], (item) => manager.permissions?.(item).changeVersion !== false)
    const isBack = (items: Map<string, Item[]>, mod: Mod) => !!items.get(mod.project)?.some((item) => item.version?.id === mod.from.id)

    const conclude = () => {
      const manager = current()
      if (!run || !open || !manager) return
      const { mods } = run
      const items = installed(manager)
      const missing = mods.filter((mod) => !isBack(items, mod)).map((mod) => mod.title)
      const done = mods.length - missing.length
      const { view, say, draw } = open
      run = null
      draw()
      say([!missing.length ? strings.done({ count: done }) : done ? strings.partly({ done, all: mods.length, projects: missing.join(', ') }) : strings.failed], [button(words.close, view.close, 'main')])
    }
    const settle = () => {
      const manager = current()
      if (!manager || manager.busy?.value || manager.items.value === seen) return
      seen = manager.items.value
      const kept = all[manager.persistKey]
      const entries = kept && confirm(kept.entries, seen, Date.now())
      if (entries && entries !== kept.entries) save(manager.persistKey, { ...kept, entries })
      else open?.draw()
      const items = run && installed(manager)
      if (run && items && run.mods.every((mod) => isBack(items, mod))) conclude()
    }
    const watchRun = (mine: Run) => {
      if (run !== mine) return
      if (!mine.failed && current()?.busy?.value) mine.until = Date.now() + QUIET_MS
      if (Date.now() > mine.until) conclude()
      else api.after(1000, () => watchRun(mine))
    }
    const forgetFailed = (id: string) => {
      const kept = all[id]
      if (kept) save(id, { ...kept, entries: happened(kept.entries) })
    }
    const fail = (mine: Run) => {
      forgetFailed(mine.id)
      mine.failed = true
      mine.until = Date.now() + AFTER_FAILURE_MS
      api.refreshQuery(['instances', 'content', mine.id])
    }
    const goBack = (mods: Mod[]) => {
      const manager = current()
      if (!manager || !open) return
      const items = installed(manager)
      const state = stateFor(manager, items)
      const selections = mods.flatMap((mod) => (state(mod) === 'can' ? [{ id: items.get(mod.project)?.[0]?.id ?? '', projectId: mod.project, version: { id: mod.from.id } }] : []))
      if (!selections.length) {
        open.say([strings.nothing])
        return
      }
      const mine: Run = { id: manager.persistKey, mods, until: Date.now() + QUIET_MS, failed: false }
      run = mine
      open.say([strings.running])
      open.draw()
      changeMods(api, mine.id, async () => {
        if (run !== mine) return
        if (!navigator.onLine) throw new NotNow(words.offline)
        goingBack = true
        try {
          return manager.applyUpdates(selections)
        } finally {
          goingBack = false
        }
      }).catch((e: unknown) => {
        if (!(e instanceof NotNow)) return fail(mine)
        if (run !== mine) return
        run = null
        open?.draw()
        open?.say([e.message])
      })
      watchRun(mine)
    }

    const createWindow = (): HistoryWindow => {
      let turn = 0
      const view = openWindow(api, {
        title: strings.title,
        onClose() {
          turn++
          open = null
          run = null
        },
      })
      view.footer.setAttribute('aria-live', 'polite')
      const say = (texts: string[], buttons: HTMLButtonElement[] = []) => {
        turn++
        view.footer.replaceChildren(
          ...(texts.length ? [el(document, 'div', { class: 'modranth-update-history-say grow' }, texts.map((text, i) => el(document, 'p', { text, class: i ? '' : 'modranth-strong' })))] : []),
          ...buttons,
        )
        buttons[0]?.focus()
      }
      const ask = async (mods: Mod[]) => {
        const manager = current()
        if (!manager || run) return
        const state = stateFor(manager, installed(manager))
        const wanted = mods.filter((mod) => state(mod) === 'can')
        say([wanted.length ? strings.checking : strings.nothing])
        if (!wanted.length) return
        const mine = turn
        try {
          const reason = await whyNotNow(api, manager.persistKey)
          if (mine !== turn) return
          if (reason) return say([reason])
          const versions = await loadVersions(api, wanted.map((mod) => mod.from.id))
          if (mine !== turn) return
          const there = wanted.filter((mod) => versions.get(mod.from.id)?.project_id === mod.project)
          const lost = wanted.filter((mod) => !there.includes(mod)).map((mod) => mod.title)
          const [first] = there
          if (!first) {
            say([strings.noneLeft({ projects: lost.join(', ') })])
            return
          }
          say(
            [there.length === 1 ? strings.askOne({ project: first.title, version: first.from.number }) : strings.ask({ count: there.length }), strings.worlds, ...(lost.length ? [strings.staysOut({ projects: lost.join(', ') })] : [])],
            [button(words.cancel, () => say([])), button(strings.undo, () => goBack(there), 'main')],
          )
        } catch (e) {
          report.lastError = message(e)
          api.loadFailed('old versions', e)
          if (mine === turn) say([strings.offline])
        }
      }
      const act = (label: string, name: string, key: string, mods: Mod[], kind: 'small' | 'quiet') => {
        const found = button(label, () => void ask(mods), kind)
        found.setAttribute('aria-label', name)
        found.dataset.for = key
        found.disabled = run !== null
        return found
      }
      const draw = () => {
        const manager = current()
        if (!manager) return
        const items = installed(manager)
        const state = stateFor(manager, items)
        const focused = view.body.contains(document.activeElement) ? document.activeElement?.getAttribute('data-for') : null
        const top = view.body.scrollTop
        const row = (entry: Entry, mod: Mod) => {
          const now = state(mod)
          return el(document, 'div', { class: 'modranth-entry' }, [
            entryIcon(items.get(mod.project)?.[0]?.project?.icon_url),
            el(document, 'div', { class: 'grow' }, [
              el(document, 'div', { class: 'modranth-strong modranth-cut', text: mod.title }),
              el(document, 'div', { class: 'modranth-update-history-versions', text: `${mod.from.number} → ${mod.to.number}` }),
            ]),
            now === 'can' ? act(strings.undo, strings.undoProject({ project: mod.title, version: mod.from.number }), `${entry.at} ${mod.project}`, [mod], 'quiet') : el(document, 'span', { class: 'modranth-update-history-state', text: states[now] }),
          ])
        }
        view.body.replaceChildren(
          ...past().map((entry) => {
            const heading = strings.when(moment(entry.at))
            return el(document, 'section', { attrs: { 'data-at': String(entry.at), 'aria-label': heading } }, [
              el(document, 'div', { class: 'modranth-update-history-head' }, [
                el(document, 'div', {}, [el(document, 'h3', { text: heading }), el(document, 'p', { text: happenedText(entry) })]),
                ...(entry.mods.some((mod) => state(mod) === 'can') ? [act(strings.undoUpdate, strings.undoUpdateWhen(moment(entry.at)), String(entry.at), entry.mods, 'small')] : []),
              ]),
              el(document, 'div', {}, entry.mods.map((mod) => row(entry, mod))),
            ])
          }),
        )
        view.body.scrollTop = top
        if (focused) [...view.body.querySelectorAll<HTMLElement>('[data-for]')].find((e) => e.dataset.for === focused)?.focus({ preventScroll: true })
      }
      return { view, draw, say, ask }
    }
    const show = (at?: number): HistoryWindow => {
      open?.view.close()
      const shown = createWindow()
      open = shown
      shown.draw()
      if (at !== undefined) shown.view.body.querySelector(`[data-at="${at}"]`)?.scrollIntoView({ block: 'start' })
      return shown
    }

    api.onDomChange(settle)
    const line = notice(api, page, 'update-history', {
      shown: () => newest() !== null,
      key: () => {
        const entry = newest()
        return entry ? `${entry.at} ${entry.mods.length} ${new Date().getDate()}` : ''
      },
      render(element, onUnmount) {
        const entry = newest()
        if (!entry) return
        const hide = () => {
          const id = current()?.persistKey
          const kept = id && all[id]
          if (id && kept) save(id, { ...kept, closed: entry.at })
        }
        const close = cross(words.close, hide)
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: 'modranth-dot good' }),
            el(document, 'span', { class: 'grow' }, strings.happenedWhen.parts({ ...moment(entry.at), happened: el(document, 'b', { text: happenedText(entry) }) })),
            button(strings.whatChanged, () => void show(entry.at), 'small'),
            button(strings.undo, () => void show(entry.at).ask(entry.mods), 'small'),
            close,
          ]),
        )
        api.tooltip(close, words.close, onUnmount)
      },
    })
    const history = tool(api, page, 'update-history', {
      label: () => strings.history,
      tip: () => strings.historyTip,
      shapes: CLOCK,
      shown: () => past().length > 0,
      onClick: () => void show(),
    })
    api.onStored(KEY, () => {
      read()
      refresh()
    })
    const stop = api.rootProvide<AppEvents>('modrinth:appEvents')?.on?.('install_job', (job) => {
      const id = job.instance_id ?? job.target?.instance_id
      if (!id || job.kind !== 'bulk_update_content' || !FAILED.includes(job.status ?? '')) return
      if (run?.id === id) fail(run)
      else forgetFailed(id)
    })
    if (stop) api.onDispose(stop)
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
