import { askProgram, follow, newToken, type JobsApi, type Told } from '../../modules/shared/jobs.ts'
import { compareVersions } from './facts.ts'
import { message } from './message.ts'
import { isRecord, type Store } from './settings.ts'

const COUNTDOWN_S = 10
const PROGRESS_MS = 250
const PROGRESS_LOOKS = 120
const RESTART_LIMIT_MS = 8000
const LATER_KEY = 'modranth:updateLater'
const RESTARTED_KEY = 'modranth:updateRestarted'
const GAMES = 'plugin:process|process_get_all'
const INSTALLS = 'plugin:install|install_job_list'
const RESTART = 'restart_app'

export interface News {
  version: string
  text: string
}

type Waits = 'game' | 'install' | 'ai' | 'opened' | 'hand'

export type UpdateState =
  | { kind: 'unknown' | 'looking' }
  | { kind: 'newest'; at: Date }
  | { kind: 'found'; version: string }
  | { kind: 'loading'; version: string; megabytes: number }
  | { kind: 'ready'; version: string; seconds: number | null; waits: Waits | null; restarting: boolean }
  | { kind: 'failed'; version: string | null; about: string; isAdministrator: boolean }

export interface Updater {
  own: string
  state(): UpdateState
  news(kind: 'next' | 'own'): News[]
  asks(): 'next' | 'own' | null
  start(): Promise<void>
  look(): Promise<void>
  install(): Promise<void>
  restart(): Promise<void>
  later(): void
  answered(): void
}

interface Spec {
  win: Window
  api: JobsApi
  store: Store
  own: string
  before: string | null
  isAutomatic(): boolean
  isAiWorking(): boolean
  isOpenedWithSomething(): boolean
  invoke(command: string, args: object): Promise<unknown>
  beforeRestart(): Promise<void>
  changed(): void
}

const isNewer = (version: unknown, than: string): version is string => typeof version === 'string' && compareVersions(version, than) > 0

const readNews = (told: unknown): News[] => (Array.isArray(told) ? told.filter((n): n is News => isRecord(n) && typeof n.version === 'string' && typeof n.text === 'string') : [])

export function createUpdater({ win, api, store, own, before, isAutomatic, isAiWorking, isOpenedWithSomething, invoke, beforeRestart, changed }: Spec): Updater {
  let state: UpdateState = { kind: 'unknown' }
  let all: News[] = []
  let asked: 'next' | 'own' | null = null
  let timer = 0

  const set = (next: UpdateState) => {
    state = next
    changed()
  }
  const ask = (next: typeof asked) => {
    asked = next
    changed()
  }
  const stopCounting = () => {
    win.clearInterval(timer)
    timer = 0
  }
  const ready = (version: string, more: Partial<Extract<UpdateState, { kind: 'ready' }>> = {}) => set({ kind: 'ready', version, seconds: null, waits: null, restarting: false, ...more })
  const failed = (version: string | null, told: Told | null, error?: unknown) =>
    set({ kind: 'failed', version, about: typeof told?.failed === 'string' ? told.failed : error === undefined ? '' : message(error), isAdministrator: told?.isAdministrator === true })

  const isWorking = () => state.kind === 'looking' || state.kind === 'loading' || (state.kind === 'ready' && state.restarting)
  const isFresh = () => state.kind === 'unknown'
  const today = () => new Date().toDateString()
  const isPutOff = (version: string) => store.get(LATER_KEY) === `${version} ${today()}`

  const look = async () => {
    if (isWorking() || state.kind === 'ready') return
    set({ kind: 'looking' })
    let told: Told
    try {
      told = await askProgram<Told>(api, 'update-look', '', { since: before ?? own })
    } catch (error) {
      return failed(null, null, error)
    }
    const { installed, newest } = told
    const news = readNews(told.news)
    if (news.length > 0) all = news
    if (isNewer(newest, own) && !(typeof installed === 'string' && compareVersions(newest, installed) <= 0)) set({ kind: 'found', version: newest })
    else if (isNewer(installed, own)) ready(installed)
    else if (typeof newest === 'string') set({ kind: 'newest', at: new Date() })
    else failed(null, told)
  }

  const install = async () => {
    const version = state.kind === 'found' || state.kind === 'failed' ? state.version : null
    if (version === null || !api.jobs) return
    set({ kind: 'loading', version, megabytes: 0 })
    const token = newToken()
    api.jobs.start(token, { do: 'update-install', instance: '' })
    const told = await follow<Told>(api, token, PROGRESS_MS, PROGRESS_LOOKS, ({ done }) => {
      const megabytes = Math.floor(Number(done ?? 0) / 1e6)
      if (state.kind === 'loading' && state.megabytes !== megabytes) set({ kind: 'loading', version, megabytes })
    })
    if (isNewer(told?.installed, own)) {
      asked = 'next'
      return ready(told.installed)
    }
    if (!told) api.jobs.end(token)
    failed(version, told)
  }

  const busy = async (): Promise<Exclude<Waits, 'hand'> | 'unknown' | null> => {
    if (isOpenedWithSomething()) return 'opened'
    if (isAiWorking()) return 'ai'
    try {
      const [games, installs] = await Promise.all([invoke(GAMES, {}), invoke(INSTALLS, { includeFinished: false })])
      if (!Array.isArray(games) || !Array.isArray(installs)) return 'unknown'
      return games.length > 0 ? 'game' : installs.length > 0 ? 'install' : null
    } catch {
      return 'unknown'
    }
  }

  const restart = async () => {
    if (state.kind !== 'ready' || state.restarting) return
    const { version } = state
    stopCounting()
    ready(version, { restarting: true })
    const why = await busy()
    if (why !== null && why !== 'unknown') return ready(version, { waits: why })
    store.set(RESTARTED_KEY, version)
    await beforeRestart()
    const byHand = () => {
      win.clearTimeout(limit)
      ready(version, { waits: 'hand' })
    }
    const limit = win.setTimeout(byHand, RESTART_LIMIT_MS)
    await invoke(RESTART, {}).catch(byHand)
  }

  const countDown = async (version: string) => {
    if ((await busy()) !== null) return
    let seconds = COUNTDOWN_S
    ready(version, { seconds })
    timer = win.setInterval(() => {
      seconds--
      if (seconds > 0) ready(version, { seconds })
      else void restart()
    }, 1000)
  }

  return {
    own,
    state: () => state,
    news: (kind) => all.filter((n) => isNewer(n.version, own) === (kind === 'next')),
    asks: () => asked,
    look,
    install,
    restart,
    async start() {
      if (!isFresh()) return
      await look()
      const goesAlone = (version: string) => isAutomatic() && store.get(RESTARTED_KEY) !== version
      if (state.kind === 'found' && goesAlone(state.version) && !isPutOff(state.version)) await install()
      if ((state.kind === 'found' || state.kind === 'ready') && !isPutOff(state.version)) {
        if (state.kind === 'ready' && goesAlone(state.version)) await countDown(state.version)
        ask('next')
      } else if (before !== null) ask('own')
    },
    later() {
      stopCounting()
      if (state.kind === 'ready') ready(state.version)
      if (state.kind === 'found' || state.kind === 'ready') store.set(LATER_KEY, `${state.version} ${today()}`)
      ask(null)
    },
    answered() {
      stopCounting()
      if (state.kind === 'ready' && state.seconds !== null) ready(state.version)
      ask(null)
    },
  }
}
