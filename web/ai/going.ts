import { Refusal, type Args } from './api.ts'
import type { App } from './app.ts'
import { refusalOf } from './commands.ts'
import { whileAwaited } from './jobs.ts'

type Told<T> = { result: T } | { why: Refusal }

interface Work<T> {
  about: string
  told: Promise<Told<T>>
  end: Told<T> | null
}

export interface Going<T> {
  find(key: string): Pick<Work<T>, 'about' | 'end'> | undefined
  begin(key: string, about: string, work: () => Promise<T>): void
  join(key: string, args: Args, stillGoing: string): Promise<T>
  take(key: string): T | null
}

const LONGEST_WAIT_MS = 100 * 1000
const KNOWN_MS = 10 * 60 * 1000

export function keepGoing<T>(app: App): Going<T> {
  const all = new Map<string, Work<T>>()
  const drop = (key: string, work: Work<T>) => {
    if (all.get(key) === work) all.delete(key)
  }
  return {
    find: (key) => all.get(key),
    begin(key, about, work) {
      const told = work().then((result): Told<T> => ({ result }), (e): Told<T> => ({ why: refusalOf(e) }))
      const mine: Work<T> = { about, told, end: null }
      all.set(key, mine)
      void told.then((end) => {
        mine.end = end
        if ('why' in end && end.why.code === 'LOST') drop(key, mine)
        else app.win.setTimeout(() => drop(key, mine), KNOWN_MS)
      })
    },
    async join(key, args, stillGoing) {
      const work = all.get(key)
      if (!work) throw new Refusal('NOT_READY', stillGoing)
      const told = await whileAwaited(app, args, work.told, LONGEST_WAIT_MS)
      if (!told) throw new Refusal('NOT_READY', stillGoing)
      drop(key, work)
      if ('why' in told.result) throw told.result.why
      return told.result.result
    },
    take(key) {
      const work = all.get(key)
      if (!work?.end) return null
      drop(key, work)
      return 'result' in work.end ? work.end.result : null
    },
  }
}
