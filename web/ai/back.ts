import { loadVersions, type Item, type Version } from '../modules/shared/content.ts'
import { changes as switches, find as findSearched, withoutSearch } from '../modules/shared/crash-search.ts'
import { has, loadNeeds } from '../modules/shared/needs.ts'
import { noteKey } from '../modules/shared/notes.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, storedSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { stillCopying, type Copies } from './copies.ts'
import { changeDataPack, DATA_PACK, readDataPack, saveWorlds, tidyPacks, worldOf, type PackState } from './datapacks.ts'
import { changeOptions, changeText, FILE, MOST_KEPT, OPTIONS_QUEUE, optionsNote, PACK, readText, settleFiles, textsOf, writeOptions, writeOptionsNote } from './files.ts'
import { ensureClosed, ensureIdle, ensureInTime, holdMods, listNames, lockedWhy, sharingOptions, timeLeft, type Do } from './guards.ts'
import { changeFrozen, FROZEN, isLockedIn, readFrozen } from './freeze.ts'
import { fileOf, nameOf, packVersion, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import { findJob, installingIds, untilDone, type Job } from './jobs.ts'
import { isEveryday, type Kind } from './kinds.ts'
import { LAUNCH_SETTINGS, showLaunch, type Variable } from './launch.ts'
import { adopt, asMod, dropAfter, dropSteps, entriesOf, forget, isShareLost, keptPacks, lastStep, undoing, isReturn, isSameContent, locate, mark, markOf, OPTION, OPTIONS_NOTE, settle, settleValue, stateOf, stateOfValue, USERS, valuesOf, write, writeValues, type Entry, type Mod, type Value } from './kept.ts'
import { carryOut, show, type Change } from './mods.ts'
import { OPTIONS, putBackLines } from './options.ts'
import { readPackMark, removePack } from './packs.ts'
import { showArgs } from './private.ts'
import { comesWith, lostWhy, mainFile, NO_ANSWER, otherName, readNames, takenWhy, type Blocked, type Plan, type Step } from './plan.ts'
import { changeNoteValue, NOTE, readNoteValue } from './notes.ts'
import { changeServer, nameOfServer, readServer, SERVER, type Server } from './server-list.ts'
import { APP_ENTRY, backInApp, keptSetting, kindOfKept, putBackApp, SETTING } from './settings.ts'
import { FOLDER, nameOfUnpacked, readFolder, readUnpacked, undoFolder, undoUnpacked, UNZIP } from './unpack.ts'
import { argsText, changePack, changeSetting, installVersion, PACK_VERSION, setVersion, settingsOf, VERSION, type Settings } from './setup.ts'
import { syncedOf } from './sharing.ts'
import { changeWorldName, readWorldName, WORLD } from './worlds.ts'

interface ValueStep {
  key: string
  now: unknown
  was: unknown
  change: Change
}

interface Back<T> {
  steps: T[]
  blocked: Blocked[]
  users: Blocked[]
  done?: string[]
}

const PASSES = 5
const DOOR_WAIT_MS = 60 * 1000
const NO_VALUE_BEFORE = 'The app shares this setting between instances, and what it was before is not known, because the game had not written it yet. Only the user can set it again, in the game.'
const NOT_YET = 'It is not back yet. Call this again.'
const INSTALLING = 'The app is still installing it. Everything else follows when you call this again after that.'
const SHARED_SINCE = 'The app shares the game settings between instances now, so the old file would get into the others too. Only the user can bring it back.'
const SHARES_AGAIN = 'The app shares it with other instances again.'
const ALL_THAT_IS_LEFT = 'These changes are not known one by one, so all that is left goes back at once.'
const USERS_SEARCH = 'The user has started a search with the crash finder in this instance. It has to be finished or stopped there first, on the page of the instance.'

function looking(app: App): App {
  const seen = new Map<string, string | null>()
  const get = (key: string) => (seen.has(key) ? (seen.get(key) ?? null) : app.store.get(key))
  return { ...app, told() {}, store: { ...app.store, get, set: (key, value) => void seen.set(key, value), remove: (key) => void seen.set(key, null) } }
}

function whole({ step: _, ...app }: App): App {
  return app
}

const inStep = (app: App, step: number | null): App => (step === null ? whole(app) : { ...app, step })

function userSwitched(app: App, id: string, items: Listed[]): Set<string> {
  const search = storedSearch(app, id)
  if (!search || search.back || search.isDone) return new Set()
  return new Set([...findSearched(search, items)].flatMap(([i, item]) => (search.mods[i]?.on && !search.on.includes(i) && item.enabled ? [fileOf(item.file_path)] : [])))
}

async function stillUsedBy(app: App, items: Listed[], mods: Mod[], entries: Entry[], found: Array<Mod | null>): Promise<(entry: Entry, item: Listed) => Listed[]> {
  if (!entries.some(({ by }) => by !== undefined)) return () => []
  const later = new Map(entries.flatMap(({ was }, i) => (found[i] ? [[found[i], was]] : [])))
  const users = items.flatMap((item, i) => {
    const mod = mods[i]
    const then = mod && later.has(mod) ? later.get(mod) : mod
    return then?.enabled && then.versionId ? [{ item, version: { id: then.versionId } }] : []
  })
  const { needs } = await loadNeeds(app.api(), users.map(({ version }) => ({ version }) as Item))
  return ({ by }, item) => users.filter(({ item: one, version }) => one !== item && one.project?.id !== by && needs.get(version.id)?.some(({ project, type }) => type === 'required' && has(item, project))).map((one) => one.item)
}

async function planMods(app: App, instance: AppInstance, listed: Listed[], switchedBack = userSwitched(app, instance.id, listed)): Promise<Plan & Back<Step> & { rest: Entry[] }> {
  const items = withoutSearch(storedSearch(app, instance.id), listed)
  const mods = items.map(asMod)
  const entries = settle(adopt(entriesOf(app, instance.id), mods), mods)
  const found = locate(entries, mods)
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const users: Blocked[] = []
  const rest: Entry[] = []
  const names = readNames(app, instance.id)
  const wanted = entries.flatMap(({ was }, i) => (was?.versionId && !(found[i] && isSameContent(found[i], was)) ? [was.versionId] : []))
  const versions = wanted.length ? await loadVersions(app.api(), wanted).catch(() => null) : new Map<string, Version>()
  const usedBy = await stillUsedBy(app, items, mods, entries, found).catch(() => null)
  const leaving = new Set(entries.flatMap(({ was }, i) => (found[i]?.file && !(was && isSameContent(found[i], was)) ? [found[i].file.toLowerCase()] : [])))
  for (const [i, entry] of entries.entries()) {
    const mod = found[i] ?? null
    const { was } = entry
    const name = (was ?? mod ?? entry.now)?.name ?? ''
    if (stateOf(entry, mod) === 'users' || (mod?.file && switchedBack.has(mod.file))) {
      users.push({ name, why: USERS })
      continue
    }
    const item = mod ? items[mods.indexOf(mod)] : undefined
    const others = !was && item && entry.by !== undefined ? (usedBy?.(entry, item) ?? null) : []
    if (others?.length) {
      users.push({ name, why: `The app added it with another mod, but now it is needed by ${listNames(others)}, so it stays.` })
      continue
    }
    rest.push(entry)
    if (!others) {
      blocked.push({ name, why: 'Modrinth does not answer, so it is not known whether another mod needs it.' })
      continue
    }
    const version = versions?.get(was?.versionId ?? '')
    const step = (act: Do): Step => ({ do: act, name, file: item?.file_path ?? null, from: mod?.version ?? null, to: was?.version ?? null, ...(item && { item }), ...(was?.project && { project: was.project }), ...(item?.locked && (act === 'update' || act === 'remove') && { warnings: ['Its version is frozen now.'] }) })
    const isSwap = !!mod && !!was && !isSameContent(mod, was) && (!!was.copy || !item?.project || !item.version)
    const get = async (act: 'add' | 'update'): Promise<Step | string> => {
      if (was?.copy && was.file) {
        const why = await takenWhy(names, was.file, mod?.file, leaving)
        return why ?? { ...step(act), path: was.copy, places: [was.file], was, lock: !!was.locked, onlyHere: !entry.shared?.with, ...(isSwap && { isSwap }) }
      }
      if (!was?.versionId) return 'It was not from Modrinth, so only the user can bring it back.'
      if (!versions) return NO_ANSWER
      const lost = lostWhy(version, was.hash)
      if (lost) return `${lost}, so only the user can bring it back.`
      const place = `${(was.file ?? mod?.file ?? 'mods/').split('/')[0]}/${mainFile(version)?.filename}`
      const other = was.file && otherName(version, was.file)
      const taken = await takenWhy(names, place, mod?.file, leaving)
      if (taken) return taken
      if (act === 'update') {
        const comes = await comesWith(app, instance, items, was.versionId, names).catch(() => null)
        if (!comes) return NO_ANSWER
        if (comes.why) return comes.why
      }
      const lock = was.locked ?? !!item?.locked
      return { ...step(act), ...(version && { version }), place, lock, ...((act === 'add' || isSwap) && { onlyHere: !entry.shared?.with }), ...(isSwap && { isSwap, was }), ...(other && { because: `Its file had another name before, now it is ${other}.` }) }
    }
    const acts: Array<Step | string> = []
    if (!was) acts.push({ ...step('remove'), ...(item && syncedOf(item) && (entry.shared?.brought ? { warnings: ['The app shares it, so it goes out of the other instances too.'] } : { onlyHere: true })) })
    else if (!mod) acts.push(await get('add'))
    else {
      if (!isSameContent(mod, was)) acts.push(await get('update'))
      const comesOn = !isSwap ? mod.enabled : !was.copy || fileOf(was.copy) === was.copy
      if (comesOn !== was.enabled) acts.push(step(was.enabled ? 'on' : 'off'))
    }
    if (was && isShareLost(entry)) {
      if (!acts.length && entry.shared) acts.push({ ...step('share'), was, shared: entry.shared, because: SHARES_AGAIN })
      else for (const act of acts.slice(0, 1)) if (typeof act !== 'string') act.warnings = [...(act.warnings ?? []), SHARES_AGAIN]
    }
    for (const act of acts) {
      const why = typeof act === 'string' ? act : item && lockedWhy(instance, item, act.isSwap ? 'remove' : act.do)
      if (typeof act === 'string' || why) blocked.push({ name, why: why ?? '' })
      else steps.push(act)
    }
  }
  return { steps, blocked, users, rest }
}

const NAMES: Record<keyof Settings, string> = { name: 'Name', memory: 'Memory', version: VERSION, javaPath: 'Java path', javaArgs: 'Start arguments', link: 'Link to the modpack', environment: 'Environment variables', preLaunch: 'Command before the start', wrapper: 'Command that starts the game', postExit: 'Command after the game' }
const SETTING_KINDS: Record<keyof Settings, Kind> = { name: 'instance', memory: 'instance', version: 'instance', link: 'instance', javaPath: 'java', javaArgs: 'java', environment: 'environment', preLaunch: 'hooks', wrapper: 'hooks', postExit: 'hooks' }
const isSetting = (key: string): key is keyof Settings => Object.hasOwn(NAMES, key)

const isUnpacked = (key: string) => key.startsWith(UNZIP) || key.startsWith(FOLDER)
const isInSave = (key: string) => key.startsWith(DATA_PACK) || key.startsWith(PACK)
const worldsIn = (steps: ValueStep[]): string[] => steps.flatMap(({ key }) => (isInSave(key) ? (worldOf(labelOf(key)) ?? []) : []))

const kindsOfKey = (key: string): Kind[] => (isInSave(key) ? ['content', 'worlds'] : [kindOfKey(key)])

function kindOfKey(key: string): Kind {
  if (key.startsWith(SETTING)) return kindOfKept(key)
  if (key.startsWith(SERVER)) return 'servers'
  if (key.startsWith(NOTE)) return 'content'
  if (isUnpacked(key)) return 'unpack'
  if (isSetting(key)) return SETTING_KINDS[key]
  if (key === 'pack') return 'instance'
  if (key.startsWith(WORLD)) return 'worlds'
  return key.startsWith(FROZEN) ? 'content' : 'files'
}

const linkWaiting = (app: App, { id, link }: AppInstance): AppInstance['link'] => (link ? null : (valuesOf(app, id).link?.was as AppInstance['link']))

function readValue(app: App, instance: AppInstance, key: string, items?: Listed[]): Promise<unknown> | unknown {
  if (key.startsWith(SETTING)) return keptSetting(app, instance.id, key).read()
  if (key.startsWith(SERVER)) return readServer(app, instance, key)
  if (key.startsWith(NOTE)) return readNoteValue(app, instance.id, key)
  if (key.startsWith(UNZIP)) return readUnpacked(app, instance.id, key)
  if (key.startsWith(FOLDER)) return readFolder(app, instance.id, key)
  if (isSetting(key)) return settingsOf(instance)[key]
  if (key === 'pack') return packVersion({ ...instance, link: linkWaiting(app, instance) ?? instance.link })
  if (key.startsWith(WORLD)) return readWorldName(app, instance.id, key.slice(WORLD.length))
  if (key.startsWith(FROZEN)) return Promise.resolve(items ?? readItems(app, instance)).then((all) => readFrozen(whole(app), instance.id, all, key.slice(FROZEN.length)))
  if (key.startsWith(DATA_PACK)) return readDataPack(app, instance.id, key.slice(DATA_PACK.length))
  return key.startsWith(PACK) ? readPackMark(app, instance.id, key.slice(PACK.length)) : readText(app, instance.id, key.slice(FILE.length), MOST_KEPT)
}

function putValue(app: App, instance: AppInstance, { key, now, was }: ValueStep, args: Args): Promise<unknown> {
  if (key.startsWith(SETTING)) return keptSetting(app, instance.id, key).put(now, was, args)
  if (key.startsWith(SERVER)) return changeServer(app, instance, key, now as Server | null, was as Server | null, args)
  if (key.startsWith(NOTE)) return changeNoteValue(app, instance, key, now as string | null, was as string | null, args)
  if (key.startsWith(UNZIP)) return undoUnpacked(app, instance, key, args)
  if (key.startsWith(FOLDER)) return undoFolder(app, instance, key, args)
  if (isSetting(key)) return changeSetting(app, instance, key, was as Settings[typeof key], args)
  if (key.startsWith(WORLD)) return changeWorldName(app, instance, key.slice(WORLD.length), was as string, args)
  if (key.startsWith(FROZEN)) return changeFrozen(app, instance, key.slice(FROZEN.length), isLockedIn(was), args)
  if (key.startsWith(DATA_PACK)) return changeDataPack(app, instance, key.slice(DATA_PACK.length), was as PackState | null, args)
  return key.startsWith(PACK) ? removePack(app, instance, key.slice(PACK.length), now as string, args) : changeText(app, instance, key.slice(FILE.length), now as string | null, was as string | null, args)
}

const labelOf = (key: string): string => (isSetting(key) ? NAMES[key] : key === 'pack' ? PACK_VERSION : key === OPTIONS_NOTE ? OPTIONS : key.slice(key.indexOf(':') + 1))

const isOwn = (key: string) => isUnpacked(key) || [SETTING, SERVER, NOTE].some((prefix) => key.startsWith(prefix))

function nameOfOwn(app: App, { id }: AppInstance, key: string, items: Listed[], ...values: unknown[]): string {
  if (key.startsWith(SETTING)) return keptSetting(app, id, key).name
  if (key.startsWith(SERVER)) return nameOfServer(...values)
  if (!key.startsWith(NOTE)) return nameOfUnpacked(key)
  const item = items.find((one) => NOTE + noteKey(one) === key)
  return `Note on ${item ? nameOf(item) : key.slice(NOTE.length)}`
}

async function describeOwn(app: App, instance: AppInstance, key: string, items: Listed[], now: unknown, was: unknown): Promise<Change> {
  const change = { name: nameOfOwn(app, instance, key, items, now, was), file: null }
  if (key.startsWith(SETTING)) {
    const { show } = keptSetting(app, instance.id, key)
    return { do: 'edit', ...change, from: await show(now), to: await show(was) }
  }
  const text = (value: unknown) => (key.startsWith(NOTE) ? (value as string | null) : key.startsWith(SERVER) && value ? nameOfServer(value) : null)
  return { do: was === null ? 'remove' : now === null ? 'add' : 'edit', ...change, from: text(now), to: text(was) }
}

function describe(key: string, now: unknown, was: unknown): Change {
  if (key === 'link') return { do: 'edit', name: NAMES.link, file: null, from: null, to: null, because: 'The modpack can be updated again, and decides the versions of its mods again.' }
  if (key === 'pack') return { do: 'edit', name: PACK_VERSION, file: null, from: String(now), to: String(was), because: 'The app copies the whole instance first.' }
  if (key.startsWith(WORLD)) return { do: 'edit', name: `World ${labelOf(key)}`, file: null, from: String(now), to: String(was) }
  if (key.startsWith(DATA_PACK)) {
    const [seen, then] = [now, was] as Array<PackState | null>
    const name = labelOf(key)
    return { do: !then ? 'remove' : !seen ? 'add' : seen.mark !== then.mark ? 'update' : then.on ? 'on' : 'off', name: name.slice(name.lastIndexOf('/') + 1), file: name, from: null, to: null, because: 'The world is backed up first.' }
  }
  if (key.startsWith(FROZEN)) return { do: isLockedIn(was) ? 'freeze' : 'unfreeze', name: labelOf(key), file: labelOf(key), from: null, to: null }
  if (!isSetting(key)) {
    const file = labelOf(key)
    return { do: was === null ? 'remove' : now === null ? 'add' : 'edit', name: file, file, from: null, to: null }
  }
  const text = (value: unknown) => (value === null ? 'the default of the app' : typeof value === 'object' ? Object.values(value as object).filter(Boolean).join(' ') : String(value))
  return { do: 'edit', name: NAMES[key], file: null, from: mark(now) === mark(was) ? null : text(now), to: text(was) }
}

const isVersion = (key: string) => key === 'version' || key === 'pack'
const isFirst = ({ key }: ValueStep) => key.startsWith(FROZEN) || key.startsWith(UNZIP)

const isUnfinished = async (app: App, key: string, value: Value): Promise<boolean> =>
  isVersion(key) && value.job !== undefined && isReturn(value) && !(value.job && (await findJob(app, value.job))?.status === 'succeeded')

async function planOptions(app: App, instance: AppInstance): Promise<Back<ValueStep>> {
  const now = await readText(app, instance.id, OPTIONS, MOST_KEPT)
  const note = optionsNote(app, instance.id, now)
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [] }
  const to = (was: string | null) => ({ ...plan, steps: now === was ? [] : [{ key: OPTIONS_NOTE, now, was, change: describe(OPTIONS_NOTE, now, was) }] })
  if (!note) return plan
  const texts = textsOf(note)
  const isShared = (await sharingOptions(app, instance)).length > 0
  if (now === texts.left && !isShared && (!note.shared || now === null)) return to(texts.was)
  if (now === null || texts.left === null) return now === texts.was ? plan : { ...plan, users: [{ name: OPTIONS, why: now === texts.left ? SHARED_SINCE : USERS }] }
  const { text, users, unknown } = putBackLines(texts, now, isShared)
  return { ...to(text), users: [...users.map((name) => ({ name: `${OPTIONS}: ${name}`, why: USERS })), ...unknown.map((name) => ({ name: `${OPTIONS}: ${name}`, why: NO_VALUE_BEFORE }))] }
}

