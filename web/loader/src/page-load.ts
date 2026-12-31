import type { FetchFilter } from './fetch-filter.ts'

const PAGE_COMMAND = /^plugin:(cache\|get_(project|project_v3|project_many|project_versions|version|version_many|team|organization)|tags\|tags_get_(loaders|game_versions))$/

export interface PageLoad {
  settled(): boolean
  onChange(fn: () => void): () => void
  routeChanged(): void
  listen(filter: FetchFilter | null): () => void
}

export function watchPageLoad(doc: Document, path: () => string): PageLoad {
  const listeners = new Set<() => void>()
  const failed = new Set<string>()
  const page = () => path().split('/', 3).join('/')
  let running = 0
  let current = page()
  const changed = () => {
    for (const fn of [...listeners]) fn()
  }
  const routeChanged = () => {
    if (page() === current) return
    current = page()
    failed.clear()
    changed()
  }

  const onCommand = (command: string, response: Promise<Response>) => {
    if (!PAGE_COMMAND.test(command)) return
    routeChanged()
    const startedOn = current
    running++
    changed()
    const finish = (ok: boolean) => {
      running--
      routeChanged()
      if (startedOn === current) {
        if (ok) failed.delete(command)
        else failed.add(command)
      }
      changed()
    }
    response.then((r) => finish(r.headers.get('Tauri-Response') === 'ok'), () => finish(false))
  }

  return {
    settled: () => running === 0 && failed.size === 0 && !doc.hidden,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    routeChanged,
    listen(filter) {
      filter?.onIpc(onCommand)
      doc.addEventListener('visibilitychange', changed)
      return () => doc.removeEventListener('visibilitychange', changed)
    },
  }
}
