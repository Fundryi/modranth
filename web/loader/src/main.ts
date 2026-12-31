import { aiManifest, needsAi, startAi } from '../../ai/index.ts'
import type { Anchor, LoaderStats, ModuleEntry } from './api.ts'
import { defineTexts, ENGLISH, setLanguage } from './texts.ts'
import { createReadyApi, createStartApi, dispose, globalProperties, localeMessages, readRoute, readUser, OPTION_EVENT, translate, type Owner, type Services } from './api-impl.ts'
import { checkAnchor, describeAnchor, fetchBundleText, isCachedKind, type AnchorEnv, type AnchorOutcome, type BundleText } from './anchors.ts'
import { compareVersions, isAppDocument, readFacts } from './facts.ts'
import { jobStarter } from './job.ts'
import { installFetchFilter } from './fetch-filter.ts'
import { installWarnWatch } from './ipc-health.ts'
import { installMediaShim } from './media.ts'
import { message } from './message.ts'
import { autoUpdate, updatedTo } from './auto-update.ts'
import { features, groups, modules, pictures } from './modules.ts'
import { createNotice, type NoticeContent } from './notice.ts'
import { installObserver } from './observer.ts'
import { createPublicApi, createRateLimit } from './public-api.ts'
import { KEY, moduleKey, openStore, optionKey, optionText, readSettings, startsOn, type AnchorCache, type Store } from './settings.ts'
import { createShortcuts } from './shortcuts.ts'
import { hasProblem, statusLine, type OffReason, type RunState, type StopReason } from './status.ts'
import { cacheResults, decide, evaluateStrategies, needsAppBeforeMount, registrationPlan, skipLine, withChosenStrategies, type StrategyCheck } from './strategies.ts'
import { installStyles } from './styles.ts'
import { coverCards, redrawCards } from './ui/card.ts'
import { installNavEntry, type NavEntry } from './ui/nav.ts'
import { watchPageLoad } from './page-load.ts'
import { createPage, type Page } from './ui/page.ts'
import type { PanelActions } from './ui/panel.ts'
import { createPlace, PAGE_PATH, type AppRouter, type Place } from './ui/place.ts'
import { readUpdate, showUpdatePrompt } from './update.ts'
import { installVueCapture } from './vue-capture.ts'

const BUNDLE_VERSION = MODRANTH_BUNDLE_VERSION
const IPC_WAIT_MS = 2000
const PAINT_WAIT_MS = 1000
const IDLE_WAIT_MS = 1000
const LANGUAGE_AFTER_MS = 3000
const LATE_NOTICE_MS = 500
const LAYOUT_WAIT_MS = 15000