async function planValues(app: App, instance: AppInstance, items?: Listed[]): Promise<Back<ValueStep>> {
  const done: string[] = []
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [], done }
  await settleFiles(whole(app), instance)
  const isInstalling = Object.values(valuesOf(app, instance.id)).some(({ job }) => job !== undefined) && (await installingIds(app)).has(instance.id)
  for (const [key, value] of Object.entries(valuesOf(app, instance.id))) {
    if (key.startsWith(OPTION) || key === OPTIONS_NOTE) continue
    const name = isOwn(key) ? nameOfOwn(app, instance, key, items ?? [], value.was) : labelOf(key)
    try {
      if (isInstalling && value.job !== undefined) throw new Refusal('NOT_READY', INSTALLING)
      if (key.startsWith(FROZEN)) items ??= await readItems(app, instance)
      const now = await readValue(app, instance, key, items)
      const seen = stateOfValue(key, value, now)
      const state = seen === 'back' && (await isUnfinished(app, key, value)) ? 'ours' : seen
      if (state === 'back') writeValues(app, instance, settleValue(valuesOf(app, instance.id), key, now))
      if (state === 'users') {
        plan.users.push({ name, why: USERS })
        done.push(key)
      }
      const show = async (value: unknown) => {
        if ((LAUNCH_SETTINGS as string[]).includes(key)) {
          const shown = await showLaunch(app, instance.id, value as Variable[] | string | null)
          return Array.isArray(shown) ? shown.map((one) => one.join('=')).join('\n') || 'none' : shown
        }
        return key === 'javaArgs' ? argsText(Array.isArray(value) ? await showArgs(app, instance.id, value) : null) : value
      }
      if (state === 'ours') plan.steps.push({ key, now, was: value.was, change: isOwn(key) ? await describeOwn(app, instance, key, items ?? [], now, value.was) : describe(key, await show(now), await show(value.was)) })
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code === 'REFUSED') {
        plan.users.push({ name, why: message })
        done.push(key)
      } else plan.blocked.push({ name, why: message })
    }
  }
  return plan
}

