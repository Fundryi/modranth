import { loadVersions, type Version } from '../modules/shared/content.ts'
import { changes as switches, withoutSearch } from '../modules/shared/crash-search.ts'
import { has, loadNeeds } from '../modules/shared/needs.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, storedSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { stillCopying, type Copies } from './copies.ts'
import { changeOptions, changeText, FILE, MOST_KEPT, OPTIONS_QUEUE, PACK, readText, settleFiles } from './files.ts'
import { ensureClosed, ensureIdle, ensureInTime, holdMods, listNames, lockedWhy, sharesWithOthers, sharingOptions, timeLeft, type Do } from './guards.ts'
import { changeFrozen, FROZEN, isFrozenByUs, isLockedIn, readFrozen } from './freeze.ts'
import { nameOf, packVersion, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import { findJob, installingIds, untilDone, type Job } from './jobs.ts'
import { adopt, asMod, entriesOf, forget, isReturn, isSameContent, locate, mark, markOf, OPTION, settle, settleValue, stateOf, stateOfValue, USERS, valuesOf, write, writeValues, type Entry, type Mod, type Value } from './kept.ts'
import { carryOut, show, type Change } from './mods.ts'
import { isEmpty, linesOf, OPTIONS, setLines } from './options.ts'
import { readPackMark, removePack } from './packs.ts'
import { lostWhy, mainFile, NO_ANSWER, otherName, readNames, SHARED_PACKS, takenWhy, type Blocked, type Plan, type Step } from './plan.ts'
import { changePack, changeSetting, installVersion, PACK_VERSION, setVersion, settingsOf, VERSION, type Settings } from './setup.ts'

interface ValueStep {
  key: string
  now: unknown
  was: unknown
  change: Change
  isWhole?: boolean
}

interface Back<T> {
  steps: T[]
  blocked: Blocked[]
  users: Blocked[]
}

const PASSES = 3
const RESOURCE_PACKS = 'resourcepacks/'
const DOOR_WAIT_MS = 60 * 1000
const GAME_OPTIONS = FILE + OPTIONS
const NO_VALUE_BEFORE = 'The app shares this setting between instances, and what it was before is not known, because the game had not written it yet. Only the user can set it again, in the game.'
const NOT_YET = 'It is not back yet. Call this again.'
const INSTALLING = 'The app is still installing it. Everything else follows when you call this again after that.'
const SHARED_SINCE = 'The app shares the game settings between instances now, so the old file would get into the others too. Only the user can bring it back.'
const USERS_SEARCH = 'The user has started a search with the crash finder in this instance. It has to be finished or stopped there first, on the page of the instance.'

function looking(app: App): App {
  const seen = new Map<string, string | null>()
  const get = (key: string) => (seen.has(key) ? (seen.get(key) ?? null) : app.store.get(key))
  return { ...app, told() {}, store: { ...app.store, get, set: (key, value) => void seen.set(key, value), remove: (key) => void seen.set(key, null) } }
}

async function stillUsedBy(app: App, items: Listed[], entries: Entry[], found: Array<Mod | null>): Promise<(entry: Entry, item: Listed) => Listed[]> {
  if (!entries.some(({ by }) => by !== undefined)) return () => []
  const { needs } = await loadNeeds(app.api(), items)
  const files = new Set<string | null>(entries.flatMap(({ was }, i) => (was ? [] : (found[i]?.file ?? []))))
  return ({ by }, item) => items.filter((one) => one.enabled && one !== item && one.project?.id !== by && !files.has(asMod(one).file) && needs.get(one.version?.id ?? '')?.some(({ project, type }) => type === 'required' && has(item, project)))
}

async function planMods(app: App, instance: AppInstance, listed: Listed[]): Promise<Plan & Back<Step> & { rest: Entry[] }> {
  const items = withoutSearch(storedSearch(app, instance.id), listed).map((item) => (isFrozenByUs(app, instance.id, item) ? { ...item, locked: false } : item))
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
  const usedBy = await stillUsedBy(app, items, entries, found).catch(() => null)
  const isShared = entries.some(({ was }) => was?.file?.startsWith(RESOURCE_PACKS)) && (await sharesWithOthers(app, instance, 'resource_packs'))
  for (const [i, entry] of entries.entries()) {
    const mod = found[i] ?? null
    const { was } = entry
    const name = (was ?? mod ?? entry.now)?.name ?? ''
    if (stateOf(entry, mod) === 'users') {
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
    const step = (act: Do): Step => ({ do: act, name, file: item?.file_path ?? null, from: mod?.version ?? null, to: was?.version ?? null, ...(item && { item }), ...(was?.project && { project: was.project }) })
    const get = async (act: 'add' | 'update'): Promise<Step | string> => {
      if (!was?.versionId) return 'It was not from Modrinth, so only the user can bring it back.'
      if (!versions) return NO_ANSWER
      const lost = lostWhy(version, was.hash)
      if (lost) return `${lost}, so only the user can bring it back.`
      if (!mod && isShared && was.file?.startsWith(RESOURCE_PACKS)) return SHARED_PACKS
      const place = `${(was.file ?? mod?.file ?? 'mods/').split('/')[0]}/${mainFile(version)?.filename}`
      const other = was.file && otherName(version, was.file)
      return (await takenWhy(names, place, mod?.file)) ?? { ...step(act), ...(version && { version }), place, ...(other && { because: `Its file had another name before, now it is ${other}.` }) }
    }
    const acts: Array<Step | string> = []
    if (!was) acts.push(step('remove'))
    else if (!mod) acts.push(await get('add'))
    else {
      if (!isSameContent(mod, was)) acts.push(await get('update'))
      if (mod.enabled !== was.enabled) acts.push(step(was.enabled ? 'on' : 'off'))
    }
    for (const act of acts) {
      const why = typeof act === 'string' ? act : item && lockedWhy(instance, item, act.do)
      if (typeof act === 'string' || why) blocked.push({ name, why: why ?? '' })
      else steps.push(act)
    }
  }
  return { steps, blocked, users, rest }
}

const isSetting = (key: string): key is keyof Settings => key === 'name' || key === 'memory' || key === 'version'
const NAMES: Record<keyof Settings, string> = { name: 'Name', memory: 'Memory', version: VERSION }

function readValue(app: App, instance: AppInstance, key: string): Promise<unknown> | unknown {
  if (isSetting(key)) return settingsOf(instance)[key]
  if (key === 'pack') return packVersion(instance)
  if (key.startsWith(FROZEN)) return readItems(app, instance).then((items) => readFrozen(app, instance.id, items, key.slice(FROZEN.length)))
  return key.startsWith(PACK) ? readPackMark(app, instance.id, key.slice(PACK.length)) : readText(app, instance.id, key.slice(FILE.length), MOST_KEPT)
}

function putValue(app: App, instance: AppInstance, { key, now, was }: ValueStep, args: Args): Promise<unknown> {
  if (isSetting(key)) return changeSetting(app, instance, key, was as Settings[typeof key], args)
  if (key.startsWith(FROZEN)) return changeFrozen(app, instance, key.slice(FROZEN.length), isLockedIn(was))
  if (key === GAME_OPTIONS) {
    return app.alone(OPTIONS_QUEUE, async () => {
      const late = (await planOptions(app, instance)).steps[0]
      if (!late || mark(late.now) !== mark(now)) throw new Refusal('REFUSED', USERS)
      if (late.isWhole) await changeText(app, instance, OPTIONS, late.now as string | null, late.was as string | null, args)
      else if (late.was !== null) await changeOptions(app, instance, late.now as string | null, late.was as string, args)
      else {
        ensureInTime(args)
        await app.call('removeFile', { instanceId: instance.id, path: OPTIONS, recursive: false })
        writeValues(app, instance, Object.fromEntries(Object.entries(valuesOf(app, instance.id)).filter(([name]) => !name.startsWith(OPTION))))
      }
    })
  }
  return key.startsWith(PACK) ? removePack(app, instance, key.slice(PACK.length), now as string) : changeText(app, instance, key.slice(FILE.length), now as string | null, was as string | null, args)
}

const labelOf = (key: string): string => (isSetting(key) ? NAMES[key] : key === 'pack' ? PACK_VERSION : key.startsWith(OPTION) ? `${OPTIONS}: ${key.slice(OPTION.length)}` : key.slice(key.indexOf(':') + 1))

function describe(key: string, now: unknown, was: unknown): Change {
  if (key === 'pack') return { do: 'edit', name: PACK_VERSION, file: null, from: String(now), to: String(was), because: 'The app copies the whole instance first.' }
  if (key.startsWith(FROZEN)) return { do: isLockedIn(was) ? 'freeze' : 'unfreeze', name: labelOf(key), file: labelOf(key), from: null, to: null }
  if (!isSetting(key)) {
    const file = key.slice(FILE.length)
    return { do: was === null ? 'remove' : now === null ? 'add' : 'edit', name: file, file, from: null, to: null }
  }
  const text = (value: unknown) => (value === null ? 'the default of the app' : typeof value === 'object' ? Object.values(value as object).filter(Boolean).join(' ') : String(value))
  return { do: 'edit', name: NAMES[key], file: null, from: mark(now) === mark(was) ? null : text(now), to: text(was) }
}

const isVersion = (key: string) => key === 'version' || key === 'pack'
const isFreeze = ({ key }: ValueStep) => key.startsWith(FROZEN)

const isUnfinished = async (app: App, key: string, value: Value): Promise<boolean> =>
  isVersion(key) && value.job !== undefined && isReturn(value) && !(value.job && (await findJob(app, value.job))?.status === 'succeeded')

async function planOptions(app: App, instance: AppInstance): Promise<Back<ValueStep>> {
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [] }
  const values = valuesOf(app, instance.id)
  const own = Object.entries(values).filter(([key]) => key.startsWith(OPTION))
  const whole = values[GAME_OPTIONS]
  if (!own.length && !whole) return plan
  const now = await readText(app, instance.id, OPTIONS, MOST_KEPT)
  const isShared = (await sharingOptions(app, instance)).length > 0
  let text = now
  if (whole) {
    const state = stateOfValue(GAME_OPTIONS, whole, now)
    if (state === 'back') writeValues(app, instance, settleValue(values, GAME_OPTIONS, now))
    else if (state === 'users' || isShared) plan.users.push({ name: OPTIONS, why: state === 'users' ? USERS : SHARED_SINCE })
    else {
      text = whole.was as string | null
      plan.steps.push({ key: GAME_OPTIONS, now, was: text, change: describe(GAME_OPTIONS, now, text), isWhole: true })
    }
  }
  const lines = linesOf(text)
  const wanted = new Map<string, string | null>()
  for (const [key, value] of own) {
    const name = key.slice(OPTION.length)
    const current = lines.get(name) ?? null
    const state = stateOfValue(key, value, current)
    if (state === 'back') writeValues(app, instance, settleValue(valuesOf(app, instance.id), key, current))
    else if (state === 'users') plan.users.push({ name: labelOf(key), why: USERS })
    else if (value.was === null && isShared) plan.users.push({ name: labelOf(key), why: NO_VALUE_BEFORE })
    else wanted.set(name, value.was as string | null)
  }
  if (!wanted.size) return plan
  const next = setLines(text ?? '', wanted)
  const was = !isShared && isEmpty(next) ? null : next
  plan.steps.push({ key: GAME_OPTIONS, now: text, was, change: describe(GAME_OPTIONS, text, was) })
  return plan
}

async function planValues(app: App, instance: AppInstance): Promise<Back<ValueStep>> {
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [] }
  await settleFiles(app, instance)
  const isInstalling = Object.values(valuesOf(app, instance.id)).some(({ job }) => job !== undefined) && (await installingIds(app)).has(instance.id)
  for (const [key, value] of Object.entries(valuesOf(app, instance.id))) {
    if (key.startsWith(OPTION) || key === GAME_OPTIONS) continue
    const name = labelOf(key)
    try {
      if (isInstalling && value.job !== undefined) throw new Refusal('NOT_READY', INSTALLING)
      const now = await readValue(app, instance, key)
      const seen = stateOfValue(key, value, now)
      const state = seen === 'back' && (await isUnfinished(app, key, value)) ? 'ours' : seen
      if (state === 'back') writeValues(app, instance, settleValue(valuesOf(app, instance.id), key, now))
      if (state === 'users') plan.users.push({ name, why: USERS })
      if (state === 'ours') plan.steps.push({ key, now, was: value.was, change: describe(key, now, value.was) })
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code === 'REFUSED') plan.users.push({ name, why: message })
      else plan.blocked.push({ name, why: message })
    }
  }
  const options = await planOptions(app, instance).catch((e): Back<ValueStep> => ({ steps: [], blocked: [{ name: OPTIONS, why: refusalOf(e).message }], users: [] }))
  return { steps: [...plan.steps, ...options.steps], blocked: [...plan.blocked, ...options.blocked], users: [...plan.users, ...options.users] }
}

