import { quoted, Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { MODRANTH } from './consent.ts'
import { ensureInTime } from './guards.ts'

interface FeatureOption {
  id: string
  name: string
  value: string
  first: string
  choices?: string[]
}

interface Feature {
  id: string
  name: string
  on: boolean
  working: boolean
  only?: string
  options: FeatureOption[]
}

export interface Features {
  list(): Feature[]
  set(id: string, on: boolean): { reload: boolean }
  setOption(id: string, option: string, value: string): { reload: boolean }
}

const COLOUR = /^#[\da-f]{6}$/i
const shown = ({ first, value, ...option }: FeatureOption) => ({ ...option, value: value || 'none' })

function readOption({ choices, first }: FeatureOption, value: unknown): string {
  if (value === 'default') return first
  if (choices ? choices.includes(String(value)) : COLOUR.test(String(value))) return String(value)
  if (!choices && value === 'none') return ''
  throw new Refusal('BAD_REQUEST', `"value" is ${choices ? `one of ${choices.join(', ')}` : 'a colour like #1bd96a, or none'}.`)
}

export const featureHands = (app: App, features: Features): Record<string, Hand> => ({
  async features() {
    app.api()
    return { features: features.list().map(({ options, ...feature }) => ({ ...feature, ...(options.length && { options: options.map(shown) }) })) }
  },
  async feature(args) {
    app.api()
    const id = textOf(args, 'id')
    const { on, option: wanted } = args
    const isOption = wanted !== undefined && wanted !== null
    if (typeof on === 'boolean' ? isOption : !isOption) throw new Refusal('BAD_REQUEST', 'Name either "on", true or false, or an "option" with its "value".')
    const found = features.list().find((feature) => feature.id === id)
    if (!found) throw new Refusal('NOT_FOUND', `Modranth has no feature "${id}". Call manage_modranth without inputs for the list.`)
    if (on === true && found.only) throw new Refusal('REFUSED', `${quoted(found.name)} works only on ${found.only}.`)
    const option = isOption ? found.options.find((one) => one.id === wanted) : undefined
    if (isOption && !option) throw new Refusal('NOT_FOUND', `${quoted(found.name)} has no option "${String(wanted)}".${found.options.length ? ` It has ${found.options.map((one) => one.id).join(', ')}.` : ''}`)
    if (option) readOption(option, args.value)
    await app.consent.allow(['modranth'], { id: MODRANTH, name: 'Modranth' }, args)
    ensureInTime(args)
    if (typeof on === 'boolean') return { name: found.name, on, ...features.set(id, on) }
    const value = option ? readOption(option, args.value) : ''
    const answer = { name: found.name, on: found.on, option: option?.name, was: option?.value || 'none', now: value || 'none', ...features.setOption(id, String(wanted), value) }
    return { ...answer, ...(!found.on && { notes: ['This feature is off, so nothing of it is seen until it is turned on.'] }) }
  },
})