function endOfSearch(app: App, id: string, items: Listed[]): Back<Change> {
  const search = storedSearch(app, id)
  if (!search) return { steps: [], blocked: [], users: [] }
  const { on } = switches({ ...search, back: search.back ?? [] }, items)
  if (search.by !== 'ai') return { steps: [], blocked: search.back && !on.length ? [] : [{ name: 'Crash finder', why: USERS_SEARCH }], users: [] }
  if (search.back && !on.length) return { steps: [], blocked: [], users: [] }
  return { steps: [{ do: 'edit', name: 'bisect_crash', file: null, from: null, to: null, because: `The search ends.${on.length ? ` On again: ${listNames(on)}.` : ''}` }], blocked: [], users: [] }
}

async function planBack(app: App, copies: Copies, instance: AppInstance): Promise<{ changes: Change[]; kinds: Kind[]; blocked: Blocked[]; users: Blocked[]; rest: Entry[] | null; worlds: string[] }> {
  const items = await readItems(app, instance)
  const search = endOfSearch(app, instance.id, items)
  if (search.blocked.length) return { changes: [], kinds: [], blocked: search.blocked, users: [], rest: null, worlds: [] }
  const values = await planValues(app, instance, items)
  const options = await planOptions(app, instance).catch((e): Back<ValueStep> => ({ steps: [], blocked: [{ name: OPTIONS, why: refusalOf(e).message }], users: [] }))
  const mods = await planMods(app, instance, items)
  const pack = instance.install_stage === 'installed' ? values.steps.find(({ key }) => key === 'pack')?.change : undefined
  if (pack) {
    try {
      const shared = await copies.ensureCopyable(instance)
      if (shared.length) pack.because = `${pack.because} Not put back, because the app shares it between instances: ${shared.join(', ')}.`
    } catch (e) {
      return { changes: search.steps, kinds: search.steps.length ? ['content'] : [], blocked: [{ name: PACK_VERSION, why: refusalOf(e).message }], users: [], rest: null, worlds: [] }
    }
  }
  return {
    changes: [...search.steps, ...values.steps.filter(({ key }) => isVersion(key)).map(({ change }) => change), ...mods.steps.map(show), ...[...values.steps, ...options.steps].filter(({ key }) => !isVersion(key)).map(({ change }) => change)],
    kinds: [...(search.steps.length || mods.steps.length ? ['content' as const] : []), ...[...values.steps, ...options.steps].flatMap(({ key }): Kind[] => (key.startsWith(UNZIP) && app.step === undefined ? [...kindsOfKey(key), 'files'] : kindsOfKey(key)))],
    blocked: [...values.blocked, ...options.blocked, ...mods.blocked],
    users: [...values.users, ...options.users, ...mods.users],
    rest: options.blocked.length ? null : mods.rest,
    worlds: worldsIn(values.steps),
  }
}