function endOfSearch(app: App, id: string, items: Listed[]): Back<Change> {
  const search = storedSearch(app, id)
  if (!search) return { steps: [], blocked: [], users: [] }
  const { on } = switches({ ...search, back: search.back ?? [] }, items)
  if (search.by !== 'ai') return { steps: [], blocked: search.back && !on.length ? [] : [{ name: 'Crash finder', why: USERS_SEARCH }], users: [] }
  if (search.back && !on.length) return { steps: [], blocked: [], users: [] }
  return { steps: [{ do: 'edit', name: 'bisect_crash', file: null, from: null, to: null, because: `The search ends.${on.length ? ` On again: ${listNames(on)}.` : ''}` }], blocked: [], users: [] }
}

async function planBack(app: App, copies: Copies, instance: AppInstance) {
  const items = await readItems(app, instance)
  const search = endOfSearch(app, instance.id, items)
  const values = await planValues(app, instance)
  const mods = await planMods(app, instance, items)
  const pack = instance.install_stage === 'installed' ? values.steps.find(({ key }) => key === 'pack')?.change : undefined
  if (pack) {
    try {
      const shared = await copies.ensureCopyable(instance)
      if (shared.length) pack.because = `${pack.because} Not put back, because the app shares it between instances: ${shared.join(', ')}.`
    } catch (e) {
      return { changes: search.steps, blocked: [...search.blocked, { name: PACK_VERSION, why: refusalOf(e).message }], users: [] }
    }
  }
  return {
    changes: [...search.steps, ...values.steps.filter(({ key }) => isVersion(key)).map(({ change }) => change), ...mods.steps.map(show), ...values.steps.filter(({ key }) => !isVersion(key)).map(({ change }) => change)],
    blocked: [...search.blocked, ...values.blocked, ...mods.blocked],
    users: [...values.users, ...mods.users],
  }
}

