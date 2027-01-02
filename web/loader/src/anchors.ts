import type { Anchor } from './api.ts'

export interface BundleText {
  js: string
  css: string
  chunks: Record<string, string | null>
}

export interface AnchorEnv {
  bundle: BundleText | null
  querySelector(css: string): boolean
  i18n: { messages(): Record<string, unknown> | null; t(id: string): string | null } | null
  routes(): Array<{ path: string; name?: unknown }> | null
  provided(key: string): Record<string, unknown> | undefined
  mediaSeen(query: string): boolean
}

export type AnchorOutcome = { pass: true } | { pass: false; reason: string }

const CACHED_KINDS = new Set<Anchor['kind']>(['ipc', 'component', 'text', 'selector'])

export function isCachedKind(anchor: Anchor): boolean {
  return CACHED_KINDS.has(anchor.kind)
}

export function describeAnchor(anchor: Anchor): string {
  return anchor.chunk === undefined ? describeKind(anchor) : `${describeKind(anchor)} in ${anchor.chunk}`
}

function describeKind(anchor: Anchor): string {
  switch (anchor.kind) {
    case 'ipc':
      return `ipc ${anchor.command}`
    case 'i18n':
      return `i18n ${anchor.id}`
    case 'route':
      return `route ${anchor.path}`
    case 'component':
      return `component ${anchor.name}`
    case 'selector':
      return `selector ${anchor.css}`
    case 'text':
      return `text ${anchor.value}`
    case 'provide':
      return `provide ${anchor.key}`
    case 'media':
      return `media ${anchor.query}`
  }
}

function componentNeedles(name: string): string[] {
  return [`__name:"${name}"`, `__name:'${name}'`, '__name:`' + name + '`']
}

function stripSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

export function selectorClasses(css: string): string[] {
  const withoutAttributes = css.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ')
  return [...new Set((withoutAttributes.match(/\.-?[_a-zA-Z][\w-]*/g) ?? []).map((t) => t.slice(1)))]
}

function classInCss(cssText: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
  return new RegExp('\\.' + escaped + '(?![\\w-])').test(cssText)
}

function hasMessage(messages: Record<string, unknown>, id: string): boolean {
  if (Object.prototype.hasOwnProperty.call(messages, id)) return true
  let node: unknown = messages
  for (const part of id.split('.')) {
    if (!node || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, part)) return false
    node = (node as Record<string, unknown>)[part]
  }
  return node !== undefined
}

export function checkAnchor(anchor: Anchor, env: AnchorEnv): AnchorOutcome {
  const fail = (why: string): AnchorOutcome => ({ pass: false, reason: why })
  const inJs = (needles: string[]): AnchorOutcome => {
    const js = anchor.chunk === undefined ? env.bundle?.js : env.bundle?.chunks[anchor.chunk]
    if (js === undefined || js === null) return fail('bundle text not readable')
    return needles.some((n) => js.includes(n)) ? { pass: true } : fail('not found')
  }
  switch (anchor.kind) {
    case 'ipc':
      return inJs(['"', "'", '`'].map((quote) => anchor.command + quote))
    case 'text':
      return inJs([anchor.value])
    case 'component':
      return inJs(componentNeedles(anchor.name))
    case 'selector': {
      if (env.querySelector(anchor.css)) return { pass: true }
      const classes = selectorClasses(anchor.css)
      if (classes.length === 0) return fail('not found')
      const css = env.bundle?.css
      if (css === undefined) return fail('bundle text not readable')
      return classes.every((c) => classInCss(css, c)) ? { pass: true } : fail('not found')
    }
    case 'i18n': {
      if (!env.i18n) return fail('i18n not reachable')
      const messages = env.i18n.messages()
      if (messages && hasMessage(messages, anchor.id)) return { pass: true }
      const translated = env.i18n.t(anchor.id)
      if (typeof translated === 'string' && translated.length > 0 && translated !== anchor.id) return { pass: true }
      return fail('not found')
    }
    case 'route': {
      const routes = env.routes()
      if (!routes) return fail('router not reachable')
      const wanted = stripSlash(anchor.path)
      return routes.some((r) => stripSlash(r.path) === wanted || (typeof r.name === 'string' && r.name === anchor.path)) ? { pass: true } : fail('not found')
    }
    case 'provide': {
      const value = env.provided(anchor.key)
      if (!value) return fail('not found')
      const missing = anchor.fields.filter((f) => !(f in value))
      return missing.length ? fail('fields missing: ' + missing.join(',')) : { pass: true }
    }
    case 'media':
      return env.mediaSeen(anchor.query) ? { pass: true } : fail('not found')
  }
}

function bundleUrls(doc: Document, origin: string): { js: string[]; css: string[] } {
  const same = (href: string | null): string | null => {
    if (!href) return null
    try {
      const url = new URL(href, doc.baseURI)
      return url.origin === origin ? url.href : null
    } catch {
      return null
    }
  }
  const js: string[] = []
  const css: string[] = []
  const entry = doc.querySelector('script[type="module"][src]')
  const entryUrl = same(entry ? entry.getAttribute('src') : null)
  if (entryUrl) js.push(entryUrl)
  doc.querySelectorAll('link[rel="modulepreload"][href]').forEach((link) => {
    const url = same(link.getAttribute('href'))
    if (url && !js.includes(url)) js.push(url)
  })
  doc.querySelectorAll('link[rel="stylesheet"][href]').forEach((link) => {
    const url = same(link.getAttribute('href'))
    if (url && !css.includes(url)) css.push(url)
  })
  return { js, css }
}

export function chunkFiles(js: string, chunk: string): string[] {
  const names = js.matchAll(new RegExp(`(?:assets|\\.)/(${chunk}-[\\w-]{8}\\.js)(?![\\w.])`, 'g'))
  return [...new Set(Array.from(names, (m) => m[1] ?? ''))]
}

export async function fetchBundleText(doc: Document, origin: string, realFetch: typeof fetch, win: Window, chunks: string[] = []): Promise<BundleText | null> {
  const urls = bundleUrls(doc, origin)
  if (urls.js.length === 0) return null
  const read = (url: string) => realFetch.call(win, url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
  try {
    const [js, css] = await Promise.all([Promise.all(urls.js.map(read)), Promise.all(urls.css.map(read))])
    const all = js.join('\n')
    const readChunk = async (chunk: string): Promise<[string, string | null]> => {
      const files = chunkFiles(all, chunk).map((name) => new URL(name, urls.js[0]).href)
      try {
        return [chunk, (await Promise.all(files.map((url) => js[urls.js.indexOf(url)] ?? read(url)))).join('\n')]
      } catch {
        return [chunk, null]
      }
    }
    return { js: all, css: css.join('\n'), chunks: Object.fromEntries(await Promise.all(chunks.map(readChunk))) }
  } catch {
    return null
  }
}