const strings = defineTexts('app', {
  testedUpTo: 'This version of Modranth was tested with the Modrinth App up to {tested}. You have {current}.',
  turnOnAgain: 'Turn features on again',
  reload: 'Reload to apply',
  withoutModranth: 'Running without Modranth for this start.',
  didNotStart: 'All features are off because the app did not finish starting twice.',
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
  off: string | null
  offReason: OffReason
}

function freshState(entry: ModuleEntry, enabled: boolean): ModuleState {
  return { entry, enabled, registered: [], broken: new Map(), owners: new Map(), checks: null, active: null, unavailable: null, off: null, offReason: 'app changed' }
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
  const store: Store = openStore(win)
  setLanguage(store.get(KEY.language) ?? ENGLISH)
  const settings = readSettings(store, modules.map((m) => m.manifest), facts.preset)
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

  const reload = () => win.location.reload()

  const runModulesAgain = () => {
    store.remove(KEY.safeMode)
    store.set(KEY.pendingStarts, '0')
    store.remove(KEY.noticeDismissed)
    if (life.stopped === 'ask mode') store.set(KEY.approvedAppVersion, facts.appVersion)
    reload()
  }

  const ownReports = (id: string) => reportLines.filter((line) => line.startsWith(`${id}:`) || line.startsWith(`${id}/`))

  const runState = (state: ModuleState): RunState => {
    if (!state.enabled) return { kind: 'off' }
    if (life.stopped) return { kind: 'stopped', reason: life.stopped }
    const id = state.entry.manifest.id
    if (state.active) {
      const reports = ownReports(id)
      if (state.unavailable !== null && reports.length === 0) return { kind: 'unavailable', reason: state.unavailable }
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

  let updated: string | null = null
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
      wanted.modules[id] = on
      store.set(moduleKey(id), on ? 'on' : 'off')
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
      win.location.assign('/')
    },
    async reset() {
      if (updates && !updates.on) await updates.set(true).catch(() => {})
      if (ai?.helper.on || ai?.helper.problem) await ai.helper.turn(false).catch(() => {})
      store.clearForReload()
      reload()
    },
    primary() {
      if (life.stopped) runModulesAgain()
      else reload()
    },
    opened() {
      coverCards(true)
      nav?.setActive(true)
    },
    closed() {
      coverCards(false)
      nav?.setActive(false)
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
    ai: (ai ??= makeAi())?.helper ?? null,
    updatedTo: updated,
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

  const watch = installObserver(win, stats.errors)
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
  watch.onChange(() => followLanguage())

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
    if (settings.safeMode || settings.pendingStarts >= 2) return 'crash-loop guard'
    return update.kind === 'changed, asking' ? 'ask mode' : null
  }

  life.stopped = stopReason()

  const startUi = () => {
    try {
      nav = installNavEntry(win, watch, () => translate(vue, 'label.settings'), () => openPage())
      if (store.readable) updated = updatedTo(store, BUNDLE_VERSION)
      getPlace()
      step('navEntry', nav.present())
      refreshUi()
    } catch (e) {
      stats.errors.push('ui: ' + message(e))
    }
  }

  const stopRun = (content: (() => NoticeContent) | null, afterMount?: () => void) => {
    step('stopped', true, life.stopped ?? '')
    vue = installVueCapture(win, watch, step, stats.errors, stats, false)
    vue.onMounted(() => {
      startUi()
      ai?.open()
      if (content) showNotice(content)
      if (afterMount) afterMount()
    })
    info(summary())
  }

  let vue: ReturnType<typeof installVueCapture>

  if (life.stopped === 'run stock once') {
    store.remove(KEY.runStockOnce)
    stopRun(() => ({ lines: [strings.withoutModranth], alwaysShow: true }))
    return
  }

  if (life.stopped === 'crash-loop guard') {
    store.set(KEY.safeMode, '1')
    stopRun(() => ({
      lines: [strings.didNotStart],
      action: { label: strings.turnOnAgain, run: runModulesAgain },
    }))
    return
  }
  store.set(KEY.pendingStarts, String(settings.pendingStarts + 1))

  if (life.stopped === 'ask mode') {
    stopRun(null, () => {
      store.set(KEY.pendingStarts, '0')
      whenLayoutReady(() => showUpdatePrompt(win, update, states.filter((s) => s.enabled).length, runModulesAgain))
    })
    return
  }
  if (settings.approvedAppVersion !== facts.appVersion) store.set(KEY.approvedAppVersion, facts.appVersion)

  let cache: AnchorCache | null = settings.anchors && settings.anchors.appVersion === facts.appVersion && settings.anchors.bundleVersion === BUNDLE_VERSION ? settings.anchors : null
  const plans = new Map(states.filter((s) => s.enabled).map((s) => [s, registrationPlan(s.entry.manifest, cache?.modules[s.entry.manifest.id])]))
  const captureBeforeMount = [...plans].some(([s, plan]) => needsAppBeforeMount(s.entry.manifest, plan))

  const filter = installFetchFilter(win, stats, report)
  step('fetchFilter', !!filter, filter ? undefined : 'window.fetch missing')
  const health = installWarnWatch(stats)
  step('warnWatch', !!health, health ? undefined : 'console.warn missing')
  const media = installMediaShim(win, stats)
  step('mediaShim', !!media, media ? undefined : 'window.matchMedia missing')
  vue = installVueCapture(win, watch, step, stats.errors, stats, captureBeforeMount)
  const styles = installStyles(win, watch)
  const unavailable = (module: string, reason: string) => {
    for (const state of states) if (state.entry.manifest.id === module) state.unavailable = reason
    if (life.readyAt !== null) refreshUi()
  }
  const rateLimit = createRateLimit()
  const svc: Services = { win, facts, options: settings.options, shortcuts: createShortcuts(win, facts.os), publicApi: createPublicApi(rateLimit), rateLimit, store, filter, media, watch, pageLoad: watchPageLoad(win.document, filter, () => readRoute(vue).path), styles, vue, steps: stats.steps, errors: stats.errors, startJob: jobStarter(win, rawFacts), report, unavailable }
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
  for (const [state, plan] of plans) register(state, plan)
  step('documentStart', true, life.firstCheck ? 'first check' : 'cached')

  const ipcHealthy = () => !!filter && stats.ipcSeen > 0 && !stats.fallbackWarningSeen

  const turnOff = (state: ModuleState, why: string, reason: OffReason) => {
    for (const owner of state.owners.values()) dispose(owner)
    state.owners.clear()
    state.active = null
    state.off = why
    state.offReason = reason
  }

  const noticeContent = (): NoticeContent => {
    const lines: string[] = []
    if (life.ipcInactive) lines.push(strings.requestsNotFiltered)
    for (const state of states) {
      const { id } = state.entry.manifest
      if (state.enabled && !state.active) lines.push(strings.featureOff({ feature: titleOf(id) }))
      else if (state.active && ownReports(id).length > 0) lines.push(strings.featureProblem({ feature: titleOf(id) }))
    }
    return { lines, ...(olderCheck !== null ? { hint: strings.appIsNewer } : {}) }
  }

  if (health) {
    health.onFallback(() => {
      life.ipcInactive = true
      if (life.readyAt === null) return
      for (const state of states) {
        const strategy = state.active ? state.entry.manifest.strategies.find((s) => s.id === state.active) : undefined
        if (strategy && strategy.usesIpc) turnOff(state, 'IPC filter inactive', 'requests')
      }
      showNotice(noticeContent)
      refreshUi()
    })
  }

  const followUser = () => {
    const look = () => {
      const now = readUser(vue) === null
      if (now === signedOut) return
      signedOut = now
      refreshUi()
    }
    watch.onChange(look)
    look()
  }

  const followRoutes = () => globalProperties(vue).$router?.afterEach?.(() => svc.pageLoad.routeChanged())

  const checkAnchors = async (live: ModuleState[]): Promise<string[]> => {
    const text: Record<string, boolean> = { ...(cache?.text ?? {}) }
    const unread = live.flatMap((s) => s.entry.manifest.strategies.flatMap((strategy) =>
      cache?.modules[s.entry.manifest.id]?.[strategy.id]?.pass === false
        ? []
        : strategy.anchors.filter((a) => (!a.os || a.os === facts.os) && isCachedKind(a) && !(describeAnchor(a) in text))))
    const needBundle = unread.length > 0
    const chunks = [...new Set(unread.flatMap((a) => a.chunk ?? []))]
    if (needBundle) await afterFirstPaint(win)
    if (!ipcHealthy()) await waitUntil(win, () => stats.ipcSeen > 0 || stats.fallbackWarningSeen, IPC_WAIT_MS)
    const healthy = ipcHealthy()
    if (!healthy) life.ipcInactive = true
    let bundle: BundleText | null = null
    if (needBundle && filter) {
      step('bundleTextStart', true)
      bundle = await fetchBundleText(win.document, win.location.origin, filter.realFetch, win, chunks)
      step('bundleText', !!bundle, bundle ? `${bundle.js.length} js chars, ${bundle.css.length} css chars` : 'not readable')
    }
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
      mediaSeen: (query) => !!media && media.seen(query),
    }
    const check = (anchor: Anchor): AnchorOutcome => {
      if (!isCachedKind(anchor)) return checkAnchor(anchor, env)
      const key = describeAnchor(anchor)
      if (key in text) return text[key] ? { pass: true } : { pass: false, reason: 'not found' }
      const outcome = checkAnchor(anchor, env)
      if (outcome.pass || outcome.reason === 'not found') text[key] = outcome.pass
      return outcome
    }

    const wantReload: string[] = []
    const cachedModules: AnchorCache['modules'] = { ...(cache?.modules ?? {}) }
    for (const state of live) {
      const id = state.entry.manifest.id
      const checks = evaluateStrategies(state.entry.manifest, cache?.modules[id], check, healthy, state.broken, facts.os)
      state.checks = checks
      const decision = decide(checks, new Set(state.registered))
      for (const [sid, owner] of state.owners) {
        if (sid === decision.active) continue
        dispose(owner)
        state.owners.delete(sid)
      }
      state.active = decision.active
      if (!decision.active) {
        state.off = checks.some((c) => c.pass) ? 'passing strategy was not registered at document start' : 'no strategy passed'
        state.offReason = !healthy && state.entry.manifest.strategies.some((s) => s.usesIpc) ? 'requests' : state.broken.size > 0 ? 'error' : 'app changed'
      }
      cachedModules[id] = { ...(cachedModules[id] ?? {}), ...cacheResults(checks) }
      if (decision.reload || (!decision.active && checks.some((c) => c.pass))) wantReload.push(id)
    }
    step('anchorCheck', true)
    cache = { appVersion: facts.appVersion, bundleVersion: BUNDLE_VERSION, reloaded: [...new Set([...(cache?.reloaded ?? []), ...wantReload])], text, modules: cachedModules }
    store.set(KEY.anchors, JSON.stringify(cache))
    return wantReload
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
    followRoutes()
    followUser()
    const live = states.filter((s) => s.enabled)
    const reloaded = cache?.reloaded ?? []
    const wantReload = await checkAnchors(live)
    if (wantReload.some((id) => !reloaded.includes(id))) {
      store.set(KEY.pendingStarts, '0')
      step('reload', true, `registrations without a passing strategy: ${wantReload.join(', ')}`)
      info({ ...summary(), reload: true })
      reload()
      return
    }
    for (const id of wantReload) report(`${id}: reload skipped, already reloaded once for this app version`)

    makeReady(live)

    store.set(KEY.pendingStarts, '0')
    life.readyAt = now()
    step('ready', true)
    showNotice(noticeContent)
    refreshUi()
    info(summary())
    const startLive = (state: ModuleState) => {
      state.enabled = true
      register(state, registrationPlan(state.entry.manifest, cache?.modules[state.entry.manifest.id]))
      checkAnchors([state])
        .then(() => makeReady([state]))
        .catch((e) => turnOff(state, 'live start failed: ' + message(e), 'error'))
        .finally(refreshUi)
    }
    switchLive = () => {
      for (const [at, state] of states.entries()) {
        const { id, startsLive } = state.entry.manifest
        if (!startsLive || wanted.modules[id] === state.enabled) continue
        if (state.enabled) {
          states[at] = freshState(state.entry, false)
          for (const owner of state.owners.values()) dispose(owner)
          state.owners.clear()
          refreshUi()
        } else startLive(state)
      }
    }
    switchLive()
    ai?.open()
  }

  vue.onMounted(() => {
    win.setTimeout(() => followLanguage(true), LANGUAGE_AFTER_MS)
    win.setTimeout(startUi, 0)
    checkAll().catch((e) => {
      stats.errors.push('anchorCheck: ' + message(e))
    })
  })
}
