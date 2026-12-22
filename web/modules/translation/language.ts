export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

interface CreateOptions {
  signal: AbortSignal
  monitor(target: EventTarget): void
}

export interface Pair {
  sourceLanguage: string
  targetLanguage: string
}

interface Detector {
  detect(text: string, options: { signal: AbortSignal }): Promise<Array<{ detectedLanguage: string; confidence: number }>>
  destroy(): void
}

interface TranslatorSession {
  translate(text: string, options: { signal: AbortSignal }): Promise<string>
  destroy(): void
}

export interface BrowserLanguages {
  LanguageDetector: { availability(): Promise<Availability>; create(options: CreateOptions): Promise<Detector> }
  Translator: { availability(pair: Pair): Promise<Availability>; create(options: Pair & CreateOptions): Promise<TranslatorSession> }
}

type VueRoot = Element & { __vue_app__?: { config?: { globalProperties?: { $i18n?: { locale?: unknown } } } } }

const MIN_CONFIDENCE = 0.6

export function browserLanguages(): BrowserLanguages | null {
  const { LanguageDetector, Translator } = globalThis as Partial<BrowserLanguages>
  return LanguageDetector && Translator ? { LanguageDetector, Translator } : null
}

export function appLocale(): string {
  const locale = document.querySelector<VueRoot>('#app')?.__vue_app__?.config?.globalProperties?.$i18n?.locale
  return typeof locale === 'string' && locale ? locale : navigator.language
}

export function baseLanguage(tag: string): string {
  const locale = new Intl.Locale(tag)
  if (locale.language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans'
  return locale.language === 'nb' || locale.language === 'nn' ? 'no' : locale.language
}

export const languageName = (tag: string): string => new Intl.DisplayNames('en', { type: 'language' }).of(tag) ?? tag

export function createOptions(signal: AbortSignal, onPercent: (percent: number) => void): CreateOptions {
  return {
    signal,
    monitor: (target) =>
      target.addEventListener('downloadprogress', (event) => {
        const { loaded, total } = event as ProgressEvent
        if (!signal.aborted) onPercent(Math.round((loaded / (total || 1)) * 100))
      }),
  }
}

export function destroyOnAbort(signal: AbortSignal, session: { destroy(): void }): void {
  if (signal.aborted) session.destroy()
  else signal.addEventListener('abort', () => session.destroy(), { once: true })
}

export async function detectLanguage(browser: BrowserLanguages, text: string, options: CreateOptions): Promise<string | null> {
  const detector = await browser.LanguageDetector.create(options)
  destroyOnAbort(options.signal, detector)
  if (options.signal.aborted) return null
  const [top] = await detector.detect(text, { signal: options.signal })
  if (!top || top.confidence < MIN_CONFIDENCE || top.detectedLanguage === 'und') return null
  return baseLanguage(top.detectedLanguage)
}
