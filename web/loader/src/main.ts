import { aiManifest, needsAi, startAi } from '../../ai/index.ts'
import type { Anchor, LoaderStats, ModuleEntry, Os } from './api.ts'
import { defineTexts, ENGLISH, setLanguage } from './texts.ts'
import { createReadyApi, createStartApi, dispose, globalProperties, invokeOf, localeMessages, readPath, readUser, OPTION_EVENT, translate, type Owner, type Services } from './api-impl.ts'
import { checkAnchor, describeAnchor, fetchBundleText, isCachedKind, type AnchorEnv, type AnchorOutcome, type BundleText } from './anchors.ts'
import { compareVersions, isAppDocument, readFacts } from './facts.ts'
import { openJobs, tellHook } from './job.ts'
import { installFetchFilter } from './fetch-filter.ts'
import { installWarnWatch } from './ipc-health.ts'
import { installMediaShim } from './media.ts'
import { message } from './message.ts'
import { autoUpdate, versionBefore } from './auto-update.ts'
import { features, groups, modules, pictures } from './modules.ts'
import { createNotice, type NoticeContent } from './notice.ts'
import { installObserver } from './observer.ts'
import { isOpenedWithSomething, watchOpening } from './opening.ts'
import { createPublicApi, createRateLimit } from './public-api.ts'
import { isReloaded, keepLeftOut, readLeftOut, type LeftOut } from './left-out.ts'
import { KEY, moduleKey, openStore, optionKey, optionText, readSettings, startsOn, type AnchorCache, type Store } from './settings.ts'
import { createShortcuts } from './shortcuts.ts'
import { hasProblem, statusLine, systems, type OffReason, type RunState, type StopReason } from './status.ts'
import { cacheResults, decide, evaluateStrategies, needsAppBeforeMount, registrationPlan, skipLine, withChosenStrategies, type StrategyCheck } from './strategies.ts'
import { installStyles } from './styles.ts'
import { coverCards, redrawCards } from './ui/card.ts'
import { installNavEntry, type NavEntry } from './ui/nav.ts'
import { watchPageLoad } from './page-load.ts'
import { createPage, type Page } from './ui/page.ts'
import type { PanelActions } from './ui/panel.ts'
import { createPlace, PAGE_PATH, type AppRouter, type Place } from './ui/place.ts'
import type { Updates } from './ui/overview.ts'
import { createUpdateUi } from './ui/update.ts'
import { readUpdate, showUpdatePrompt } from './update.ts'
import { createUpdater } from './updater.ts'
import { installVueCapture } from './vue-capture.ts'

const BUNDLE_VERSION = MODRANTH_BUNDLE_VERSION
const IPC_WAIT_MS = 2000
const PAINT_WAIT_MS = 1000
const IDLE_WAIT_MS = 1000
const LANGUAGE_AFTER_MS = 3000
const LATE_NOTICE_MS = 500
const LAYOUT_WAIT_MS = 15000
const MOUNT_WAIT_MS = 20000
const OPENING_WAIT_MS = 10000
const EXPERIMENT_WATCH_MS = 15000
const STILL_LOADING_MS = 1000
const UPDATE_LOOK_AFTER_MS = 4000
const BEFORE_RESTART_MS = 300
const START_WAIT_MS = 15000
const STARTS = ['plugin:instance|instance_run', 'plugin:worlds|start_join_singleplayer_world', 'plugin:worlds|start_join_server']
const HARMLESS = 'plugin:app|version'

const strings = defineTexts('app', {
  testedUpTo: 'This version of Modranth was tested with the Modrinth App up to {tested}. You have {current}.',
  turnOnAgain: 'Turn features on again',
  reload: 'Reload to apply',
  withoutModranth: 'Running without Modranth for this start.',
  didNotStart: 'All features are off because the app did not finish starting twice.',
  turnedOff: 'The app did not start properly last time, so Modranth turned off: {features}.',
  turnedOffOnAgain: 'Turn on again',
  leaveOff: 'Leave off',
  requestsNotFiltered: 'Requests of the app cannot be filtered right now.',
  featureOff: '{feature} is off for this app version.',
  featureProblem: '{feature} reported a problem.',
  appIsNewer: 'The Modrinth App is newer than this Modranth version. Run “modranth update” or download the newest version.',
})

interface ModuleState {
  entry: ModuleEntry
  enabled: boolean
  registered: string[]
  broken: Map<string, string>
  owners: Map<string, Owner>
  checks: StrategyCheck[] | null
  active: string | null
  unavailable: string | null
  isNeeded: boolean
  off: string | null
  offReason: OffReason
}

function freshState(entry: ModuleEntry, enabled: boolean): ModuleState {
  return { entry, enabled, registered: [], broken: new Map(), owners: new Map(), checks: null, active: null, unavailable: null, isNeeded: true, off: null, offReason: 'app changed' }
}

function info(summary: unknown): void {
  try {
    console.info('[modranth]', JSON.stringify(summary))
  } catch {
    return
  }
}

function delay(win: Window, ms: number): Promise<void> {
  return new Promise((resolve) => win.setTimeout(resolve, ms))
}

async function waitUntil(win: Window, test: () => boolean, ms: number): Promise<void> {
  const until = win.performance.now() + ms
  while (!test() && win.performance.now() < until) await delay(win, 50)
}

