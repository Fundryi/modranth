import { Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { MODRANTH } from './consent.ts'
import { ensureInTime } from './guards.ts'

export interface Feature {
  id: string
  name: string
  on: boolean
  working: boolean
}

export interface Features {
  list(): Feature[]
  set(id: string, on: boolean): { reload: boolean }
}

export const featureHands = (app: App, features: Features): Record<string, Hand> => ({
  async features() {
    app.api()
    return { features: features.list() }
  },
  async feature(args) {
    app.api()
    const id = textOf(args, 'id')
    const { on } = args
    if (typeof on !== 'boolean') throw new Refusal('BAD_REQUEST', '"on" is true or false.')
    if (!features.list().some((feature) => feature.id === id)) throw new Refusal('NOT_FOUND', `Modranth has no feature "${id}".`)
    await app.consent.allow({ id: MODRANTH, name: 'Modranth' }, args)
    ensureInTime(args)
    return { on, ...features.set(id, on) }
  },
})
