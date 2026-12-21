import type { Anchor, LoaderStats, ModuleEntry } from './api.ts'
import { createReadyApi, createStartApi, dispose, globalProperties, localeMessages, translate, type Owner, type Services } from './api-impl.ts'
import { checkAnchor, describeAnchor, fetchBundleText, isCachedKind, type AnchorEnv, type AnchorOutcome, type BundleText } from './anchors.ts'
import { compareVersions, isAppDocument, readFacts } from './facts.ts'
import { installFetchFilter } from './fetch-filter.ts'
import { installWarnWatch } from './ipc-health.ts'
import { installMediaShim } from './media.ts'
import { modules } from './modules.ts'
import { createNotice, type NoticeContent } from './notice.ts'
import { installObserver } from './observer.ts'
import { KEY, openStore, readSettings, type AnchorCache, type Store } from './settings.ts'
import { cacheResults, decide, evaluateStrategies, registrationPlan, skipLine, type StrategyCheck } from './strategies.ts'
import { installStyles } from './styles.ts'
import { installVueCapture } from './vue-capture.ts'

const BUNDLE_VERSION = MODRANTH_BUNDLE_VERSION
const IPC_WAIT_MS = 2000

interface ModuleState {
  entry: ModuleEntry
  enabled: boolean
  registered: string[]
  broken: Map<string, string>
  owners: Map<string, Owner>
  checks: StrategyCheck[] | null
  active: string | null
  off: string | null
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function info(win: Window, summary: unknown): void {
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

export function start(rawFacts: unknown): void {
  const win = window
  if (!isAppDocument(win)) return
  try {
    run(win, rawFacts)
  } catch (e) {
    info(win, { bundle: BUNDLE_VERSION, stopped: 'loader error: ' + message(e) })
  }
}

function run(win: Window, rawFacts: unknown): void {
  const now = () => win.performance.now()
  const startedAt = now()
  const facts = readFacts(rawFacts, win)
  const store: Store = openStore(win)
  const settings = readSettings(store, modules.map((m) => m.manifest))
  const stats: LoaderStats = {
    strategy: '',
    steps: {},
    ipcSeen: 0,
    ipcAnswered: {},
    ipcPassedThrough: {},
    fallbackWarningSeen: false,
    mediaQueries: {},
    mountedAt: null,
    mountedVia: null,
    errors: [],
  }
  const step = (name: string, done: boolean, reason?: string) => {
    stats.steps[name] = { done, at: now(), reason: reason ?? null }
  }
  const reportLines: string[] = []
  const report = (line: string) => {
    reportLines.push(line)
  }
  const notice = createNotice(win)
  let noticeShown: NoticeContent = { lines: [] }
  const showNotice = (content: NoticeContent) => {
    noticeShown = content
    notice.show(content)
  }
  const life = {
    stopped: null as string | null,
    firstCheck: false,
    versionChanged: false,
    readyAt: null as number | null,
    reloading: false,
    ipcInactive: false,
  }
  const states: ModuleState[] = modules.map((entry) => ({
    entry,
    enabled: settings.modules[entry.manifest.id] ?? false,
    registered: [],
    broken: new Map(),
    owners: new Map(),
    checks: null,
    active: null,
    off: null,
  }))
  let services: Services | null = null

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
      readyAt: life.readyAt,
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
      notice: noticeShown.lines,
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
          const owner: Owner = { module: state.entry.manifest.id, strategy: 'snapshot', disposers: [] }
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

  const stop = (reason: string, content: NoticeContent) => {
    life.stopped = reason
    step('stopped', true, reason)
    showNotice(content)
    info(win, summary())
  }

  if (settings.runStockOnce) {
    store.remove(KEY.runStockOnce)
    stop('run stock once', { lines: ['Running stock for this start.'] })
    return
  }

  if (settings.safeMode || settings.pendingStarts >= 2) {
    store.set(KEY.safeMode, '1')
    stop('crash-loop guard', {
      lines: ['Patches turned off after two starts that did not finish.'],
      action: {
        label: 'Turn patches on again',
        run() {
          store.remove(KEY.safeMode)
          store.set(KEY.pendingStarts, '0')
          win.location.reload()
        },
      },
    })
    return
  }
  store.set(KEY.pendingStarts, String(settings.pendingStarts + 1))

  const approved = settings.approvedAppVersion
  if (approved === null) {
    store.set(KEY.approvedAppVersion, facts.appVersion)
  } else if (approved !== facts.appVersion) {
    if (settings.mode === 'ask') {
      const watch = installObserver(win, stats.errors)
      let cleared = false
      const clear = () => {
        if (cleared) return
        const app = win.document.querySelector('#app') as (Element & { __vue_app__?: unknown }) | null
        if (!app || !app.__vue_app__) return
        cleared = true
        store.set(KEY.pendingStarts, '0')
      }
      watch.onChange(clear)
      stop('ask mode', { lines: ['Update prompt comes in a later version; set mode to auto.'] })
      return
    }
    store.set(KEY.approvedAppVersion, facts.appVersion)
    life.versionChanged = true
  }

  const filter = installFetchFilter(win, stats, report)
  step('fetchFilter', !!filter, filter ? undefined : 'window.fetch missing')
  const health = installWarnWatch(stats)
  step('warnWatch', !!health, health ? undefined : 'console.warn missing')
  const media = installMediaShim(win, stats)
  step('mediaShim', !!media, media ? undefined : 'window.matchMedia missing')
  const watch = installObserver(win, stats.errors)
  const vue = installVueCapture(win, watch, step, stats.errors, stats)
  const styles = installStyles(win, watch)
  const svc: Services = { win, facts, options: settings.options, filter, media, watch, styles, vue, steps: stats.steps, errors: stats.errors, report }
  services = svc

  const cache: AnchorCache | null = settings.anchors && settings.anchors.appVersion === facts.appVersion && settings.anchors.bundleVersion === BUNDLE_VERSION ? settings.anchors : null
  life.firstCheck = cache === null

  for (const state of states) {
    if (!state.enabled) continue
    const manifest = state.entry.manifest
    for (const id of registrationPlan(manifest, cache?.modules[manifest.id])) {
      const strategy = manifest.strategies.find((s) => s.id === id)
      const hooks = state.entry.code[id]
      if (!strategy || !hooks) {
        state.broken.set(id, 'strategy code missing')
        continue
      }
      const owner: Owner = { module: manifest.id, strategy: id, disposers: [] }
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
  step('documentStart', true, life.firstCheck ? 'first check' : 'cached')

  const ipcHealthy = () => !!filter && stats.ipcSeen > 0 && !stats.fallbackWarningSeen

  const turnOff = (state: ModuleState, why: string) => {
    for (const owner of state.owners.values()) dispose(owner)
    state.owners.clear()
    state.active = null
    state.off = why
  }

  const noticeLines = (): string[] => {
    const lines: string[] = []
    if (life.ipcInactive) lines.push('IPC filter inactive.')
    for (const state of states) {
      if (!state.enabled || state.active) continue
      const manifest = state.entry.manifest
      lines.push(life.versionChanged ? `${manifest.title} is off: app version ${facts.appVersion} changed it.` : `${manifest.title} is off.`)
      for (const c of state.checks ?? []) if (!c.pass) lines.push(skipLine(manifest.id, c))
      if (!state.checks && state.off) lines.push(`${manifest.id}: ${state.off}`)
    }
    lines.push(...reportLines)
    const verified = modules.flatMap((m) => m.manifest.verifiedOn)
    if (verified.length > 0 && facts.appVersion !== 'unknown') {
      const newest = verified.reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b))
      if (compareVersions(facts.appVersion, newest) > 0) lines.push(`This patch bundle was checked up to version ${newest}; run the installer again to get newer modules.`)
    }
    return lines
  }

  if (health) {
    health.onFallback(() => {
      life.ipcInactive = true
      if (life.readyAt === null) return
      for (const state of states) {
        const strategy = state.active ? state.entry.manifest.strategies.find((s) => s.id === state.active) : undefined
        if (strategy && strategy.usesIpc) turnOff(state, 'IPC filter inactive')
      }
      showNotice({ lines: noticeLines() })
    })
  }

  const checkAll = async () => {
    await delay(win, 0)
    if (!ipcHealthy()) await waitUntil(win, () => stats.ipcSeen > 0 || stats.fallbackWarningSeen, IPC_WAIT_MS)
    const healthy = ipcHealthy()
    if (!healthy) life.ipcInactive = true
    const text: Record<string, boolean> = { ...(cache?.text ?? {}) }
    const live = states.filter((s) => s.enabled)
    const needBundle = live.some((s) => s.entry.manifest.strategies.some((strategy) =>
      cache?.modules[s.entry.manifest.id]?.[strategy.id]?.pass !== false
      && strategy.anchors.some((a) => isCachedKind(a) && !(describeAnchor(a) in text))))
    let bundle: BundleText | null = null
    if (needBundle && filter) {
      bundle = await fetchBundleText(win.document, win.location.origin, filter.realFetch, win)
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
      if (bundle) text[key] = outcome.pass
      return outcome
    }

    let reload = false
    const cachedModules: AnchorCache['modules'] = { ...(cache?.modules ?? {}) }
    for (const state of live) {
      const id = state.entry.manifest.id
      const checks = evaluateStrategies(state.entry.manifest, cache?.modules[id], check, healthy, state.broken)
      state.checks = checks
      const decision = decide(checks, new Set(state.registered))
      for (const [sid, owner] of state.owners) {
        if (sid === decision.active) continue
        dispose(owner)
        state.owners.delete(sid)
      }
      state.active = decision.active
      if (!decision.active) state.off = checks.some((c) => c.pass) ? 'passing strategy was not registered at document start' : 'no strategy passed'
      cachedModules[id] = { ...(cachedModules[id] ?? {}), ...cacheResults(checks) }
      if (decision.reload || (!decision.active && checks.some((c) => c.pass))) reload = true
    }
    step('anchorCheck', true)

    const reloads = cache ? cache.reloads : 0
    const next: AnchorCache = { appVersion: facts.appVersion, bundleVersion: BUNDLE_VERSION, reloads, text, modules: cachedModules }
    if (reload && reloads < 1) {
      next.reloads = reloads + 1
      store.set(KEY.anchors, JSON.stringify(next))
      store.set(KEY.pendingStarts, '0')
      life.reloading = true
      step('reload', true, 'provisional registrations without a passing strategy')
      info(win, { ...summary(), reload: true })
      win.location.reload()
      return
    }
    if (reload) report('reload skipped: this bundle already reloaded once for this app version')
    store.set(KEY.anchors, JSON.stringify(next))

    for (const state of live) {
      if (!state.active) continue
      const hooks = state.entry.code[state.active]
      const owner = state.owners.get(state.active)
      if (!hooks || !owner || !hooks.ready) continue
      try {
        hooks.ready(createReadyApi(svc, owner))
      } catch (e) {
        report(`${state.entry.manifest.id}: ready failed (${message(e)})`)
        turnOff(state, 'ready failed: ' + message(e))
      }
    }

    store.set(KEY.pendingStarts, '0')
    life.readyAt = now()
    step('ready', true)
    showNotice({ lines: noticeLines() })
    info(win, summary())
  }

  vue.onMounted(() => {
    checkAll().catch((e) => {
      stats.errors.push('anchorCheck: ' + message(e))
    })
  })
}
