import type { Version } from '../modules/shared/content.ts'
import { withoutSearch } from '../modules/shared/crash-search.ts'
import { Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { endSearch, storedSearch } from './bisect.ts'
import { refusalOf } from './commands.ts'
import { changeText, FILE, MOST_KEPT, PACK, packSize, readText, removePack } from './files.ts'
import { ensureIdle, holdMods, lockedWhy, type Do } from './guards.ts'
import { changeFrozen, FROZEN, isFrozenByUs, readFrozen } from './freeze.ts'
import { packVersion, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import { untilDone, type Job } from './jobs.ts'
import { asMod, entriesOf, forget, isSame, locate, settle, settleValue, stateOf, stateOfValue, valuesOf, write, writeValues } from './kept.ts'
import { carryOut, show, USERS, type Change } from './mods.ts'
import type { Blocked, Plan, Step } from './plan.ts'
import { changePack, changeSetting, install, PACK_VERSION, settingsOf, VERSION, type Settings } from './setup.ts'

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

function putValue(app: App, instance: AppInstance, { key, now, was }: ValueStep): Promise<void> {
  if (isSetting(key)) return changeSetting(app, instance, key, was as Settings[typeof key])
  if (key.startsWith(FROZEN)) return changeFrozen(app, instance, key.slice(FROZEN.length), was as boolean)
  return key.startsWith(PACK) ? removePack(app, instance, key.slice(PACK.length), now as number) : changeText(app, instance, key.slice(FILE.length), now as string | null, was as string | null)
}

const labelOf = (key: string): string => (isSetting(key) ? NAMES[key] : key === 'pack' ? PACK_VERSION : key.slice(key.indexOf(':') + 1))

function describe(key: string, now: unknown, was: unknown): Change {
  if (key === 'pack') return { do: 'edit', name: PACK_VERSION, file: null, from: String(now), to: String(was) }
  if (key.startsWith(FROZEN)) return { do: was ? 'freeze' : 'unfreeze', name: labelOf(key), file: labelOf(key), from: null, to: null }
  if (!isSetting(key)) {
    const file = key.slice(FILE.length)
    return { do: was === null ? 'remove' : now === null ? 'add' : 'edit', name: file, file, from: null, to: null }
  }
  const text = (value: unknown) => (value === null ? 'the default of the app' : typeof value === 'object' ? Object.values(value as object).filter(Boolean).join(' ') : String(value))
  return { do: 'edit', name: NAMES[key], file: null, from: text(now), to: text(was) }
}

async function planValues(app: App, instance: AppInstance): Promise<Back<ValueStep>> {
  const plan: Back<ValueStep> = { steps: [], blocked: [], users: [] }
  for (const [key, value] of Object.entries(valuesOf(app, instance.id))) {
    const name = labelOf(key)
    try {
      const now = await readValue(app, instance, key)
      const state = stateOfValue(value, now)
      if (state === 'users') plan.users.push({ name, why: USERS })
      if (state === 'ours') plan.steps.push({ key, now, was: value.was, change: describe(key, now, value.was) })
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code === 'REFUSED') plan.users.push({ name, why: message })
      else plan.blocked.push({ name, why: message })
    }
  }
  return plan
}

const isVersion = ({ key }: ValueStep) => key === 'version' || key === 'pack'
const isFreeze = ({ key }: ValueStep) => key.startsWith(FROZEN)

async function planBack(app: App, instance: AppInstance) {
  const [values, mods] = [await planValues(app, instance), planMods(app, instance, await readItems(app, instance))]
  return {
    changes: [...values.steps.filter(isVersion).map(({ change }) => change), ...mods.steps.map(show), ...values.steps.filter((step) => !isVersion(step)).map(({ change }) => change)],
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
      await putValue(app, instance, step)
      made.push(step.change)
      return true
    } catch (e) {
      blocked.push({ name: step.change.name, why: refusalOf(e).message })
      return false
    }
  }

  await endSearch(app, instance)
  const version = (await planValues(app, instance)).steps.find(isVersion)
  if (version) {
    let started: Job
    try {
      if (version.key === 'version') await putValue(app, instance, version)
      started = version.key === 'pack' ? await changePack(app, instance, String(version.was)) : await install(app, instance, false)
      made.push(version.change)
    } catch (e) {
      blocked.push({ name: version.change.name, why: refusalOf(e).message })
      return answer()
    }
    const job = await untilDone(app, started, wait)
    if (job.state !== 'ready') {
      blocked.push({ name: version.change.name, why: job.state === 'failed' ? `The app could not install it: ${job.why ?? ''}` : 'The app is still installing it. Everything else follows when you call this again after that.' })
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
  for (const step of values.steps) await carry(step)

  const end = await readInstance(app, { id })
  const listed = (await readItems(app, end)).map(asMod)
  const entries = settle(entriesOf(app, id), listed)
  const found = locate(entries, listed)
  write(app, end, entries.filter((entry, i) => stateOf(entry, found[i] ?? null) !== 'users'))
  const users = new Set(values.users.map(({ name }) => name))
  for (const key of Object.keys(valuesOf(app, id))) {
    const name = labelOf(key)
    const { [key]: _, ...others } = valuesOf(app, id)
    if (users.has(name)) writeValues(app, end, others)
    else if (!blocked.some((one) => one.name === name)) writeValues(app, end, settleValue(valuesOf(app, id), key, await readValue(app, end, key)))
  }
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
  back: async (args) => app.alone(textOf(args, 'id'), async () => {
    const instance = await readInstance(app, args)
    const { changes, blocked, users } = await planBack(app, instance)
    if (args.apply !== true || (!changes.length && !users.length)) return { changes, blocked: [...blocked, ...users], applied: false }
    await ensureIdle(app, instance)
    await app.consent.allow(instance)
    return holdMods(app, instance, async () => {
      const now = await readInstance(app, args)
      await ensureIdle(app, now)
      return (await goBack(app, now, DOOR_WAIT_MS)).answer
    })
  }),
})
