import type { Version } from '../modules/shared/content.ts'
import { withoutSearch } from '../modules/shared/crash-search.ts'
import { Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, storedSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { changeOptions, changeText, FILE, MOST_KEPT, OPTIONS_QUEUE, PACK, packSize, readText, removePack, settleFiles } from './files.ts'
import { ensureClosed, ensureIdle, ensureInTime, holdMods, lockedWhy, sharingOptions, type Do } from './guards.ts'
import { changeFrozen, FROZEN, isFrozenByUs, readFrozen } from './freeze.ts'
import { packVersion, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import { findJob, untilDone, type Job } from './jobs.ts'
import { asMod, entriesOf, forget, isReturn, isSame, locate, mark, OPTION, settle, settleValue, stateOf, stateOfValue, valuesOf, write, writeValues, type Value } from './kept.ts'
import { carryOut, show, USERS, type Change } from './mods.ts'
import { isEmpty, linesOf, OPTIONS, setLines } from './options.ts'
import type { Blocked, Plan, Step } from './plan.ts'
import { changePack, changeSetting, installVersion, PACK_VERSION, setVersion, settingsOf, VERSION, type Settings } from './setup.ts'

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
}

const PASSES = 3
const DOOR_WAIT_MS = 60 * 1000
const GAME_OPTIONS = FILE + OPTIONS
const NO_VALUE_BEFORE = 'The app shares this setting between instances, and what it was before is not known, because the game had not written it yet. Only the user can set it again, in the game.'
const NOT_YET = 'It is not back yet. Call this again.'

function planMods(app: App, instance: AppInstance, listed: Listed[]): Plan & Back<Step> {
  const items = withoutSearch(storedSearch(app, instance.id), listed).map((item) => (isFrozenByUs(app, instance.id, item) ? { ...item, locked: false } : item))
  const mods = items.map(asMod)
  const entries = settle(entriesOf(app, instance.id), mods)
  const steps: Step[] = []
  const blocked: Blocked[] = []
  const users: Blocked[] = []
  for (const [i, mod] of locate(entries, mods).entries()) {
    const entry = entries[i]
    if (!entry) continue
    const { was } = entry
    const name = (was ?? mod ?? entry.now)?.name ?? ''
    if (stateOf(entry, mod) === 'users') {
      users.push({ name, why: USERS })
      continue
    }
    const item = mod ? items[mods.indexOf(mod)] : undefined
    const step = (act: Do): Step => ({ do: act, name, file: item?.file_path ?? null, from: mod?.version ?? null, to: was?.version ?? null, ...(item && { item }), ...(was?.versionId && { version: { id: was.versionId } as Version }), ...(was?.project && { project: was.project }) })
    const acts: Step[] = []
    if (!was) acts.push(step('remove'))
    else if (!mod) acts.push(step('add'))
    else {
      if (!isSame({ ...mod, enabled: was.enabled }, was)) acts.push(step('update'))
      if (mod.enabled !== was.enabled) acts.push(step(was.enabled ? 'on' : 'off'))
    }
    for (const act of acts) {
      const why = item ? lockedWhy(instance, item, act.do) : act.version ? null : 'It was not from Modrinth, so only the user can bring it back.'
      if (why) blocked.push({ name, why })
      else steps.push(act)
    }
  }
  return { steps, blocked, users, needed: new Set() }
}

const isSetting = (key: string): key is keyof Settings => key === 'name' || key === 'memory' || key === 'version'
const NAMES: Record<keyof Settings, string> = { name: 'Name', memory: 'Memory', version: VERSION }

function readValue(app: App, instance: AppInstance, key: string): Promise<unknown> | unknown {
  if (isSetting(key)) return settingsOf(instance)[key]
  if (key === 'pack') return packVersion(instance)
  if (key.startsWith(FROZEN)) return readItems(app, instance).then((items) => readFrozen(items, key.slice(FROZEN.length)))
  return key.startsWith(PACK) ? packSize(app, instance.id, key.slice(PACK.length)) : readText(app, instance.id, key.slice(FILE.length), MOST_KEPT)
}

function putValue(app: App, instance: AppInstance, { key, now, was }: ValueStep): Promise<unknown> {
  if (isSetting(key)) return changeSetting(app, instance, key, was as Settings[typeof key])
  if (key.startsWith(FROZEN)) return changeFrozen(app, instance, key.slice(FROZEN.length), was as boolean)
  if (key === GAME_OPTIONS) {
    return app.alone(OPTIONS_QUEUE, async () => {
      for (const late of (await planOptions(app, instance)).steps) await changeOptions(app, instance, late.now as string | null, late.was as string | null)
    })
  }
  return key.startsWith(PACK) ? removePack(app, instance, key.slice(PACK.length), now as number) : changeText(app, instance, key.slice(FILE.length), now as string | null, was as string | null)
}

const labelOf = (key: string): string => (isSetting(key) ? NAMES[key] : key === 'pack' ? PACK_VERSION : key.startsWith(OPTION) ? `${OPTIONS}: ${key.slice(OPTION.length)}` : key.slice(key.indexOf(':') + 1))

function describe(key: string, now: unknown, was: unknown): Change {
  if (key === 'pack') return { do: 'edit', name: PACK_VERSION, file: null, from: String(now), to: String(was) }
  if (key.startsWith(FROZEN)) return { do: was ? 'freeze' : 'unfreeze', name: labelOf(key), file: labelOf(key), from: null, to: null }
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
  const own = Object.entries(valuesOf(app, instance.id)).filter(([key]) => key.startsWith(OPTION))
  if (!own.length) return plan
  const now = await readText(app, instance.id, OPTIONS, MOST_KEPT)
  const isShared = (await sharingOptions(app, instance)).length > 0
  const lines = linesOf(now)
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
  const text = setLines(now ?? '', wanted)
  const was = isEmpty(text) ? null : text
  plan.steps.push({ key: GAME_OPTIONS, now, was, change: describe(GAME_OPTIONS, now, was) })
  return plan
}

async function planValues(app: App, instance: AppInstance): Promise<Back<ValueStep>> {
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [] }
  await settleFiles(app, instance)
  for (const [key, value] of Object.entries(valuesOf(app, instance.id))) {
    if (key.startsWith(OPTION)) continue
    const name = labelOf(key)
    try {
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

async function planBack(app: App, instance: AppInstance) {
  const [values, mods] = [await planValues(app, instance), planMods(app, instance, await readItems(app, instance))]
  return {
    changes: [...values.steps.filter(({ key }) => isVersion(key)).map(({ change }) => change), ...mods.steps.map(show), ...values.steps.filter(({ key }) => !isVersion(key)).map(({ change }) => change)],
    blocked: [...values.blocked, ...mods.blocked],
    users: [...values.users, ...mods.users],
  }
}

async function goBack(app: App, instance: AppInstance, wait: number) {
  const { id } = instance
  const made: Change[] = []
  const blocked: Blocked[] = []
  const answer = (users: Blocked[] = []) => ({ failed: blocked, answer: { changes: made, blocked: [...blocked, ...users], applied: made.length > 0 } })
  const carry = async (step: ValueStep) => {
    try {
      await ensureClosed(app, instance)
      await putValue(app, instance, step)
      made.push(step.change)
      return true
    } catch (e) {
      blocked.push({ name: step.change.name, why: refusalOf(e).message })
      return false
    }
  }

  await endSearch(app, instance)
  for (const version of (await planValues(app, instance)).steps.filter(({ key }) => isVersion(key))) {
    let started: Job
    try {
      await ensureClosed(app, instance)
      if (version.key === 'version') await setVersion(app, instance, version.was as Settings['version'])
      started = version.key === 'pack' ? await changePack(app, instance, String(version.was)) : await installVersion(app, instance)
    } catch (e) {
      blocked.push({ name: version.change.name, why: refusalOf(e).message })
      return answer()
    }
    const job = await untilDone(app, started, wait)
    if (job.state !== 'failed') made.push(version.change)
    if (job.state !== 'ready') {
      blocked.push({ name: version.change.name, why: job.state === 'failed' ? `The app could not install it: ${job.why ?? ''} Nothing else was put back. Call this again to try once more.` : `The app is still installing it (${job.step ?? ''}). Everything else follows when you call this again after that.` })
      return answer()
    }
  }

  const now = await readInstance(app, { id })
  for (const step of (await planValues(app, now)).steps.filter(isFreeze)) await carry(step)
  let mods = planMods(app, now, await readItems(app, now))
  let left = mods.blocked
  for (let pass = 0; pass < PASSES && mods.steps.length; pass++) {
    const done = await carryOut(app, now, mods, true)
    made.push(...done.made)
    mods = planMods(app, now, await readItems(app, now))
    left = mods.steps.length ? done.failed : mods.blocked
    if (done.stopped) break
  }
  blocked.push(...left)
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
  const listed = (await readItems(app, end)).map(asMod)
  const entries = settle(entriesOf(app, id), listed)
  const found = locate(entries, listed)
  write(app, end, entries.filter((entry, i) => stateOf(entry, found[i] ?? null) !== 'users'))
  const users = new Set(values.users.map(({ name }) => name))
  writeValues(app, end, Object.fromEntries(Object.entries(valuesOf(app, id)).filter(([key]) => !users.has(labelOf(key)))))
  return answer([...values.users, ...mods.users])
}

export async function putBack(app: App, id: string): Promise<void> {
  await app.alone(id, async () => {
    const instance = await readInstance(app, { id }).catch((e) => {
      if (e instanceof Refusal && e.code === 'NOT_FOUND') return null
      throw e
    })
    if (!instance) return forget(app, id)
    await holdMods(app, instance, async () => {
      await ensureIdle(app, instance)
      const [failed] = (await goBack(app, instance, Infinity)).failed
      if (failed) throw new Refusal('APP_ERROR', `${failed.name}: ${failed.why}`)
    })
  })
}

export const backHands = (app: App): Record<string, Hand> => ({
  async back(args) {
    const id = textOf(args, 'id')
    const { instance, plan: { changes, blocked, users } } = await app.alone(id, async () => {
      const instance = await readInstance(app, args)
      return { instance, plan: await planBack(app, instance) }
    })
    if (args.apply !== true || (!changes.length && !users.length)) return { changes, blocked: [...blocked, ...users], applied: false }
    await ensureIdle(app, instance)
    await app.consent.allow(instance)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const now = await readInstance(app, args)
        await ensureIdle(app, now)
        return (await goBack(app, now, DOOR_WAIT_MS)).answer
      })
    })
  },
})
