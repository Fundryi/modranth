import { isRecord, type Store } from '../loader/src/settings.ts'
import { keep, MODULE, readStored } from './app.ts'
import { ALL_KINDS, isEveryday, isKind, type Kind } from './kinds.ts'

export type Choice = 'always' | 'ask' | 'never'

export interface May {
  readonly skips: boolean
  readonly isDefault: boolean
  of(kind: Kind): Choice
  set(kind: Kind, choice: Choice): void
  always(kinds: Kind[]): void
  skip(on: boolean): void
  reset(): void
}

type Own = Partial<Record<Kind, 'always' | 'never'>>

const MAY = 'may'
const ASKS_UNTIL_1_8 = 'asks'

function readMay(store: Store): { own: Own; skips: boolean } {
  const stored = readStored<unknown>(store, MODULE, MAY)
  if (!isRecord(stored)) return { own: {}, skips: false }
  const { choices = {}, skip } = stored
  if (!isRecord(choices)) return { own: {}, skips: false }
  const known = Object.entries(choices).filter(([kind]) => isKind(kind))
  const valid = known.filter(([, choice]) => choice === 'always' || choice === 'never')
  return { own: Object.fromEntries(valid) as Own, skips: skip === true && valid.length === known.length }
}

export function openMay(store: Store, changed: () => void): May {
  let { own, skips } = readMay(store)
  const isDefault = () => !skips && !Object.keys(own).length
  const write = () => keep(store, MODULE, MAY, isDefault() ? null : { choices: own, skip: skips })
  const save = () => {
    write()
    changed()
  }
  const of = (kind: Kind): Choice => (own[kind] === 'never' ? 'never' : skips ? 'always' : (own[kind] ?? 'ask'))
  const always = (kinds: Kind[]) => {
    own = { ...own, ...Object.fromEntries(kinds.map((kind) => [kind, 'always'])) }
  }

  const before = readStored<unknown>(store, MODULE, ASKS_UNTIL_1_8)
  if (before === false && readStored(store, MODULE, MAY) === null) always(ALL_KINDS.filter(isEveryday))
  if (before !== null && write()) keep(store, MODULE, ASKS_UNTIL_1_8, null)

  return {
    get skips() {
      return skips
    },
    get isDefault() {
      return isDefault()
    },
    of,
    set(kind, choice) {
      if (of(kind) === choice) return
      if (choice === 'ask') {
        if (skips) always(ALL_KINDS.filter((one) => own[one] !== 'never'))
        skips = false
        delete own[kind]
      } else own = { ...own, [kind]: choice }
      save()
    },
    always(kinds) {
      always(kinds)
      save()
    },
    skip(on) {
      skips = on
      save()
    },
    reset() {
      own = {}
      skips = false
      save()
    },
  }
}