async function pickLast(app: App, copies: Copies, instance: AppInstance): Promise<{ step: number | null; more: number; plan: Awaited<ReturnType<typeof planBack>> }> {
  const shown = looking(app)
  for (;;) {
    const { step, more } = lastStep(shown, instance.id)
    const plan = await planBack(inStep(shown, step), copies, instance)
    if (step === null || plan.changes.length || plan.blocked.length || plan.users.length) return { step, more, plan }
    dropAfter(shown, instance.id, step - 1)
  }
}

const sayChange = ({ do: act, name, from, to }: Change): string => `${act}: ${name}${(from ?? to) === null ? '' : ` (${[from, to].filter((one) => one !== null).join(' -> ')})`}`

async function goBack(app: App, copies: Copies, instance: AppInstance, asked: Args, planned: Change[], step: number | null = null, noWorlds: string | null = null): Promise<{ changes: Change[]; blocked: Blocked[]; applied: boolean; state?: string; copy?: string; left?: string[] }> {
  const { id } = instance
  const args = undoing(asked, step)
  const bucket = inStep(app, step)
  const made: Change[] = []
  const blocked: Blocked[] = []
  const users: Blocked[] = []
  const answer = () => ({ changes: made, blocked: [...blocked, ...users], applied: made.length > 0 })
  const whyNot = (kind: Kind) => (args.until === Infinity ? null : app.consent.whyNot(kind, args))
  const isLost = (e: unknown) => refusalOf(e).code === 'LOST'
  const cutOff = () => {
    const names = made.map(({ name }) => name)
    const left = planned.map(({ name }) => name).filter((name) => !names.includes(name) || void names.splice(names.indexOf(name), 1))
    return { ...answer(), ...(left.length && { left }) }
  }

  const items = await readItems(app, instance)
  const search = endOfSearch(app, id, items)
  const switchedBack = userSwitched(app, id, items)
  try {
    const noSearch = search.steps.length ? whyNot('content') : null
    if (noSearch) return { ...answer(), blocked: search.steps.map(({ name }) => ({ name, why: noSearch })) }
    await endSearch(app, instance, args)
    made.push(...search.steps)
    const waitsForLink = (key: string) => key === 'pack' && !!linkWaiting(bucket, instance)
    for (const version of (await planValues(bucket, instance)).steps.filter(({ key }) => isVersion(key) && !waitsForLink(key))) {
      let started: Job
      const why = whyNot('instance')
      if (why) {
        blocked.push({ name: version.change.name, why })
        return answer()
      }
      try {
        if (version.key === 'pack' && instance.install_stage === 'installed') {
          const copy = await copies.saveBefore(instance, args)
          if (!copy.isDone) return { ...stillCopying(copy.name), changes: made }
        }
        await ensureClosed(app, instance)
        if (version.key === 'version') await setVersion(app, instance, version.was as Settings['version'], args)
        started = version.key === 'pack' ? await changePack(app, instance, String(version.was), args) : await installVersion(app, instance, args)
      } catch (e) {
        if (isLost(e)) throw e
        blocked.push({ name: version.change.name, why: refusalOf(e).message })
        return answer()
      }
      const job = await untilDone(app, started, timeLeft(args, DOOR_WAIT_MS))
      if (job.state !== 'failed') made.push(version.change)
      if (job.state !== 'ready') {
        blocked.push({ name: version.change.name, why: job.state === 'failed' ? `The app could not install it: ${job.why ?? ''} Nothing else was put back. Call this again to try once more.` : `The app is still installing it (${job.step ?? ''}). Everything else follows when you call this again after that.` })
        return answer()
      }
    }

    const now = await readInstance(app, { id })
    const done: string[] = []
    const carry = async (step: ValueStep) => {
      const why = kindsOfKey(step.key).map(whyNot).find((one) => one !== null) ?? (isInSave(step.key) ? noWorlds : null)
      if (why) return void blocked.push({ name: step.change.name, why })
      try {
        await ensureClosed(app, now)
        if (markOf(step.key, step.now) !== markOf(step.key, await readValue(bucket, await readInstance(app, { id }), step.key))) throw new Refusal('REFUSED', USERS)
        ensureInTime(args)
        await putValue(app, now, step, args)
        made.push(step.change)
      } catch (e) {
        const { code, message } = refusalOf(e)
        if (code === 'LOST') throw e
        if (code === 'REFUSED') done.push(step.key)
        ;(code === 'REFUSED' ? users : blocked).push({ name: step.change.name, why: message })
      }
    }
    for (const step of (await planValues(bucket, now)).steps.filter(isFirst).reverse()) await carry(step)

    let mods = await planMods(bucket, now, await readItems(app, now), switchedBack)
    let failed: Blocked[] = []
    const noMods = mods.steps.length ? whyNot('content') : null
    if (noMods) failed = mods.steps.map(({ name }) => ({ name, why: noMods }))
    for (let pass = 0, before = ''; !noMods && pass < PASSES && mods.steps.length && before !== JSON.stringify(mods.steps); pass++) {
      before = JSON.stringify(mods.steps)
      const carried = await carryOut(app, now, mods, true, args)
      made.push(...carried.made)
      failed = carried.failed
      ensureInTime(args)
      mods = await planMods(bucket, now, await readItems(app, now), switchedBack)
      if (carried.stopped) break
    }
    const open = new Set(mods.steps.map(({ name }) => name))
    const told = [...mods.blocked, ...failed.filter(({ name }) => open.has(name) && !mods.blocked.some((one) => one.name === name))]
    blocked.push(...told, ...[...open].filter((name) => !told.some((one) => one.name === name)).map((name) => ({ name, why: NOT_YET })))
    users.push(...mods.users)

    const values = await planValues(bucket, now)
    blocked.push(...values.blocked)
    users.push(...values.users)
    const packWaits = values.steps.find(({ key }) => waitsForLink(key))
    for (const step of values.steps.sort((a, b) => Number(a.key === 'link') - Number(b.key === 'link'))) {
      if (step === packWaits) continue
      if (isVersion(step.key)) blocked.push({ name: step.change.name, why: NOT_YET })
      else if (!done.includes(step.key)) await carry(step)
    }
    await app.alone(OPTIONS_QUEUE, async () => {
      try {
        const options = await planOptions(bucket, now)
        const why = options.steps.length ? whyNot('files') : null
        if (why) return void blocked.push({ name: OPTIONS, why })
        for (const { now: seen, was, change } of options.steps) {
          if (step === null) await writeOptions(app, now, seen as string | null, was as string | null, args)
          else await changeOptions(app, now, seen as string | null, was as string | null, args)
          made.push(change)
        }
        users.push(...options.users)
        writeOptionsNote(bucket, now, null)
      } catch (e) {
        if (isLost(e)) throw e
        blocked.push({ name: OPTIONS, why: refusalOf(e).message })
      }
    })

    ensureInTime(args)
    const end = await readInstance(app, { id })
    write(bucket, end, mods.rest)
    const gone = new Set([...(values.done ?? []), ...done])
    writeValues(bucket, end, Object.fromEntries(Object.entries(valuesOf(bucket, id)).filter(([key]) => !gone.has(key))))
    if (step === null) dropSteps(app, id)
    if (made.some(({ file }) => file !== null && worldOf(file) !== null)) await tidyPacks(app, end, keptPacks(app, id), args).catch(() => {})
    if (!packWaits) return answer()
    const linked = await readInstance(app, { id })
    if (!linked.link) {
      blocked.push({ name: packWaits.change.name, why: NOT_YET })
      return answer()
    }
    const names = made.map(({ name }) => name)
    const rest = await goBack(app, copies, linked, args, planned.filter(({ name }) => !names.includes(name)), step, noWorlds)
    return { ...rest, changes: [...made, ...rest.changes], blocked: [...answer().blocked, ...rest.blocked], applied: true }
  } catch (e) {
    if (isLost(e)) return cutOff()
    throw e
  }
}

