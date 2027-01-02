import type { ReadyApi } from '../../../loader/src/api.ts'
import { Refused } from '../../../loader/src/fetch-filter.ts'
import { ACCOUNT_COMMANDS, accountFor, accountsOf } from '../../shared/accounts.ts'
import { OURS } from '../../shared/gate.ts'
import { holdAccount, isBeingChanged, isSigningIn, watchAccount } from './lock.ts'
import { strings } from './strings.ts'

export interface AppEvents {
  on(type: 'process', handler: (event: { instance_id: string; event: string }) => void): () => void
  on(type: 'log', handler: (event: { instance_id: string; message?: string | null }) => void): () => void
}

interface Popup {
  id: unknown
  title: string
  text: string
  buttons: Array<{ label: string; color: 'standard'; action(): void }>
}

export interface Popups {
  addPopupNotification(popup: Omit<Popup, 'id'> & { contentType: 'standard'; type: 'info' | 'warning'; autoCloseMs: number | null; dismissible: boolean; waiting?: boolean }): { id: unknown }
  getNotifications(): Popup[]
  removeNotification(id: unknown): void
}

interface Switched {
  usual: string
  instance: string
  at: number
}

interface Start {
  id: string
  name: string
  own: string | null
  state: 'waiting' | 'sent' | 'loading'
  hasLoaded: boolean
  why: Refused | null
  popup: unknown
  stop(why: Refused): void
  stopped: Promise<never>
  answer(): void
  answered: Promise<void>
  end(): void
  over: Promise<void>
}

const STARTS = ['plugin:instance|instance_run', 'plugin:worlds|start_join_singleplayer_world', 'plugin:worlds|start_join_server']
const PROCESSES = 'plugin:process|process_get_all'
const SWITCHED = 'kept.switched'
const HAS_LIBRARIES = /\bLWJGL version\b/i
const LOADS_MS = 25_000
const BUSY_MS = 400
const LOOK_MS = 500
const HUSH_MS = 5000
const WARNING_MS = 60_000

const codeOf = (e: unknown): string => (e instanceof Error ? e.message : String((e as { code?: unknown } | null)?.code ?? 'no reason'))

export const report = { starts: 0, waited: 0, switched: 0, refused: 0, lastError: null as string | null }

