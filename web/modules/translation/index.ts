import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import { appLocale, featureApi } from './host.ts'
import { type Availability, baseLanguage, browserLanguages, createOptions, destroyOnAbort, detectLanguage, languageName } from './language.ts'
import { strings } from './strings.ts'
import { collectUnits, copyDescription, fillUnits, sampleText, unitTranslator } from './text.ts'

interface Action {
  label: string
  run(): void
}

interface Bar {
  state: string
  message: string
  progress?: string
  actions: Action[]
  copy?: HTMLElement
}

interface Page {
  path: string
  body: HTMLElement | null
  first: Node | null
  target: string
}

interface Drawn {
  slot: HTMLElement
  message: HTMLElement
  progress: HTMLElement
  actions: HTMLElement
}

const DESCRIPTION_TAB = /^\/project\/[^/]+\/?$/
const DESCRIPTION = '.router-view .card > .markdown-body'
const PAGE_LOADED = '.router-view h1'
const SKIP_DOWNLOAD = 'skipDetectorDownload'
const SAMPLE_LENGTH = 1000
const MIN_SAMPLE = 20
const MISSING_AFTER_MS = 3000
const MAX_CACHED = 10
const BUTTON = 'modranth-translation-button inline-flex shrink-0 items-center justify-center whitespace-nowrap h-8 gap-1.5 rounded-[10px] px-3 text-sm font-medium text-primary'
const LANGUAGES: Parameters<typeof icon>[2] = [['path', { d: 'm5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6' }]]

const report = {
  supported: false,
  detector: null as Availability | null,
  translator: null as Availability | null,
  pair: null as string | null,
  state: 'nothing',
  parts: null as number | null,
  lastError: null as string | null,
}

const failed = (step: string, e: unknown) => {
  report.lastError = `${step}: ${e instanceof Error || e instanceof DOMException ? e.name : 'unknown error'}`
}