async function saveBefore(app: App, instance: AppInstance, worlds: string[], args: Args): Promise<{ noWorlds: string | null; ensureSaved: () => Promise<void> }> {
  try {
    return { noWorlds: null, ensureSaved: await saveWorlds(app, instance, worlds, args) }
  } catch (e) {
    const { code, message } = refusalOf(e)
    if (code !== 'APP_ERROR') throw e
    return { noWorlds: message, ensureSaved: async () => {} }
  }
}

export async function putBack(app: App, copies: Copies, id: string, last = false): Promise<string[]> {
  if (id === APP_ENTRY.id) return putBackApp(app, last)
  const instance = await readInstance(app, { id }).catch((e) => {
    if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
    throw e
  })
  if (!instance) {
    forget(app, id)
    return []
  }
  const args = { until: Infinity }
  const { step, worlds } = await app.alone(id, async () => {
    await ensureIdle(app, instance)
    if (last) {
      const { step, plan } = await pickLast(app, copies, instance)
      return { step, worlds: plan.worlds }
    }
    return { step: null, worlds: worldsIn((await planValues(looking(app), instance)).steps) }
  })
  const { noWorlds, ensureSaved } = await saveBefore(app, instance, worlds, args)
  return app.alone(id, async () => {
    await ensureSaved()
    if (last) dropAfter(app, id, step)
    return holdMods(app, instance, async () => {
      await ensureIdle(app, instance)
      const answer = await goBack(app, copies, await readInstance(app, { id }), args, [], step, noWorlds)
      return 'blocked' in answer ? [...new Set(answer.blocked.map(({ name }) => name))] : []
    })
  })
}

