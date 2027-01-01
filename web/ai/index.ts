import type { ModuleManifest, ReadyApi } from '../loader/src/api.ts'
import type { Store } from '../loader/src/settings.ts'
import { accountHands } from './accounts.ts'
import type { AiHelper, Hand } from './api.ts'
import { connectApp, MODULE } from './app.ts'
import { backHands, putBack } from './back.ts'
import { bisectHands } from './bisect.ts'
import { isSwitchedOn, openBridge } from './bridge.ts'
import { checkHands } from './check.ts'
import { collectionHands } from './collections.ts'
import { CLIENT_CHANGES, CLIENT_READS, CLIENT_REQUESTS, COMMANDS, refusalOf } from './commands.ts'
import { configHands } from './configs.ts'
import { createConsent } from './consent.ts'
import { keepCopies } from './copies.ts'
import { featureHands, type Features } from './features.ts'
import { folderHands } from './folders.ts'
import { gameHands } from './game.ts'
import { instanceHands, runningIds } from './instances.ts'
import { javaHands } from './javas.ts'
import { jobHands } from './jobs.ts'
import { listChanges } from './kept.ts'
import { ALL_KINDS, isOffAtFirst, nameOfKind, type Kind } from './kinds.ts'
import { launcherHands } from './launchers.ts'
import { logHands } from './logs.ts'
import { openMay } from './may.ts'
import { modHands } from './mods.ts'
import { changeNote, readNote } from './notes.ts'
import { guarded } from './private.ts'
import { searchHands } from './search.ts'
import { openSeen } from './seen.ts'
import { serverHands } from './server-list.ts'
import { settingHands } from './settings.ts'
import { setupHands } from './setup.ts'
import { skinHands } from './skins.ts'
import { isAnyUnfinished } from './storage.ts'
import { createAsk } from './ui/ask.ts'
import { unpackHands } from './unpack.ts'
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
  isWorking(): boolean
  open(): void
}

export const aiManifest: ModuleManifest = { id: MODULE, title: 'MCP server', description: '', default: 'off', verifiedOn: [], strategies: [], appCommands: Object.values(COMMANDS), clientCalls: [...CLIENT_READS, ...CLIENT_CHANGES], clientRequests: [...CLIENT_REQUESTS] }

const DOOR_WAITS_S = 110

export const needsAi = (win: Window, facts: unknown, store: Store): boolean => isSwitchedOn(win, facts) || isAnyUnfinished(store)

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
  const seen = openSeen(store)
  const isOffFromStart = (kind: Kind) => isOffAtFirst(kind) && may.isUntouched(kind)
  const offBy = (test: (kind: Kind) => boolean) => ALL_KINDS.filter((kind) => may.of(kind) === 'never' && test(kind)).map(nameOfKind)
  const hands: Record<string, Hand> = {
    hello: async () => ({ ...versions, asks: ALL_KINDS.some((kind) => may.of(kind) === 'ask'), never: offBy((kind) => !isOffFromStart(kind)), offFromStart: offBy(isOffFromStart), running: [...(await runningIds(app))] }),
    ...instanceHands(app),
    ...logHands(app),
    ...gameHands(app),
    ...modHands(app, (instance, item, text, args) => changeNote(app, instance, item, readNote(text), args)),
    ...backHands(app, copies),
    ...searchHands(app),
    ...setupHands(app, copies),
    ...configHands(app),
    ...folderHands(app),
    ...jobHands(app),
    ...javaHands(app),
    ...serverHands(app),
    ...settingHands(app),
    ...unpackHands(app),
    ...worldHands(app),
    ...checkHands(app),
    ...bisectHands(app),
    ...featureHands(app, features),
    ...accountHands(app),
    ...launcherHands(app),
    ...collectionHands(app),
    ...skinHands(app),
  }
  const safe = Object.fromEntries(Object.entries(guarded(app, hands)).map(([name, hand]): [string, Hand] => [name, (args) => hand({ ...args, until: Date.now() + Math.min(typeof args.within === 'number' ? args.within : DOOR_WAITS_S, DOOR_WAITS_S) * 1000 }).catch((e) => {
    throw refusalOf(e)
  })]))
  const onlyHeard: Hand = async () => ({})
  const bridge = openBridge(win, facts, versions.modranth, { ...safe, here: onlyHeard, left: onlyHeard }, seen.hear, () => {
    if (!bridge?.on) app.consent.end()
    told()
  })
  if (!bridge) return null
  return {
    isWorking: () => bridge.isWorking(),
    open: () => bridge.open(),
    helper: {
      get on() {
        return bridge.on
      },
      may,
      seen,
      program: bridge.program,
      get problem() {
        return bridge.problem
      },
      turn: (on) => bridge.turn(on),
      changes: () => listChanges(app),
      putBack: (instance, last) => putBack(app, copies, instance, last),
      onChange(fn) {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    },
  }
}