const descriptionBar: StrategyHooks = {
  ready(api) {
    const app = featureApi(api)
    const browser = browserLanguages()
    if (!browser) {
      app.report(strings.unsupported)
      return
    }
    const cache = new Map<string, string[][]>()
    let page: Page = { path: '', body: null, first: null, target: '' }
    let job = new AbortController()
    let bar: Bar | null = null
    let drawn: Drawn | null = null
    let stopWaiting: (() => void) | null = null
    let missingReported = false

    const draw = () => {
      if (!drawn || !bar) return
      const { slot, message, progress, actions } = drawn
      const hadFocus = actions.contains(document.activeElement)
      message.textContent = bar.message
      progress.textContent = bar.progress ?? ''
      progress.hidden = !bar.progress
      actions.replaceChildren(
        ...bar.actions.map(({ label, run }) => {
          const button = el(document, 'button', { class: BUTTON, text: label, attrs: { type: 'button' } })
          button.addEventListener('click', (event) => {
            if (event.detail < 2) run()
          })
          return button
        }),
      )
      if (hadFocus) actions.querySelector('button')?.focus({ preventScroll: true })
      slot.querySelector(':scope > .markdown-body')?.remove()
      if (bar.copy) slot.append(bar.copy)
      slot.toggleAttribute('data-translated', !!bar.copy)
    }

    const island = app.island({
      id: 'translation',
      place: () => (bar && page.body?.isConnected && page.body.parentElement ? { parent: page.body.parentElement, before: page.body } : null),
      render(slot, onUnmount) {
        const message = el(document, 'p', { class: 'modranth-translation-message', attrs: { role: 'status' } })
        const progress = el(document, 'span', { class: 'modranth-translation-progress' })
        const actions = el(document, 'div', { class: 'modranth-translation-actions' })
        slot.className = 'modranth-translation-slot'
        slot.append(el(document, 'div', { class: 'modranth-translation-bar' }, [icon(document, 16, LANGUAGES), message, progress, actions]))
        drawn = { slot, message, progress, actions }
        onUnmount(() => {
          drawn = null
        })
        draw()
      },
    })

    const show = (next: Bar | null) => {
      bar = next
      report.state = next?.state ?? 'nothing'
      if (next && drawn) draw()
      else island.refresh()
    }
    const setProgress = (text: string) => {
      if (bar) bar.progress = text
      if (!drawn) return
      drawn.progress.textContent = text
      drawn.progress.hidden = !text
    }
    const showPercent = (percent: number) => setProgress(strings.percent(percent))
    const begin = () => {
      job.abort()
      job = new AbortController()
      return job
    }

    const offer = (source: string, pack: Availability, message = strings.written(languageName(source))) =>
      show({
        state: 'offer',
        message,
        actions: [{ label: pack === 'available' ? strings.translate(languageName(page.target)) : strings.downloadAndTranslate, run: () => void translate(source, pack) }],
      })

    const showTranslated = (source: string, copy: HTMLElement) => {
      for (const media of page.body?.querySelectorAll<HTMLMediaElement>('video,audio') ?? []) media.pause()
      show({ state: 'translated', message: strings.translated(languageName(source)), copy, actions: [{ label: strings.showOriginal, run: () => offer(source, 'available') }] })
    }

    const translate = async (source: string, pack: Availability) => {
      const { body, path, target } = page
      if (!body) return
      const mine = begin()
      const { signal } = mine
      const pair = { sourceLanguage: source, targetLanguage: target }
      const cancel = () => {
        mine.abort()
        offer(source, pack)
      }
      try {
        const copy = copyDescription(body)
        const units = collectUnits(copy)
        report.parts = units.length
        const key = `${path} ${source} ${target} ${copy.textContent}`
        const known = cache.get(key)
        if (known?.length === units.length) {
          fillUnits(units, known)
          showTranslated(source, copy)
          return
        }
        show({ state: 'preparing', message: pack === 'available' ? strings.preparing : strings.downloadingPack, actions: [{ label: strings.cancel, run: cancel }] })
        const translator = await browser.Translator.create({ ...pair, ...createOptions(signal, pack === 'available' ? () => {} : showPercent) })
        destroyOnAbort(signal, translator)
        if (signal.aborted) return
        pack = 'available'
        report.translator = pack
        show({ state: 'translating', message: strings.translating(languageName(source)), progress: strings.part(0, units.length), actions: [{ label: strings.cancel, run: cancel }] })
        const translateUnit = unitTranslator((text) => translator.translate(text, { signal }), source, target)
        const results: string[][] = []
        for (const unit of units) {
          results.push(await translateUnit(unit))
          if (signal.aborted) return
          setProgress(strings.part(results.length, units.length))
        }
        cache.set(key, results)
        const [oldest] = cache.keys()
        if (cache.size > MAX_CACHED && oldest !== undefined) cache.delete(oldest)
        fillUnits(units, results)
        showTranslated(source, copy)
      } catch (e) {
        if (signal.aborted) return
        failed('translate', e)
        offer(source, pack, strings.failed)
      } finally {
        mine.abort()
      }
    }

    const offerDetector = (sample: string, message = strings.detectorNeeded) =>
      show({
        state: 'detector-download',
        message,
        actions: [
          { label: strings.download, run: () => void detect(sample, true) },
          {
            label: strings.notNow,
            run: () => {
              app.store(SKIP_DOWNLOAD, true)
              show(null)
            },
          },
        ],
      })

    const detect = async (sample: string, clicked: boolean) => {
      const { target } = page
      const mine = begin()
      const { signal } = mine
      try {
        if (clicked) {
          const cancel = () => {
            mine.abort()
            offerDetector(sample)
          }
          show({ state: 'detector-downloading', message: strings.detectorDownloading, actions: [{ label: strings.cancel, run: cancel }] })
        } else {
          const state = await browser.LanguageDetector.availability()
          if (signal.aborted) return
          report.detector = state
          if (state === 'unavailable') return
          if (state !== 'available') {
            if (!app.stored<boolean>(SKIP_DOWNLOAD)) offerDetector(sample)
            return
          }
        }
        const source = await detectLanguage(browser, sample, createOptions(signal, showPercent))
        if (signal.aborted) return
        report.detector = 'available'
        if (!source || source === target) {
          show(null)
          return
        }
        const pack = await browser.Translator.availability({ sourceLanguage: source, targetLanguage: target })
        if (signal.aborted) return
        report.translator = pack
        report.pair = `${source} to ${target}`
        if (pack === 'unavailable') show(null)
        else offer(source, pack)
      } catch (e) {
        if (signal.aborted) return
        failed('detect', e)
        if (clicked) offerDetector(sample, strings.detectorFailed)
        else show(null)
      } finally {
        mine.abort()
      }
    }

    const watchMissing = () => {
      const missing = DESCRIPTION_TAB.test(page.path) && !page.body && !!document.querySelector(PAGE_LOADED)
      if (!missing) {
        stopWaiting?.()
        stopWaiting = null
      } else if (!stopWaiting && !missingReported) {
        stopWaiting = app.after(MISSING_AFTER_MS, () => {
          stopWaiting = null
          missingReported = true
          app.report(strings.missing)
        })
      }
    }
    const sync = () => {
      const { path } = app.route()
      const onTab = DESCRIPTION_TAB.test(path)
      const body = onTab ? document.querySelector<HTMLElement>(DESCRIPTION) : null
      const next: Page = { path, body, first: body?.firstChild ?? null, target: onTab ? baseLanguage(appLocale()) : '' }
      if (path !== page.path) {
        stopWaiting?.()
        stopWaiting = null
        missingReported = false
      }
      const changed = path !== page.path || body !== page.body || next.first !== page.first || next.target !== page.target
      if (changed) {
        job.abort()
        page = next
        if (bar) show(null)
        const sample = body ? sampleText(body, SAMPLE_LENGTH) : ''
        if ((sample.match(/\p{L}/gu)?.length ?? 0) >= MIN_SAMPLE) void detect(sample, false)
      }
      watchMissing()
    }

    const start = async () => {
      const target = baseLanguage(appLocale())
      const source = target === 'en' ? 'de' : 'en'
      try {
        report.detector = await browser.LanguageDetector.availability()
        report.translator = await browser.Translator.availability({ sourceLanguage: source, targetLanguage: target })
        report.pair = `${source} to ${target}`
      } catch (e) {
        failed('availability', e)
      }
      if (!report.detector || report.detector === 'unavailable') {
        app.report(strings.unsupported)
        return
      }
      report.supported = true
      app.onDispose(() => job.abort())
      app.onRoute(sync)
      app.onDomChange(sync)
      sync()
    }
    void start()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { 'description-bar': descriptionBar }

export default code
