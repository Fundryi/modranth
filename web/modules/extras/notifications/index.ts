import type { AppUser, IslandMissing, IslandPlace, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { createNames, inChunks, INBOX_PAGE, loadNames, toEntries } from './data.ts'
import type { Entry, Names, RawNotification } from './data.ts'
import { createBell, createInbox } from './inbox.ts'
import type { EntryStatus, Inbox } from './inbox.ts'
import { strings } from './strings.ts'

const OPEN_FRESH_MS = 60 * 1000
const FOCUS_FRESH_MS = 5 * 60 * 1000
const READ_GRACE_MS = 30 * 1000
const NAMES_WAIT_MS = 4000
const PAGE = 20

interface Account {
  id: string
  items: RawNotification[]
  loadedAt: number | null
  triedAt: number
  loading: boolean
  failed: boolean
  naming: boolean
  drawn: boolean
  names: Names
  gone: Map<string, number>
  status: Map<string, EntryStatus>
  busy: boolean
  error: string | null
  shown: number
}

const createAccount = (id: string): Account => ({
  id,
  items: [],
  loadedAt: null,
  triedAt: 0,
  loading: false,
  failed: false,
  naming: false,
  drawn: false,
  names: createNames(),
  gone: new Map(),
  status: new Map(),
  busy: false,
  error: null,
  shown: PAGE,
})

let facts = (): Record<string, unknown> => ({ ready: false })

function findPlace(): IslandPlace | IslandMissing {
  const bar = document.querySelector('.app-title-bar > section > .flex.mr-3 > .flex.gap-2.items-center')
  const pill = [...(bar?.children ?? [])].find((e) => e.matches('.rounded-xl.border.border-surface-5'))
  return bar && pill ? { parent: bar, before: pill } : { missing: strings.noPlace }
}

function ready(app: ReadyApi): void {
  let account: Account | null = null
  let bell: ReturnType<typeof createBell> | null = null
  let inbox: Inbox | null = null
  let opened = false
  let lastError: string | null = null

  const failed = (e: unknown) => {
    lastError = e instanceof Error ? e.message.slice(0, 200) : 'unknown error'
  }

  const draw = () => {
    const a = account
    bell?.setCount(a?.items.length ?? 0)
    if (!inbox || !a) return
    const entries = toEntries(a.items)
    const waiting = a.loadedAt === null || (a.naming && !a.drawn)
    if (!waiting) a.drawn = true
    inbox.draw({
      phase: !waiting ? 'list' : a.failed && !a.loading ? 'failed' : 'loading',
      stale: a.failed && !a.loading,
      busy: a.busy,
      error: a.error,
      entries: entries.slice(0, a.shown),
      hidden: Math.min(PAGE, Math.max(0, entries.length - a.shown)),
      names: a.names,
      status: a.status,
    })
    if (bell) inbox.place(bell.button)
  }

  const nameEntries = async (a: Account, items = a.items) => {
    a.naming = true
    draw()
    const named = loadNames(app, a.names, toEntries(items).slice(0, a.shown)).then(() => true)
    let stopWaiting = () => {}
    const waited = new Promise<false>((done) => {
      stopWaiting = app.after(NAMES_WAIT_MS, () => done(false))
    })
    const inTime = await Promise.race([named, waited])
    stopWaiting()
    a.naming = false
    if (!inTime) void named.then(() => account === a && draw())
  }

  const load = async (a: Account) => {
    if (a.loading) return
    const startedAt = Date.now()
    a.loading = true
    a.triedAt = startedAt
    draw()
    try {
      const all = await app.callClient<RawNotification[]>('notifications_v2', 'getUserNotifications', a.id)
      if (account !== a) return
      const unread = all.filter((n) => !n.read)
      if (opened) await nameEntries(a, unread)
      if (account !== a) return
      a.items = unread.filter((n) => (a.gone.get(n.id) ?? 0) < startedAt - READ_GRACE_MS)
      a.loadedAt = Date.now()
      a.failed = false
    } catch (e) {
      failed(e)
      app.loadFailed('notifications', e)
      a.failed = true
    }
    a.loading = false
    if (account === a) draw()
  }

  const remove = (a: Account, ids: string[]) => {
    for (const id of ids) a.gone.set(id, Date.now())
    a.items = a.items.filter((n) => !a.gone.has(n.id))
  }

  const sameUser = (a: Account) => {
    if (account !== a || app.user()?.id !== a.id) throw new Error('account changed')
  }

  const sendRead = async (a: Account, ids: string[]) => {
    for (const chunk of inChunks(ids)) {
      sameUser(a)
      if (chunk.length === 1) await app.callClient('notifications_v2', 'markAsRead', chunk[0])
      else await app.callClient('notifications_v2', 'markMultipleAsRead', chunk)
      remove(a, chunk)
    }
  }

  const markRead = async (a: Account, entry: Entry) => {
    if (a.busy || a.status.get(entry.key)?.busy) return
    const ids = entry.items.map((n) => n.id)
    a.status.set(entry.key, { busy: true, error: null })
    draw()
    try {
      await sendRead(a, ids)
      a.status.delete(entry.key)
    } catch (e) {
      failed(e)
      a.status.delete(entry.key)
      const left = toEntries(a.items).find((other) => other.items.some((n) => ids.includes(n.id)))
      if (left) a.status.set(left.key, { busy: false, error: strings.markReadFailed })
    }
    if (account === a) draw()
  }

  const markAllRead = async (a: Account) => {
    if (a.busy || [...a.status.values()].some((s) => s.busy)) return
    const ids = a.items.map((n) => n.id)
    a.busy = true
    a.error = null
    draw()
    try {
      await sendRead(a, ids)
    } catch (e) {
      failed(e)
      a.error = strings.markAllReadFailed
    }
    a.busy = false
    if (account === a) draw()
  }

  const close = (refocus: boolean) => {
    if (!opened) return
    opened = false
    popover.refresh()
    bell?.button.setAttribute('aria-expanded', 'false')
    if (refocus) bell?.button.focus()
  }

  const popover = app.island({
    id: 'notifications-inbox',
    place: () => (opened && bell ? { parent: document.body } : null),
    render(element, onUnmount) {
      const own = <T extends unknown[]>(run: (a: Account, ...args: T) => unknown) => (...args: T) => {
        if (account) void run(account, ...args)
      }
      inbox = createInbox(element, {
        open(view) {
          close(false)
          if ('route' in view.target) app.push({ path: view.target.route })
          else app.openExternal(view.target.url)
        },
        markRead: own(markRead),
        markAllRead: own(markAllRead),
        answer: () => app.openExternal(INBOX_PAGE),
        retry: own(load),
        showMore: own(async (a) => {
          a.shown += PAGE
          await nameEntries(a)
          if (account === a) draw()
        }),
        leave: () => close(true),
      })
      const onPointer = (event: Event) => {
        const target = event.target as Node
        if (element.contains(target) || bell?.button.contains(target)) return
        close(false)
        app.after(0, () => {
          if (document.activeElement === document.body) bell?.button.focus()
        })
      }
      const onKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        close(true)
      }
      const onResize = () => {
        if (bell) inbox?.place(bell.button)
      }
      document.addEventListener('pointerdown', onPointer, true)
      document.addEventListener('keydown', onKey, true)
      window.addEventListener('resize', onResize)
      onUnmount(() => {
        document.removeEventListener('pointerdown', onPointer, true)
        document.removeEventListener('keydown', onKey, true)
        window.removeEventListener('resize', onResize)
        inbox = null
      })
    },
  })

  const open = async (a: Account) => {
    opened = true
    a.shown = PAGE
    popover.refresh()
    if (!inbox) {
      opened = false
      return
    }
    bell?.button.setAttribute('aria-expanded', 'true')
    inbox.panel.focus()
    if (a.loading) return draw()
    if (a.failed || Date.now() - a.triedAt > OPEN_FRESH_MS) return load(a)
    await nameEntries(a)
    if (account === a) draw()
  }

  app.island({
    id: 'notifications-bell',
    place: () => (app.user() ? findPlace() : null),
    render(element, onUnmount) {
      element.className = 'relative flex'
      bell = createBell(() => {
        if (opened) close(true)
        else if (account) void open(account)
      })
      element.append(bell.button)
      draw()
      onUnmount(() => {
        bell = null
        close(false)
      })
    },
  })

  const setUser = (user: AppUser | null | undefined) => {
    if (user === undefined || (user?.id ?? null) === (account?.id ?? null)) return
    close(false)
    account = user ? createAccount(user.id) : null
    draw()
    if (account) void load(account)
  }

  const onFocus = () => {
    if (account && Date.now() - account.triedAt > FOCUS_FRESH_MS) void load(account)
  }

  app.onUser(setUser)
  app.onRoute(() => close(false))
  let frame = 0
  app.onDomChange(() => {
    if (!inbox || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (bell) inbox?.place(bell.button)
    })
  })
  window.addEventListener('focus', onFocus)
  app.onDispose(() => {
    window.removeEventListener('focus', onFocus)
    cancelAnimationFrame(frame)
    account = null
  })
  setUser(app.user())

  facts = () => ({ ready: true, signedIn: !!account, bell: !!bell, open: opened, unread: account?.items.length ?? 0, loaded: account?.loadedAt != null, lastError })
}

const bellStrategy: StrategyHooks = { ready, snapshot: () => facts() }

const code: ModuleCode = { 'title-bar-bell': bellStrategy }

export default code
