import { isRecord, type Store } from '../loader/src/settings.ts'
import { keep, MODULE, readStored } from './app.ts'
import { ALL_KINDS, isEveryday, isKind, isOffAtFirst, type Kind } from './kinds.ts'

export type Choice = 'always' | 'ask' | 'never'

export interface May {
  readonly skips: boolean
  readonly isDefault: boolean
  of(kind: Kind): Choice
  isUntouched(kind: Kind): boolean
  set(kind: Kind, choice: Choice): void
  always(kinds: Kind[]): void
  skip(on: boolean): void
  reset(): void
}

type Own = Partial<Record<Kind, Choice>>

const MAY = 'may'
const ASKS_UNTIL_1_8 = 'asks'
const CHOICES: unknown[] = ['always', 'ask', 'never'] satisfies Choice[]

const atFirst = (kind: Kind): Choice => (isOffAtFirst(kind) ? 'never' : 'ask')

function readMay(store: Store): { own: Own; skips: boolean } {
  const stored = readStored<unknown>(store, MODULE, MAY)
  if (!isRecord(stored)) return { own: {}, skips: false }
  const { choices = {}, skip } = stored
  if (!isRecord(choices)) return { own: {}, skips: false }
  const known = Object.entries(choices).filter(([kind]) => isKind(kind))
  const valid = known.filter(([, choice]) => CHOICES.includes(choice))
  return { own: Object.fromEntries(valid) as Own, skips: skip === true && valid.length === known.length }
}

export function openMay(store: Store, changed: () => void): May {
  let { own, skips } = readMay(store)
  const write = () => keep(store, MODULE, MAY, skips || Object.keys(own).length ? { choices: own, skip: skips } : null)
  const save = () => {
    write()
    changed()
  }
  const of = (kind: Kind): Choice => {
    const chosen = own[kind] ?? atFirst(kind)
    return skips && chosen !== 'never' ? 'always' : chosen
  }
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
      return !skips && ALL_KINDS.every((kind) => of(kind) === atFirst(kind))
    },
    of,
    isUntouched: (kind) => own[kind] === undefined,
    set(kind, choice) {
      if (of(kind) === choice) return
      if (skips && choice === 'ask') {
        always(ALL_KINDS.filter((one) => of(one) === 'always'))
        skips = false
      }
      own = { ...own, [kind]: choice }
      if (choice === 'ask' && atFirst(kind) === 'ask') delete own[kind]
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