async function goBack(app: App, copies: Copies, instance: AppInstance, args: Args) {
  const { id } = instance
  const made: Change[] = []
  const blocked: Blocked[] = []
  const late: Blocked[] = []
  const answer = (users: Blocked[] = []) => ({ failed: blocked, answer: { changes: made, blocked: [...blocked, ...late, ...users], applied: made.length > 0 } })
  const whyOf = (e: unknown) => {
    const { code, message } = refusalOf(e)
    return code === 'LOST' ? NOT_YET : message
  }
  const carry = async (step: ValueStep) => {
    try {
      await ensureClosed(app, instance)
      if (markOf(step.key, step.now) !== markOf(step.key, await readValue(app, instance, step.key))) throw new Refusal('REFUSED', USERS)
      ensureInTime(args)
      await putValue(app, instance, step, args)
      made.push(step.change)
    } catch (e) {
      const list = refusalOf(e).code === 'REFUSED' ? late : blocked
      list.push({ name: step.change.name, why: whyOf(e) })
    }
  }

  const search = endOfSearch(app, id, await readItems(app, instance))
  try {
    await endSearch(app, instance, args)
  } catch (e) {
    if (refusalOf(e).code !== 'LOST') throw e
    blocked.push({ name: 'bisect_crash', why: NOT_YET })
    return answer()
  }
  made.push(...search.steps)
  for (const version of (await planValues(app, instance)).steps.filter(({ key }) => isVersion(key))) {
    let started: Job
    try {
      if (version.key === 'pack' && instance.install_stage === 'installed') {
        const copy = await copies.saveBefore(instance, args)
        if (!copy.isDone) return { failed: blocked, answer: { ...stillCopying(copy.name), changes: made } }
      }
      await ensureClosed(app, instance)
      if (version.key === 'version') await setVersion(app, instance, version.was as Settings['version'], args)
      started = version.key === 'pack' ? await changePack(app, instance, String(version.was), args) : await installVersion(app, instance)
    } catch (e) {
      blocked.push({ name: version.change.name, why: whyOf(e) })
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
  for (const step of (await planValues(app, now)).steps.filter(isFreeze)) await carry(step)
  let mods = await planMods(app, now, await readItems(app, now))
  let failed: Blocked[] = []
  for (let pass = 0, before = ''; pass < PASSES && mods.steps.length && before !== JSON.stringify(mods.steps); pass++) {
    before = JSON.stringify(mods.steps)
    const done = await carryOut(app, now, mods, true, args)
    made.push(...done.made)
    failed = done.failed
    mods = await planMods(app, now, await readItems(app, now))
    if (done.stopped) break
  }
  const left = new Set(mods.steps.map(({ name }) => name))
  const told = [...mods.blocked, ...failed.filter(({ name }) => left.has(name) && !mods.blocked.some((one) => one.name === name))]
  blocked.push(...told, ...[...left].filter((name) => !told.some((one) => one.name === name)).map((name) => ({ name, why: NOT_YET })))
  const values = await planValues(app, now)
  blocked.push(...values.blocked)
  const isOpen = await ensureClosed(app, now).then(() => null, refusalOf)
  if (isOpen) {
    blocked.push(...values.steps.map(({ change }) => ({ name: change.name, why: isOpen.message })))
    return answer([...values.users, ...mods.users])
  }
  for (const step of values.steps) {
    if (isVersion(step.key)) blocked.push({ name: step.change.name, why: NOT_YET })
    else await carry(step)
  }

  const end = await readInstance(app, { id })
  write(app, end, mods.rest)
  const users = new Set([...values.users, ...late].map(({ name }) => name))
  writeValues(app, end, Object.fromEntries(Object.entries(valuesOf(app, id)).filter(([key]) => !users.has(labelOf(key)))))
  return answer([...values.users, ...mods.users])
}

export async function putBack(app: App, copies: Copies, id: string): Promise<void> {
  await app.alone(id, async () => {
    const instance = await readInstance(app, { id }).catch((e) => {
      if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
      throw e
    })
    if (!instance) return forget(app, id)
    await holdMods(app, instance, async () => {
      await ensureIdle(app, instance)
      const [failed] = (await goBack(app, copies, instance, { until: Infinity })).failed
      if (failed) throw new Refusal('APP_ERROR', `${failed.name}: ${failed.why}`)
    })
  })
}

export const backHands = (app: App, copies: Copies): Record<string, Hand> => ({
  async back(args) {
    const id = textOf(args, 'id')
    const copying = args.apply === true ? await copies.awaitCopyOf(id, args) : null
    if (copying) return stillCopying(copying)
    const { instance, plan: { changes, blocked, users } } = await app.alone(id, async () => {
      const instance = await readInstance(app, args)
      return { instance, plan: await planBack(looking(app), copies, instance) }
    })
    if (args.apply !== true || (!changes.length && !users.length)) return { changes, blocked: [...blocked, ...users], applied: false }
    await ensureIdle(app, instance)
    await app.consent.allow(instance, args)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await readInstance(app, args)
        await ensureIdle(app, now)
        return (await goBack(app, copies, now, args)).answer
      })
    })
  },
})
