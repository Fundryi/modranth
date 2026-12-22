import type { FetchFilter } from './fetch-filter.ts'

const PAGE_COMMAND = /^plugin:cache\|get_(project|project_v3|project_many|version_many|team|organization)$/

export interface PageLoad {
  settled(): boolean
  onChange(fn: () => void): () => void
}

export function watchPageLoad(filter: FetchFilter | null, path: () => string): PageLoad {
  const listeners = new Set<() => void>()
  const failed = new Map<string, string>()
  let running = 0
  const page = () => path().split('/', 3).join('/')
  const changed = () => {
    for (const fn of [...listeners]) fn()
  }

  filter?.onIpc((command, response) => {
    if (!PAGE_COMMAND.test(command)) return
    const startedOn = page()
    running++
    changed()
    const finish = (ok: boolean) => {
      running--
      if (ok) failed.delete(command)
      else failed.set(command, startedOn)
      changed()
    }
    response.then((r) => finish(r.headers.get('Tauri-Response') === 'ok'), () => finish(false))
  })

  return {
    settled: () => running === 0 && ![...failed.values()].includes(page()),
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