export function guardStarts(api: ReadyApi, events: AppEvents, popups: Popups, takeOnce: (instance: string) => string | null): void {
  const line: Start[] = []
  let stopLog: (() => void) | null = null
  let isOff = false

  const nameOf = (id: string) => api.contentQuery<Array<{ id: string; name: string }>>(['instances', 'list'])?.find((one) => one.id === id)?.name ?? api.contentQuery<{ name: string }>(['instances', 'summary', id])?.name ?? strings.thisInstance

  const open = (id: string): Start => {
    let stop = (_: Refused) => {}
    let answer = () => {}
    let end = () => {}
    const stopped = new Promise<never>((_, reject) => {
      stop = reject
    })
    stopped.catch(() => {})
    const answered = new Promise<void>((resolve) => {
      answer = resolve
    })
    const over = new Promise<void>((resolve) => {
      end = resolve
    })
    const start: Start = {
      id, name: nameOf(id), own: takeOnce(id) ?? accountFor(id), state: 'waiting', hasLoaded: false, why: null, popup: null, stopped, answer, answered, end, over,
      stop(why) {
        start.why ??= why
        hide(start)
        stop(start.why)
      },
    }
    return start
  }

  const shownOf = ({ popup }: Start) => (popup === null ? undefined : popups.getNotifications().find(({ id }) => id === popup))
  const hide = (start: Start) => {
    if (start.popup !== null) popups.removeNotification(start.popup)
    start.popup = null
  }
  const say = (start: Start, title: string, text: string) => {
    if (start.why) return
    const now = { title, text, buttons: [{ label: strings.cancel, color: 'standard' as const, action: () => start.stop(new Refused('', true)) }] }
    const shown = shownOf(start)
    if (shown) Object.assign(shown, now)
    else start.popup = popups.addPopupNotification({ contentType: 'standard', type: 'info', autoCloseMs: null, dismissible: false, waiting: true, ...now }).id
  }
  const sayWhoIsNext = () => {
    line.forEach((start, at) => {
      const ahead = line[at - 1]
      if (ahead && start.state === 'waiting') say(start, strings.after({ instance: start.name, other: ahead.name }), strings.afterWhy)
    })
  }

  const leave = (start: Start) => {
    const at = line.indexOf(start)
    if (at < 0) return
    line.splice(at, 1)
    start.end()
    if (line.length) return sayWhoIsNext()
    stopLog?.()
    stopLog = null
  }
  const hasLoaded = (id: string) => {
    const start = line.find((one) => one.id === id && one.state !== 'waiting')
    if (!start) return
    start.hasLoaded = true
    if (start.state === 'loading') leave(start)
  }

  const read = () => accountsOf(api, OURS)
  const use = async (id: string) => {
    await api.appCommand(ACCOUNT_COMMANDS.use, { user: id, ...OURS })
    const active = (await read()).filter((account) => account.active)
    if (active.length !== 1 || active[0]?.id !== id) throw new Error('the app kept another account')
  }
  const switched = () => api.stored<Switched>(SWITCHED)
  const forget = () => api.store(SWITCHED, null)
  const showCard = async () => {
    if ((await read()).some(({ active, isExpired }) => active && isExpired)) return
    await api.rootProvide<{ value?: { refreshValues?(): Promise<void> } | null }>('modrinth:minecraftAccounts')?.value?.refreshValues?.()
  }
  const putBack = async () => {
    const before = switched()
    if (!before) return
    try {
      await use(before.usual)
      forget()
    } catch (e) {
      const accounts = await read().catch(() => null)
      const usual = accounts?.find(({ id }) => id === before.usual)
      if (accounts && (!usual || (usual.active && accounts.filter(({ active }) => active).length === 1))) return forget()
      report.lastError = codeOf(e)
      popups.addPopupNotification({ contentType: 'standard', type: 'warning', title: strings.notBack, text: strings.notBackWhy, autoCloseMs: WARNING_MS, dismissible: true, buttons: [] })
    }
  }

  const prepare = async (start: Start): Promise<() => void> => {
    const { own, name } = start
    const stopWaiting = api.after(BUSY_MS, () => say(start, strings.soon({ instance: name }), strings.busy))
    const holding = holdAccount()
    const free = await Promise.race([holding, start.stopped]).catch((e: unknown) => {
      void holding.then((release) => release())
      throw e
    }).finally(stopWaiting)
    const release = () => void putBack().finally(free).then(() => (isOff ? showCard() : undefined)).catch((e: unknown) => api.report(`account card not read again (${codeOf(e)})`))
    try {
      if (own && isSigningIn()) throw new Refused(strings.signingIn({ instance: name }))
      if (!own && !switched()) {
        hide(start)
        return release
      }
      const accounts = await read().catch(() => {
        throw new Refused(strings.unread({ instance: name }))
      })
      const active = accounts.filter((one) => one.active)
      const usual = accounts.find(({ id }) => id === switched()?.usual) ?? active[0]
      const account = own ? accounts.find(({ id }) => id === own) : usual
      if (own && !account) throw new Refused(strings.gone({ instance: name }))
      if (account && (!account.active || active.length > 1)) {
        say(start, strings.startsAs({ instance: name, account: account.name }), strings.switching)
        if (usual) api.store(SWITCHED, { usual: usual.id, instance: start.id, at: Date.now() } satisfies Switched)
        await use(account.id).catch((e: unknown) => {
          report.lastError = codeOf(e)
          throw new Refused(strings.notSwitched({ instance: name, account: account.name }))
        })
        if (account === usual) forget()
        report.switched++
      } else hide(start)
      if (start.why) throw start.why
      return release
    } catch (e) {
      release()
      throw e
    }
  }

  const send = (start: Start, release = () => {}) => {
    start.state = 'sent'
    if (isOff) return release
    stopLog ??= events.on('log', ({ instance_id: id, message: text }) => {
      if (text && HAS_LIBRARIES.test(text)) hasLoaded(id)
    })
    return (isDone: boolean) => {
      hide(start)
      start.answer()
      release()
      if (isOff) return
      if (!isDone || start.hasLoaded) return leave(start)
      start.state = 'loading'
      api.after(LOADS_MS, () => leave(start))
    }
  }

  const stayStopped = (id: string) => {
    const key = ['instances', 'processes', id]
    const stop = api.onQueryChange(key, () => {
      if (api.contentQuery<unknown[]>(key)?.[0] !== true) return
      stop()
      api.refreshQuery(key)
    })
    api.after(HUSH_MS, stop)
  }

  const wait = async (start: Start) => {
    try {
      if (line[0] !== start) report.waited++
      sayWhoIsNext()
      for (let ahead = line[0]; ahead && ahead !== start; ahead = line[0]) await Promise.race([ahead.over, start.stopped])
      if (start.why) throw start.why
      const release = start.own || switched() || isBeingChanged() ? await prepare(start) : hide(start)
      const shown = shownOf(start)
      if (shown) shown.buttons = []
      return send(start, release || undefined)
    } catch (e) {
      hide(start)
      start.answer()
      leave(start)
      if (e instanceof Refused) {
        report.refused++
        if (e.isQuiet && !isOff) stayStopped(start.id)
        throw e
      }
      api.report(`start not prepared (${codeOf(e)})`)
      throw new Refused(strings.unread({ instance: start.name }))
    }
  }

  const gate = (args: unknown) => {
    const { instanceId: id } = (args ?? {}) as { instanceId?: unknown }
    if (typeof id !== 'string') return null
    report.starts++
    const twin = line.find((one) => one.id === id)
    if (twin?.state === 'loading') return Promise.reject(new Refused(strings.running({ instance: twin.name })))
    if (twin) {
      return twin.answered.then(() => {
        stayStopped(id)
        throw new Refused('', true)
      })
    }
    const start = open(id)
    line.push(start)
    return line.length > 1 || start.own || switched() || isBeingChanged() ? wait(start) : Promise.resolve(send(start))
  }

  const isRunning = async (id: string) => (await api.appCommand<Array<{ instance_id: string }>>(PROCESSES, {})).some((process) => process.instance_id === id)
  const comeBack = async () => {
    const free = await holdAccount()
    try {
      const isReload = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload'
      for (let before = switched(); isReload && before && Date.now() - before.at < LOADS_MS && !(await isRunning(before.instance)); before = switched()) await new Promise((resolve) => setTimeout(resolve, LOOK_MS))
      if (!switched()) return
      await putBack()
    } finally {
      free()
    }
    await showCard()
  }

  watchAccount(api, forget)
  for (const command of STARTS) api.gateCommand(command, gate)
  const stopProcess = events.on('process', ({ instance_id: id, event }) => {
    if (event === 'finished') hasLoaded(id)
  })
  if (switched()) comeBack().catch((e: unknown) => api.report(`usual account not looked at (${codeOf(e)})`))

  api.onDispose(() => {
    isOff = true
    stopProcess()
    for (const start of line.splice(0)) {
      if (start.state === 'waiting' && start.own) start.stop(new Refused(strings.switchedOff({ instance: start.name })))
      hide(start)
      start.end()
    }
    stopLog?.()
  })
}