function newerThanChecked(appVersion: string, checked: string[]): string | null {
  if (checked.length === 0 || appVersion === 'unknown') return null
  const newest = checked.reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b))
  return compareVersions(appVersion, newest) > 0 ? newest : null
}

function firstPaintAt(win: Window): number | null {
  return win.performance.getEntriesByName?.('first-contentful-paint')[0]?.startTime ?? null
}

async function afterFirstPaint(win: Window): Promise<void> {
  await waitUntil(win, () => firstPaintAt(win) !== null, PAINT_WAIT_MS)
  if (typeof win.requestIdleCallback !== 'function') return
  await new Promise<void>((resolve) => win.requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS }))
}

export function start(rawFacts: unknown): void {
  const win = window
  if (!isAppDocument(win)) return
  try {
    run(win, rawFacts)
  } catch (e) {
    info({ bundle: BUNDLE_VERSION, stopped: 'loader error: ' + message(e) })
  }
}

function run(win: Window, rawFacts: unknown): void {
  const now = () => win.performance.now()
  const startedAt = now()
  const facts = readFacts(rawFacts, win)
  const isDrawn = () => !!win.document.querySelector('#app')?.hasChildNodes()
  const sayLoading = () => tellHook(win, ['modranth:new-page'])
  const beat = () => {
    if (now() - startedAt < MOUNT_WAIT_MS) sayLoading()
    else if (isDrawn()) return started()
    nextBeat = win.setTimeout(beat, STILL_LOADING_MS)
  }
  sayLoading()
  let nextBeat = win.setTimeout(beat)
  const store: Store = openStore(win)
  setLanguage(store.get(KEY.language) ?? ENGLISH)
  const settings = readSettings(store, modules.map((m) => m.manifest), facts.preset)
  const onlyOn = (id: string): Os[] | null => {
    const os = modules.find((m) => m.manifest.id === id)?.manifest.os
    return os && !os.includes(facts.os) ? os : null
  }
  for (const id of Object.keys(settings.modules)) if (onlyOn(id)) settings.modules[id] = false
  const kept = readLeftOut(win)
  const badStarts = kept || isReloaded(win) ? 0 : facts.badStarts
  const keepTurnedOff = (ids: string[]) => {
    settings.turnedOff = ids
    store.set(KEY.turnedOff, ids.join(' '))
  }
  for (const { manifest: { id, experimental } } of badStarts > 0 ? modules : []) {
    if (!experimental || !settings.modules[id]) continue
    settings.modules[id] = false
    store.set(moduleKey(id), 'off')
    keepTurnedOff([...settings.turnedOff, id])
  }
  const wanted = { mode: settings.mode, modules: { ...settings.modules }, options: { ...settings.options } }
  const update = readUpdate(settings, facts.appVersion)
  const stats: LoaderStats = {
    strategy: '',
    steps: {},
    ipcSeen: 0,
    ipcAnswered: {},
    ipcPassedThrough: {},
    httpAnswered: {},
    fallbackWarningSeen: false,
    mediaQueries: {},
    mountedAt: null,
    mountedVia: null,
    errors: [],
  }
  const step = (name: string, done: boolean, reason?: string) => {
    stats.steps[name] = { done, at: now(), reason: reason ?? null }
  }
  const life = {
    stopped: null as StopReason | null,
    firstCheck: false,
    readyAt: null as number | null,
    ipcInactive: false,
  }
  const reportLines: string[] = []
  let lateNotice = 0
  const report = (line: string) => {
    if (reportLines.includes(line)) return
    reportLines.push(line)
    if (life.readyAt === null) return
    refreshUi()
    if (!lateNotice) lateNotice = win.setTimeout(() => {
      lateNotice = 0
      showNotice(noticeContent)
    }, LATE_NOTICE_MS)
  }
  const states = modules.map((entry) => freshState({ ...entry, manifest: withChosenStrategies(entry.manifest, settings.options) }, settings.modules[entry.manifest.id] ?? false))
  let services: Services | null = null
  let nav: NavEntry | null = null
  let signedOut = false
  let switchLive = () => {}
  const opening = watchOpening(win, stats, report)

  const beforeReload = () => {
    opening.beforeReload()
    keepLeftOut(win, {})
  }
  const reload = () => {
    beforeReload()
    win.location.reload()
  }

  let watched = 0
  const started = () => {
    win.clearTimeout(nextBeat)
    win.clearTimeout(watched)
    const isGood = () => tellHook(win, ['modranth:good-start'])
    if (life.stopped || !states.some((s) => s.enabled && !s.off && s.entry.manifest.experimental)) return isGood()
    tellHook(win, ['modranth:ready'])
    watched = win.setTimeout(isGood, EXPERIMENT_WATCH_MS)
  }

  const leaveOff = (ids: string[]) => {
    keepTurnedOff(settings.turnedOff.filter((id) => !ids.includes(id)))
    if (life.readyAt !== null) showNotice(noticeContent)
  }
  const turnOnAgain = () => {
    for (const id of settings.turnedOff) actions.setModule(id, true)
    if (dirty()) reload()
    else refreshUi()
  }

  const runModulesAgain = () => {
    store.remove(KEY.safeMode)
    store.remove(KEY.noticeDismissed)
    if (life.stopped === 'ask mode') store.set(KEY.approvedAppVersion, facts.appVersion)
    reload()
  }

  const ownReports = (id: string) => reportLines.filter((line) => line.startsWith(`${id}:`) || line.startsWith(`${id}/`))

  const runState = (state: ModuleState): RunState => {
    const only = onlyOn(state.entry.manifest.id)
    if (only) return { kind: 'needless', reason: null, only }
    if (!state.enabled) return { kind: 'off' }
    if (life.stopped) return { kind: 'stopped', reason: life.stopped }
    const id = state.entry.manifest.id
    if (state.active) {
      const reports = ownReports(id)
      if (state.unavailable !== null && reports.length === 0) return state.isNeeded ? { kind: 'unavailable', reason: state.unavailable } : { kind: 'needless', reason: state.unavailable, only: null }
      if (reports.length === 0 && signedOut && features[id]?.about.login) return { kind: 'signedOut' }
      return { kind: 'active', details: reports }
    }
    if (!state.off) return { kind: 'checking' }
    const failed = (state.checks ?? []).filter((c) => !c.pass).map((c) => skipLine(id, c))
    const details = [...(failed.length > 0 ? failed : [`${id}: ${state.off}`]), ...ownReports(id)]
    return { kind: 'skipped', why: state.offReason, details }
  }

  const titleOf = (id: string) => features[id]?.about.title ?? id

  const olderCheck = newerThanChecked(facts.appVersion, modules.flatMap((m) => m.manifest.verifiedOn))

  const checkedLine = (): string | null => {
    if (olderCheck === null) return null
    return strings.testedUpTo({ tested: olderCheck, current: facts.appVersion })
  }

  const dirty = () => states.some((s) => {
    const id = s.entry.manifest.id
    if (wanted.modules[id] !== s.enabled) return true
    return s.enabled && (s.entry.manifest.options ?? []).some((o) => wanted.options[`${id}:${o.id}`] !== settings.options[`${id}:${o.id}`])
  })

  const primaryLabel = (): string | null => {
    if (life.stopped) return strings.turnOnAgain
    return dirty() ? strings.reload : null
  }

  let before: string | null = null
  let seen: Updates | null = null
  let page: Page | null = null
  let place: Place | null = null
  const updates = autoUpdate(win, rawFacts)
  const actions: PanelActions = {
    model: () => ({
      versions: { own: BUNDLE_VERSION, loader: facts.hookVersion === BUNDLE_VERSION ? null : facts.hookVersion, app: facts.appVersion },
      status: statusLine(life.stopped, states.map(runState)),
      checked: checkedLine(),
      readable: store.readable,
      modules: states.map((s) => {
        const { id, options } = s.entry.manifest
        return {
          id,
          title: titleOf(id),
          on: wanted.modules[id] ?? false,
          experimental: s.entry.manifest.experimental === true,
          run: life.stopped && wanted.modules[id] ? { kind: 'stopped', reason: life.stopped } : runState(s),
          options: (options ?? []).map((spec) => ({ spec, value: wanted.options[`${id}:${spec.id}`] ?? spec.default })),
          view: s.entry.optionsView ?? null,
        }
      }),
      mode: wanted.mode,
      primary: primaryLabel(),
      canRunStock: life.stopped !== 'crash-loop guard' && life.stopped !== 'run stock once',
    }),
    setModule(id, on) {
      if (onlyOn(id)) return
      wanted.modules[id] = on
      store.set(moduleKey(id), on ? 'on' : 'off')
      if (settings.turnedOff.includes(id)) leaveOff([id])
      switchLive()
    },
    setOption(module, option, value) {
      const key = `${module}:${option}`
      wanted.options[key] = value
      store.set(optionKey(module, option), optionText(value))
      const spec = modules.find((m) => m.manifest.id === module)?.manifest.options?.find((o) => o.id === option)
      if (spec?.live) settings.options[key] = value
      win.dispatchEvent(new CustomEvent(OPTION_EVENT, { detail: { module, option } }))
    },
    setMode(mode) {
      wanted.mode = mode
      store.set(KEY.mode, mode)
    },
    runStockOnce() {
      store.set(KEY.runStockOnce, '1')
      beforeReload()
      win.location.assign('/')
    },
    async reset() {
      if (updates?.on) await updates.set(false).catch(() => {})
      if (ai?.helper.on || ai?.helper.problem) await ai.helper.turn(false).catch(() => {})
      store.clearForReload()
      reload()
    },
    primary() {
      if (life.stopped) runModulesAgain()
      else reload()
    },
    opened() {
      followLanguage(true)
      keepLanguage()
      coverCards(true)
      nav?.setActive(true)
    },
    closed() {
      coverCards(false)
      nav?.setActive(false)
      keepLanguage()
    },
  }
  const aiOwner: Owner = { module: aiManifest.id, manifest: aiManifest, strategy: 'helper', disposers: [] }
  const makeAi = () => startAi({
    win,
    facts: rawFacts,
    versions: { modranth: BUNDLE_VERSION, app: facts.appVersion, os: facts.os },
    store,
    api: () => services && createReadyApi(services, aiOwner),
    features: {
      list: () => actions.model().modules.map(({ id, title, on, run, options }) => ({
        id,
        name: title,
        on,
        working: run.kind === 'active',
        ...(run.kind === 'needless' && run.only && { only: systems(run.only) }),
        options: options.map(({ spec, value }) => ({ id: spec.id, name: spec.title, value: String(value), first: String(spec.default), ...(spec.kind !== 'colour' && { choices: spec.kind === 'choice' ? spec.choices.map((choice) => choice.value) : ['true', 'false'] }) })),
      })),
      set(id, on) {
        actions.setModule(id, on)
        refreshUi()
        return { reload: states.some((s) => s.entry.manifest.id === id && s.enabled !== on) }
      },
      setOption(id, option, value) {
        const found = states.find((s) => s.entry.manifest.id === id)
        const spec = found?.entry.manifest.options?.find((o) => o.id === option)
        if (!found || !spec) return { reload: false }
        actions.setOption(id, option, spec.kind === 'choice' || spec.kind === 'colour' ? value : value === 'true')
        refreshUi()
        return { reload: found.enabled && !spec.live }
      },
    },
  })
  let ai = needsAi(win, rawFacts, store) ? makeAi() : null
  const openLink = (url: string): boolean => {
    const context = vue.rootProvide<{ openExternalUrl?: (url: string) => void }>('modrinth:pageContext')
    if (typeof context?.openExternalUrl !== 'function') return false
    context.openExternalUrl(url)
    return true
  }
  const getPage = () => page ??= createPage(win, {
    actions,
    features,
    groups,
    pictures,
    startsOn: (preset, id) => modules.some((m) => m.manifest.id === id && startsOn(preset, m.manifest)),
    autoUpdate: updates,
    updates: seen,
    ai: (ai ??= makeAi())?.helper ?? null,
    updatedTo: before === null ? null : BUNDLE_VERSION,
    openLink,
    os: facts.os,
    leave() {
      place?.leave()
      nav?.focus()
    },
  })
  const getPlace = () => place ??= createPlace(win, watch, globalProperties(vue).$router as Partial<AppRouter> | undefined, stats.errors, {
    element: () => getPage().element,
    shown(as) {
      if (as === 'route') vue.rootProvide<{ reset?: (entry: object) => void }>('modrinth:breadcrumbManager')?.reset?.({ slot: 'modranth', id: 'modranth', label: 'Modranth', to: PAGE_PATH })
      getPage().shown(as)
    },
    hidden: () => getPage().hidden(),
  })
  const openPage = (feature?: string) => {
    if (feature) getPage().show(feature)
    getPlace().open().catch((e: unknown) => stats.errors.push('page: ' + message(e)))
  }
  const openTroubled = () => {
    const troubled = states.filter((s) => s.enabled && (!s.active || ownReports(s.entry.manifest.id).length > 0))
    openPage(!life.stopped && troubled.length === 1 ? troubled[0]?.entry.manifest.id : undefined)
  }
  const notice = createNotice(win, store, facts.appVersion, BUNDLE_VERSION, openTroubled)

  const refreshUi = () => {
    const found = seen?.updater.state().kind
    nav?.setNews(found === 'found' || found === 'ready')
    nav?.setAttention(life.ipcInactive || states.map(runState).some((r) => r.kind === 'skipped' || hasProblem(r)))
    page?.refresh()
  }

  const summary = () => ({
    bundle: BUNDLE_VERSION,
    app: facts.appVersion,
    stopped: life.stopped,
    modules: Object.fromEntries(states.map((s) => [s.entry.manifest.id, s.enabled ? s.active ?? 'off' : 'disabled'])),
  })

  const snapshot = () => {
    const out: Record<string, unknown> = {
      bundleVersion: BUNDLE_VERSION,
      facts,
      stopped: life.stopped,
      firstCheck: life.firstCheck,
      startedAt,
      mountedAt: stats.mountedAt,
      mountedVia: stats.mountedVia,
      firstPaintAt: firstPaintAt(win),
      readyAt: life.readyAt,
      preMountSetterArmed: stats.steps.i18nSetter?.done ?? false,
      settings: { mode: settings.mode, approvedAppVersion: settings.approvedAppVersion, readable: store.readable, modules: settings.modules, options: settings.options },
      update,
      ui: {
        navEntry: nav?.present() ?? false,
        attention: nav?.attention() ?? false,
        panelOpen: place?.isOpen() ?? false,
        notice: notice.shown(),
        noticeDismissed: notice.dismissed(),
        promptShown: update.promptShown,
      },
      modules: Object.fromEntries(states.map((s) => [s.entry.manifest.id, {
        enabled: s.enabled,
        active: s.active,
        off: s.off,
        registered: s.registered,
        strategies: s.checks ? Object.fromEntries(s.checks.map((c) => [c.id, c.pass ? { pass: true } : { pass: false, failed: c.failed ?? null }])) : null,
      }])),
      ipc: {
        seen: stats.ipcSeen,
        answered: stats.ipcAnswered,
        passedThrough: stats.ipcPassedThrough,
        fallbackWarningSeen: stats.fallbackWarningSeen,
        inactive: life.ipcInactive,
      },
      httpAnswered: stats.httpAnswered,
      notice: notice.shown(),
      report: reportLines,
      steps: stats.steps,
      errors: stats.errors,
    }
    if (services) {
      for (const state of states) {
        const code = state.entry.code
        const hooks = (state.active ? code[state.active] : undefined) ?? Object.values(code).find((h) => typeof h.snapshot === 'function')
        if (!hooks || typeof hooks.snapshot !== 'function') continue
        try {
          const owner: Owner = { module: state.entry.manifest.id, manifest: state.entry.manifest, strategy: 'snapshot', disposers: [] }
          out[state.entry.manifest.id] = hooks.snapshot(createReadyApi(services, owner), { ...stats, strategy: state.enabled ? state.active ?? 'off' : 'disabled' })
        } catch (e) {
          out[state.entry.manifest.id] = { error: message(e), clean: false }
        }
      }
    }
    return out
  }

  try {
    Object.defineProperty(win, '__modranth', { value: { version: BUNDLE_VERSION, snapshot }, configurable: true })
  } catch {
    stats.errors.push('report object not defined')
  }

  const watch = installObserver(win, stats.errors, () => readPath(vue))
  let toldLanguage = false
  const followLanguage = (waited = false) => {
    const wanted = globalProperties(vue).$i18n?.locale
    if (typeof wanted !== 'string') return
    if (wanted === ENGLISH && !toldLanguage && !waited && (stats.mountedAt === null || now() - stats.mountedAt < LANGUAGE_AFTER_MS)) return
    toldLanguage = true
    if (!setLanguage(wanted)) return
    store.set(KEY.language, wanted)
    page?.languageChanged()
    redrawCards()
    refreshUi()
    watch.changed()
  }
  let unwrap: (() => void) | null = null
  let stopLanguage: (() => void) | null = watch.onAppChange(() => followLanguage())
  const keepLanguage = () => {
    if (unwrap || place?.isOpen()) stopLanguage ??= watch.onAppChange(() => followLanguage())
    else {
      stopLanguage?.()
      stopLanguage = null
    }
  }
  const settleLanguage = () => win.setTimeout(() => {
    followLanguage(true)
    keepLanguage()
  }, LANGUAGE_AFTER_MS)

  const whenLayoutReady = (fn: () => void) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      stop()
      win.clearTimeout(timer)
      try {
        fn()
      } catch (e) {
        stats.errors.push('ui: ' + message(e))
      }
    }
    const look = () => {
      if (win.document.querySelector('.app-title-bar')) finish()
    }
    const stop = watch.onChange(look)
    const timer = win.setTimeout(finish, LAYOUT_WAIT_MS)
    look()
  }
  const showNotice = (content: () => NoticeContent) => whenLayoutReady(() => notice.show(content))

  const stopReason = (): StopReason | null => {
    if (settings.runStockOnce) return 'run stock once'
    if (settings.safeMode || badStarts >= 2) return 'crash-loop guard'
    return update.kind === 'changed, asking' ? 'ask mode' : null
  }

  life.stopped = stopReason()

  const lookForUpdates = () => {
    const jobs = openJobs(win, rawFacts)
    if (!jobs || !updates) return
    const updater = createUpdater({
      win,
      store,
      own: BUNDLE_VERSION,
      before,
      api: {
        jobs,
        onDispose: (fn) => fn,
        after(ms, fn) {
          const timer = win.setTimeout(fn, ms)
          return () => win.clearTimeout(timer)
        },
      },
      isAutomatic: () => updates.on && !life.stopped,
      isAiWorking: () => ai?.isWorking() ?? false,
      isOpenedWithSomething: () => isOpenedWithSomething(win),
      invoke: async (command, args) => {
        const invoke = invokeOf<unknown>(win)
        if (!invoke) throw new Error('the app cannot be reached')
        return invoke(command, args)
      },
      async beforeRestart() {
        tellHook(win, ['modranth:good-start'])
        tellHook(win, ['modranth:before-restart'])
        await delay(win, BEFORE_RESTART_MS)
      },
      changed() {
        seen?.ui.refresh()
        refreshUi()
      },
    })
    seen = { updater, ui: createUpdateUi(win, updater, openLink, () => vue.rootProvide<{ onShow?(): void; onHide?(): void }>('modrinth:modalBehavior')) }
    if (life.stopped !== 'run stock once' && life.stopped !== 'ask mode') win.setTimeout(() => void updater.start(), UPDATE_LOOK_AFTER_MS)
  }

  const startUi = () => {
    try {
      nav = installNavEntry(win, watch, () => translate(vue, 'label.settings'), () => openPage())
      if (store.readable) before = versionBefore(store, BUNDLE_VERSION)
      lookForUpdates()
      getPlace()
      step('navEntry', nav.present())
      refreshUi()
    } catch (e) {
      stats.errors.push('ui: ' + message(e))
    }
  }

  const stopRun = (show: () => void) => {
    step('stopped', true, life.stopped ?? '')
    vue = installVueCapture(win, watch, step, stats.errors, stats, false)
    vue.onMounted(() => {
      settleLanguage()
      startUi()
      ai?.open()
      started()
    })
    show()
    info(summary())
  }

  let vue: ReturnType<typeof installVueCapture>
  const live = states.filter((s) => s.enabled)
  if (life.stopped) opening.answerAlone()

  if (life.stopped === 'run stock once') {
    store.remove(KEY.runStockOnce)
    stopRun(() => showNotice(() => ({ lines: [strings.withoutModranth], alwaysShow: true })))
    return
  }

  if (life.stopped === 'crash-loop guard') {
    store.set(KEY.safeMode, '1')
    stopRun(() => showNotice(() => ({
      lines: [strings.didNotStart],
      actions: [{ label: strings.turnOnAgain, style: 'normal', run: runModulesAgain }],
      alwaysShow: true,
    })))
    return
  }

  if (life.stopped === 'ask mode') {
    stopRun(() => whenLayoutReady(() => showUpdatePrompt(win, update, live.length, runModulesAgain)))
    return
  }
  if (settings.approvedAppVersion !== facts.appVersion) store.set(KEY.approvedAppVersion, facts.appVersion)

  let cache: AnchorCache | null = settings.anchors && settings.anchors.appVersion === facts.appVersion && settings.anchors.bundleVersion === BUNDLE_VERSION ? settings.anchors : null
  const leftOut: LeftOut = kept ?? {}
  const isMarkLost = !kept && isReloaded(win)
  if (!kept && live.length) keepLeftOut(win, leftOut)
  const plans = new Map<ModuleState, string[]>()
  for (const state of live) {
    const { manifest } = state.entry
    const plan = registrationPlan(manifest, cache?.modules[manifest.id])
    const reason = leftOut[manifest.id]
    if (plan.length && reason && reason !== 'tried again') {
      state.off = 'left out of this start, its check failed on the one before'
      state.offReason = reason
    } else plans.set(state, plan)
  }
  const captureBeforeMount = [...plans].some(([s, plan]) => needsAppBeforeMount(s.entry.manifest, plan))

  vue = installVueCapture(win, watch, step, stats.errors, stats, captureBeforeMount)
  const styles = installStyles(win, watch)
  const unavailable = (module: string, reason: string | null, isNeeded = true) => {
    for (const state of states) if (state.entry.manifest.id === module) Object.assign(state, { unavailable: reason, isNeeded })
    if (life.readyAt !== null) refreshUi()
  }
  const rateLimit = createRateLimit()
  const svc: Services = { win, facts, options: settings.options, shortcuts: createShortcuts(win, facts.os), publicApi: createPublicApi(rateLimit), rateLimit, store, filter: null, media: null, watch, pageLoad: watchPageLoad(win.document, () => readPath(vue)), styles, vue, steps: stats.steps, errors: stats.errors, jobs: openJobs(win, rawFacts), report, unavailable }
  services = svc
  life.firstCheck = cache === null

  const register = (state: ModuleState, plan: string[]) => {
    const manifest = state.entry.manifest
    for (const id of plan) {
      const strategy = manifest.strategies.find((s) => s.id === id)
      const hooks = state.entry.code[id]
      if (!strategy || !hooks) {
        state.broken.set(id, 'strategy code missing')
        continue
      }
      const owner: Owner = { module: manifest.id, manifest, strategy: id, disposers: [] }
      try {
        if (strategy.stylesheet) {
          const css = state.entry.stylesheets[strategy.stylesheet]
          if (css === undefined) throw new Error(`stylesheet ${strategy.stylesheet} missing`)
          owner.disposers.push(styles.add(css))
        }
        if (hooks.documentStart) hooks.documentStart(createStartApi(svc, owner))
        state.owners.set(id, owner)
        state.registered.push(id)
      } catch (e) {
        dispose(owner)
        state.broken.set(id, 'documentStart failed: ' + message(e))
        report(`${manifest.id}: strategy ${id} documentStart failed (${message(e)})`)
      }
    }
  }

  const usesIpc = (state: ModuleState) => state.registered.length > 0 && state.entry.manifest.strategies.some((s) => s.usesIpc)
  const ranEarly = (state: ModuleState) => state.registered.some((id) => state.entry.code[id]?.documentStart)
  const ipcHealthy = () => !!svc.filter && stats.ipcSeen > 0 && !stats.fallbackWarningSeen

  const turnOff = (state: ModuleState, why: string, reason: OffReason) => {
    for (const owner of state.owners.values()) dispose(owner)
    state.owners.clear()
    state.active = null
    state.off = why
    state.offReason = reason
  }

  const noticeContent = (): NoticeContent => {
    const lines: string[] = []
    const { turnedOff } = settings
    if (turnedOff.length > 0) lines.push(strings.turnedOff({ features: turnedOff.map(titleOf).join(', ') }))
    if (life.ipcInactive) lines.push(strings.requestsNotFiltered)
    for (const state of states) {
      const { id } = state.entry.manifest
      if (state.enabled && !state.active) lines.push(strings.featureOff({ feature: titleOf(id) }))
      else if (state.active && ownReports(id).length > 0) lines.push(strings.featureProblem({ feature: titleOf(id) }))
    }
    const actions: NoticeContent['actions'] = [{ label: strings.turnedOffOnAgain, style: 'normal', run: turnOnAgain }, { label: strings.leaveOff, style: 'quiet', run: () => leaveOff(turnedOff) }]
    return { lines, ...(olderCheck !== null ? { hint: strings.appIsNewer } : {}), ...(turnedOff.length > 0 ? { actions, alwaysShow: true, closed: () => keepTurnedOff([]) } : {}) }
  }

  const lookAtUser = () => {
    const now = readUser(vue) === null
    if (now === signedOut) return
    signedOut = now
    refreshUi()
  }

  const startWithout = (modules: LeftOut): boolean => {
    if (isMarkLost || !keepLeftOut(win, Object.assign(leftOut, modules))) return false
    win.location.reload()
    return true
  }

  const wrap = () => {
    if (unwrap) return
    opening.stopAnswering()
    const filter = installFetchFilter(win, stats, report)
    step('fetchFilter', !!filter, filter ? undefined : 'window.fetch missing')
    const health = installWarnWatch(stats)
    step('warnWatch', !!health, health ? undefined : 'console.warn missing')
    const media = installMediaShim(win, stats)
    step('mediaShim', !!media, media ? undefined : 'window.matchMedia missing')
    if (filter) {
      opening.follow(filter)
      if (facts.os === 'linux') filter.holdIpc('restart_app', () => {
        tellHook(win, ['modranth:before-restart'])
        return delay(win, BEFORE_RESTART_MS)
      }, 'loader')
      for (const command of STARTS) filter.gateIpc(command, () => (life.readyAt === null ? waitUntil(win, () => life.readyAt !== null || !unwrap, START_WAIT_MS) : null), 'loader')
    }
    health?.onFallback(() => {
      if (life.readyAt === null) {
        const without = Object.fromEntries(live.filter((s) => usesIpc(s) && ranEarly(s)).map((s) => [s.entry.manifest.id, 'requests' as const]))
        if (Object.keys(without).length && opening.isUntouched()) startWithout(without)
        return
      }
      if (!states.some((s) => s.enabled && usesIpc(s))) return
      life.ipcInactive = true
      for (const state of states) {
        const strategy = state.active ? state.entry.manifest.strategies.find((s) => s.id === state.active) : undefined
        if (strategy && strategy.usesIpc) turnOff(state, 'IPC filter inactive', 'requests')
      }
      showNotice(noticeContent)
      refreshUi()
    })
    Object.assign(svc, { filter, media })
    const stops = [watch.onAppChange(lookAtUser), svc.pageLoad.listen(filter)]
    const undo = unwrap = () => {
      unwrap = null
      for (const stop of stops) stop()
      for (const one of [filter, health, media]) one?.uninstall()
      Object.assign(svc, { filter: null, media: null })
      keepLanguage()
    }
    vue.onMounted(() => {
      if (unwrap === undo) stops.push(globalProperties(vue).$router?.afterEach?.(() => svc.pageLoad.routeChanged()) ?? (() => {}))
    })
    keepLanguage()
  }
  const isIdle = ({ unavailable, owners }: ModuleState) => unavailable !== null && ![...owners.values()].some(({ disposers }) => disposers.length)
  const isUsed = () => states.some((s) => s.owners.size && !isIdle(s))
  const unwrapIfUnused = () => {
    if (!isUsed()) opening.onceAsked(() => {
      if (!isUsed()) unwrap?.()
    })
    if (life.readyAt !== null && !states.some((s) => s.enabled && usesIpc(s))) life.ipcInactive = false
  }

  if ([...plans.values()].some((plan) => plan.length)) wrap()
  else opening.answerAlone()
  for (const [state, plan] of plans) register(state, plan)
  step('documentStart', true, life.firstCheck ? 'first check' : 'cached')

  const checkAnchors = async (asked: ModuleState[]): Promise<LeftOut> => {
    const text: Record<string, boolean> = { ...(cache?.text ?? {}) }
    const unread = asked.flatMap((s) => s.entry.manifest.strategies.flatMap((strategy) =>
      cache?.modules[s.entry.manifest.id]?.[strategy.id]?.pass === false
        ? []
        : strategy.anchors.filter((a) => (!a.os || a.os === facts.os) && isCachedKind(a) && !(describeAnchor(a) in text))))
    const needBundle = unread.length > 0
    const chunks = [...new Set(unread.flatMap((a) => a.chunk ?? []))]
    if (needBundle) await afterFirstPaint(win)
    if (asked.some(usesIpc) && !ipcHealthy()) {
      invokeOf(win)?.(HARMLESS, {}).catch(() => {})
      await waitUntil(win, () => stats.ipcSeen > 0 || stats.fallbackWarningSeen, IPC_WAIT_MS)
    }
    let bundle: BundleText | null = null
    if (needBundle) {
      step('bundleTextStart', true)
      bundle = await fetchBundleText(win.document, win.location.origin, svc.filter?.realFetch ?? win.fetch, win, chunks)
      step('bundleText', !!bundle, bundle ? `${bundle.js.length} js chars, ${bundle.css.length} css chars` : 'not readable')
    }
    const live = asked.filter((state) => states.includes(state))
    const healthy = !live.some(usesIpc) || ipcHealthy()
    if (!healthy) life.ipcInactive = true
    const env: AnchorEnv = {
      bundle,
      querySelector(css) {
        try {
          return !!win.document.querySelector(css)
        } catch {
          return false
        }
      },
      i18n: {
        messages: () => localeMessages(vue, 'en-US'),
        t: (id) => translate(vue, id),
      },
      routes() {
        const router = globalProperties(vue).$router
        return router && typeof router.getRoutes === 'function' ? router.getRoutes() : null
      },
      provided: (key) => vue.provided(key),
      mediaSeen: (query) => !!svc.media?.seen(query),
    }
    const check = (anchor: Anchor): AnchorOutcome => {
      if (!isCachedKind(anchor)) return checkAnchor(anchor, env)
      const key = describeAnchor(anchor)
      if (key in text) return text[key] ? { pass: true } : { pass: false, reason: 'not found' }
      const outcome = checkAnchor(anchor, env)
      if (outcome.pass || outcome.reason === 'not found') text[key] = outcome.pass
      return outcome
    }

    const without: LeftOut = {}
    const cachedModules: AnchorCache['modules'] = { ...(cache?.modules ?? {}) }
    for (const state of live) {
      const id = state.entry.manifest.id
      const checks = evaluateStrategies(state.entry.manifest, cache?.modules[id], check, healthy, state.broken, facts.os)
      state.checks = checks
      const decision = decide(checks, new Set(state.registered), ranEarly(state))
      for (const [sid, owner] of state.owners) {
        if (sid === decision.active) continue
        dispose(owner)
        state.owners.delete(sid)
      }
      state.active = decision.active
      const hasOther = !decision.active && checks.some((c) => c.pass)
      if (!decision.active) {
        state.off = hasOther ? 'passing strategy was not registered at document start' : 'no strategy passed'
        state.offReason = !healthy && usesIpc(state) ? 'requests' : state.broken.size > 0 ? 'error' : 'app changed'
      }
      cachedModules[id] = { ...(cachedModules[id] ?? {}), ...cacheResults(checks) }
      if (hasOther && !decision.isTransient) without[id] = 'tried again'
      else if (decision.reload) without[id] = state.offReason
    }
    step('anchorCheck', true)
    cache = { appVersion: facts.appVersion, bundleVersion: BUNDLE_VERSION, text, modules: cachedModules }
    if (isDrawn()) store.set(KEY.anchors, JSON.stringify(cache))
    return without
  }

  const makeReady = (live: ModuleState[]) => {
    for (const state of live) {
      if (!state.active) continue
      const hooks = state.entry.code[state.active]
      const owner = state.owners.get(state.active)
      if (!hooks || !owner || !hooks.ready) continue
      try {
        hooks.ready(createReadyApi(svc, owner))
      } catch (e) {
        report(`${state.entry.manifest.id}: ready failed (${message(e)})`)
        turnOff(state, 'ready failed: ' + message(e), 'error')
      }
    }
  }

  const checkAll = async () => {
    await delay(win, 0)
    lookAtUser()
    const without = await checkAnchors([...plans.keys()])
    const ids = Object.keys(without)
    if (ids.some((id) => !(id in leftOut))) {
      await waitUntil(win, () => !ipcHealthy() || opening.given() !== 'unknown', OPENING_WAIT_MS)
      const isSafe = ipcHealthy() && opening.given() === 'nothing'
      step('reload', isSafe, `registrations without a passing strategy: ${ids.join(', ')}`)
      if (isSafe && startWithout(without)) return
    } else for (const id of ids) report(`${id}: reload skipped, already reloaded once`)

    makeReady([...plans.keys()])
    unwrapIfUnused()

    life.readyAt = now()
    step('ready', true)
    showNotice(noticeContent)
    refreshUi()
    info(summary())
    const startLive = (state: ModuleState) => {
      state.enabled = true
      started()
      wrap()
      register(state, registrationPlan(state.entry.manifest, cache?.modules[state.entry.manifest.id]))
      checkAnchors([state])
        .then(() => makeReady([state]))
        .catch((e) => turnOff(state, 'live start failed: ' + message(e), 'error'))
        .finally(() => {
          unwrapIfUnused()
          refreshUi()
        })
    }
    switchLive = () => {
      for (const [at, state] of states.entries()) {
        const { id, startsLive } = state.entry.manifest
        if (!startsLive || wanted.modules[id] === state.enabled) continue
        if (state.enabled) {
          states[at] = freshState(state.entry, false)
          for (const owner of state.owners.values()) dispose(owner)
          state.owners.clear()
          for (const line of ownReports(id)) reportLines.splice(reportLines.indexOf(line), 1)
          unwrapIfUnused()
          refreshUi()
        } else startLive(state)
      }
    }
    switchLive()
    ai?.open()
  }

  const takeBack = (why: string) => {
    for (const state of live) if (!state.off) turnOff(state, why, 'app changed')
    unwrapIfUnused()
    showNotice(noticeContent)
    refreshUi()
  }
  const giveUpOnceDrawn = () => {
    if (!isDrawn()) {
      tooLate = win.setTimeout(giveUpOnceDrawn, STILL_LOADING_MS)
      return
    }
    vue.letGo()
    takeBack('the page of the app appeared, but its start was not seen')
  }
  let tooLate = win.setTimeout(giveUpOnceDrawn, MOUNT_WAIT_MS)
  vue.onMounted(() => {
    win.clearTimeout(tooLate)
    settleLanguage()
    win.setTimeout(startUi, 0)
    checkAll().catch((e) => {
      stats.errors.push('anchorCheck: ' + message(e))
      if (life.readyAt === null) takeBack('its check failed: ' + message(e))
    }).finally(started)
  })
}