export const backHands = (app: App, copies: Copies): Record<string, Hand> => ({
  async back(args) {
    if (args.id === undefined || args.id === null) return backInApp(app, args)
    const id = textOf(args, 'id')
    const copying = args.apply === true ? await copies.awaitCopyOf(id, args) : null
    if (copying) return stillCopying(copying)
    const isLast = args.last === true
    const { instance, step, more, plan: { changes, kinds, blocked, users, worlds } } = await app.alone(id, async () => {
      const instance = await readInstance(app, args)
      const shown = looking(app)
      const { step, more, plan } = isLast ? await pickLast(app, copies, instance) : { step: null, more: 0, plan: await planBack(shown, copies, instance) }
      if (args.apply === true && step === null && !plan.changes.length && !plan.users.length && plan.rest) {
        ensureInTime(args)
        dropSteps(app, id)
        write(app, instance, plan.rest)
        writeValues(app, instance, plan.blocked.length ? valuesOf(shown, id) : {})
      }
      return { instance, step, more, plan }
    })
    const about = isLast ? { when: step === null ? null : new Date(step).toISOString(), what: changes.map(sayChange), more, ...(step === null && changes.length && { notes: [ALL_THAT_IS_LEFT] }) } : {}
    app.consent.ensureMay(kinds, args)
    if (args.apply !== true || (!changes.length && !users.length)) return { changes, blocked: [...blocked, ...users], applied: false, ...about }
    await ensureIdle(app, instance)
    const inGeneral: Kind[] = app.consent.isOff('instance') ? [] : ['instance']
    const asked = kinds.length ? kinds.flatMap((kind) => (isEveryday(kind) || !inGeneral.length ? [kind] : inGeneral)) : inGeneral
    await app.consent.allow([...new Set(asked)], instance, args)
    const { noWorlds, ensureSaved } = await saveBefore(app, instance, worlds, args)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await readInstance(app, args)
        await ensureIdle(app, now)
        await ensureSaved()
        if (isLast) {
          if ((await pickLast(app, copies, now)).step !== step) throw new Refusal('NOT_READY', 'Something else was changed just now, so nothing was put back. Look at the last change again.')
          dropAfter(app, id, step)
        }
        const answer = await goBack(app, copies, now, args, changes, step, noWorlds)
        return { ...answer, ...about, what: answer.changes.map(sayChange) }
      })
    })
  },
})
