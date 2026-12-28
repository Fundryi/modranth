import type { ModuleManifest, ReadyApi } from '../loader/src/api.ts'
import type { Store } from '../loader/src/settings.ts'
import { accountHands } from './accounts.ts'
import type { AiHelper, Hand } from './api.ts'
import { connectApp, MODULE } from './app.ts'
import { backHands, putBack } from './back.ts'
import { bisectHands } from './bisect.ts'
import { openBridge } from './bridge.ts'
import { checkHands } from './check.ts'
import { COMMANDS, refusalOf } from './commands.ts'
import { configHands } from './configs.ts'
import { createConsent } from './consent.ts'
import { keepCopies } from './copies.ts'
import { featureHands, type Features } from './features.ts'
import { gameHands } from './game.ts'
import { instanceHands, runningIds } from './instances.ts'
import { listChanges } from './kept.ts'
import { ALL_KINDS, isOffAtFirst, nameOfKind, type Kind } from './kinds.ts'
import { launcherHands } from './launchers.ts'
import { logHands } from './logs.ts'
import { openMay } from './may.ts'
import { modHands } from './mods.ts'
import { guarded } from './private.ts'
import { searchHands } from './search.ts'
import { setupHands } from './setup.ts'
import { createAsk } from './ui/ask.ts'
import { worldHands } from './worlds.ts'

export interface AiSpec {
  win: Window
  facts: unknown
  versions: { modranth: string; app: string; os: string }
  store: Store
  features: Features
  api(): ReadyApi | null
}

export interface Ai {
  helper: AiHelper
  open(): void
}

export const aiManifest: ModuleManifest = { id: MODULE, title: 'MCP server', description: '', default: 'off', verifiedOn: [], strategies: [], appCommands: Object.values(COMMANDS) }

const DOOR_WAITS_S = 110

export function startAi({ win, facts, versions, store, features, api }: AiSpec): Ai | null {
  const listeners = new Set<() => void>()
  const told = () => {
    for (const fn of listeners) fn()
  }
  const may = openMay(store, () => {
    consent.follow()
    told()
  })
  const consent = createConsent(createAsk(win, may), may)
  const app = connectApp(win, store, consent, api, told, () => !!bridge?.on)
  const copies = keepCopies(app)
  const isOffFromStart = (kind: Kind) => isOffAtFirst(kind) && may.isUntouched(kind)
  const offBy = (test: (kind: Kind) => boolean) => ALL_KINDS.filter((kind) => may.of(kind) === 'never' && test(kind)).map(nameOfKind)
  const hands: Record<string, Hand> = {
    hello: async () => ({ ...versions, asks: ALL_KINDS.some((kind) => may.of(kind) === 'ask'), never: offBy((kind) => !isOffFromStart(kind)), offFromStart: offBy(isOffFromStart), running: [...(await runningIds(app))] }),
    ...instanceHands(app),
    ...logHands(app),
    ...gameHands(app),
    ...modHands(app),
    ...backHands(app, copies),
    ...searchHands(app),
    ...setupHands(app, copies),
    ...configHands(app),
    ...worldHands(app),
    ...checkHands(app),
    ...bisectHands(app),
    ...featureHands(app, features),
    ...accountHands(app),
    ...launcherHands(app),
  }
  const safe = Object.fromEntries(Object.entries(guarded(app, hands)).map(([name, hand]): [string, Hand] => [name, (args) => hand({ ...args, until: Date.now() + Math.min(typeof args.within === 'number' ? args.within : DOOR_WAITS_S, DOOR_WAITS_S) * 1000 }).catch((e) => {
    throw refusalOf(e)
  })]))
  const bridge = openBridge(win, facts, versions.modranth, safe, () => {
    if (!bridge?.on) app.consent.end()
    told()
  })
  if (!bridge) return null
  return {
    open: () => bridge.open(),
    helper: {
      get on() {
        return bridge.on
      },
      may,
      program: bridge.program,
      get problem() {
        return bridge.problem
      },
      turn: (on) => bridge.turn(on),
      changes: () => listChanges(app),
      putBack: (instance) => putBack(app, copies, instance),
      onChange(fn) {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    },
  }
}
