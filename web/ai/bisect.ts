import { allOff, allOn, answer, asSearch, begin, changes, dependents, find, FINDER, missing, roundsOf, searchKey, switched, type Search } from '../modules/shared/crash-search.ts'
import { loadNeeds } from '../modules/shared/needs.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { keep, readStored, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { ensureStill } from './files.ts'
import { ensureFree, ensureInTime, holdMods, lockedWhy, STOPS, tellFinder, toggle } from './guards.ts'
import { nameOf, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'
import type { AppFile } from './logs.ts'

const LEAST = 2
const PLACE_LIMIT = 2000

export const storedSearch = (app: App, id: string): Search | null => asSearch(readStored<Search>(app.store, FINDER, searchKey(id)))

const isSet = (search: Search, items: Listed[]) => {
  const { on, off } = changes(search, items)
  return !on.length && !off.length
}
const isBack = (search: Search, items: Listed[]) => !!search.back && isSet(search, items)
const stillOff = (search: Search, items: Listed[]) => changes({ ...search, back: [] }, items).on.map(nameOf)
const turnOf = ({ key, round }: Search) => `${key ?? ''}-${round}`

const usersOwn = () => new Refusal('REFUSED', 'The user has started a search with the crash finder in this instance. It has to be finished or stopped there, on the page of the instance.')

const NONE = { state: 'none', round: 0, rounds: 0, test: null, why: null, off: [], culprit: null, needed_by: [] }

function view(search: Search, items: Listed[]) {
  const { mods, on, round, end } = search
  const there = find(search, items)
  const title = (i: number) => mods[i]?.title ?? ''
  const found = end === 'found'
  return {
    state: !end ? 'searching' : found ? 'found' : 'nothing',
    round,
    rounds: end ? round : roundsOf(search),
    test: end ? null : search.check ?? (allOn(search) ? 'all_on' : allOff(search) ? 'all_off' : 'some_off'),
    why: end && !found ? end : null,
    off: mods.flatMap((mod, i) => (mod.on && !on.includes(i) && there.has(i) ? [mod.title] : [])),
    culprit: found ? search.suspects.map(title).join(', ') : null,
    needed_by: found ? dependents(search).filter((i) => there.has(i)).map(title) : [],
    changed: !!search.changed,
    place: search.place ?? null,
    turn: turnOf(search),
  }
}

function clear(app: App, id: string, search: Search): void {
  const key = searchKey(id)
  if (!keep(app.store, FINDER, key, null) && !keep(app.store, FINDER, key, { ...search, isDone: true })) throw new Refusal('APP_ERROR', 'All mods are back, but the end of the search cannot be saved. Try "stop" again before you change a mod.')
}

async function logMark(app: App, id: string): Promise<string> {
  const files = await app.call<AppFile[]>('files', { instanceId: id, path: 'logs' }).catch(() => [])
  const log = files.find(({ name }) => name === 'launcher_log.txt')
  return log ? `${log.modified} ${log.size ?? ''}` : ''
}

async function carryOut(app: App, instance: AppInstance, plan: Search, items: Listed[], args: Args): Promise<Search> {
  const search = plan.back ? plan : { ...plan, log: await logMark(app, instance.id) }
  await ensureStill(app, instance, args)
  const before = storedSearch(app, instance.id)
  if (!keep(app.store, FINDER, searchKey(instance.id), search)) {
    keep(app.store, FINDER, searchKey(instance.id), before)
    throw new Refusal('APP_ERROR', 'The search cannot be saved, so nothing was changed.')
  }
  tellFinder(app)
  const { on, off } = changes(search, items)
  for (const item of [...off, ...on]) {
    await toggle(app, instance, item, on.includes(item), args).catch((e) => {
      if (!search.back || STOPS.includes(refusalOf(e).code)) throw e
    })
  }
  if (!search.back) {
    keep(app.store, FINDER, searchKey(instance.id), switched(search))
    return search
  }
  if (!isBack(search, await readItems(app, instance))) throw new Refusal('APP_ERROR', 'Not every mod is back on. Try "stop" again.')
  clear(app, instance.id, search)
  return search
}

export async function endSearch(app: App, instance: AppInstance, args: Args): Promise<string[]> {
  const search = storedSearch(app, instance.id)
  if (!search) return []
  const items = await readItems(app, instance)
  if (search.by === 'ai') await carryOut(app, instance, { ...search, back: search.back ?? [] }, items, args)
  else if (!isBack(search, items)) throw usersOwn()
  return missing(search, items).map(({ title }) => title)
}

export async function ensureNotSearching(app: App, instance: AppInstance): Promise<void> {
  if (storedSearch(app, instance.id)) ensureNoSearch(app, instance, await readItems(app, instance))
}

export function ensureNoSearch(app: App, { id }: AppInstance, items: Listed[], starting = false): void {
  const search = storedSearch(app, id)
  if (!search) return
  if (isBack(search, items) && !(starting && search.by !== 'ai' && missing(search, items).length)) {
    if (search.by === 'ai') clear(app, id, search)
    return
  }
  throw search.by === 'ai' ? new Refusal('REFUSED', 'The search for the mod that crashes is not over. Stop it first, that puts all mods back.') : usersOwn()
}

function placeOf({ place }: Args): object | null {
  return place && typeof place === 'object' && JSON.stringify(place).length < PLACE_LIMIT ? place : null
}

async function ensureTested(app: App, id: string, search: Search, { turn }: Args): Promise<void> {
  const isOver = turn !== undefined && turn !== turnOf(search)
  const mark = isOver ? '' : await logMark(app, id)
  if (mark && mark !== search.log) return
  throw new Refusal('REFUSED', `${isOver ? 'This answer is for a round that is over' : 'The game has not run since the mods were switched for this round'}, so it was not counted. Now it is round ${search.round} of about ${roundsOf(search)}. Look with status, start the game, then say what happened.`)
}

async function start(app: App, instance: AppInstance, items: Listed[], args: Args): Promise<Search> {
  const all = items.filter((item) => item.project_type === 'mod')
  const mods = all.filter((item) => !lockedWhy(instance, item, 'off'))
  const staysOn = all.filter((item) => item.enabled && !mods.includes(item))
  const on = mods.filter((item) => item.enabled)
  if (on.length < LEAST) throw new Refusal('REFUSED', 'There are not enough mods turned on to search among them.')
  const { needs, has } = await loadNeeds(app.api(), [...on, ...staysOn])
  const files = (all: Listed[]) => all.map((item) => `${item.file_path} ${item.version?.id}`).sort().join()
  if (files(await readItems(app, instance)) !== files(items)) throw new Refusal('NOT_READY', 'The mods were changed just now. Nothing was turned off. Try again.')
  const search = begin(mods, (item, other) => (needs.get(item.version?.id ?? '') ?? []).some((need) => need.type === 'required' && has(other, need.project)), staysOn)
  if (search.end) throw new Refusal('REFUSED', 'Every mod that can be turned off is needed by one that has to stay on, so there is nothing to search among.')
  return { ...search, by: 'ai', key: Date.now(), place: placeOf(args) }
}

async function status(app: App, instance: AppInstance, search: Search | null) {
  if (!search) return NONE
  const items = await readItems(app, instance)
  if (isBack(search, items)) return NONE
  if (search.by !== 'ai') throw usersOwn()
  const now = view(search, items)
  if (!search.back && isSet(search, items)) return now
  return { ...now, state: search.back ? 'not_back' : 'unfinished', test: null, why: null, off: stillOff(search, items) }
}

export const bisectHands = (app: App): Record<string, Hand> => ({
  async bisect(args) {
    const act = textOf(args, 'do')
    const id = textOf(args, 'id')
    if (!['start', 'crashed', 'worked', 'stop', 'status'].includes(act)) throw new Refusal('BAD_REQUEST', `"${act}" is not start, crashed, worked, stop or status.`)
    const look = async () => {
      const instance = await readInstance(app, args)
      const search = storedSearch(app, id)
      const running = search && !search.back
      if (running && search.by !== 'ai') throw usersOwn()
      if (act === 'status') return { instance, search }
      if (act === 'start' && running && isSet(search, await readItems(app, instance))) throw new Refusal('REFUSED', 'A search is running already. Go on with crashed or worked, or stop it.')
      if (act !== 'start' && !search) throw new Refusal('NOT_FOUND', 'No search is running in this instance. The user may have stopped it.')
      if ((act === 'crashed' || act === 'worked') && (!running || search.end)) throw new Refusal('REFUSED', 'This search is over. Stop it, that puts all mods back.')
      if (act === 'stop' && search && search.by !== 'ai' && !isBack(search, await readItems(app, instance))) throw usersOwn()
      await ensureFree(app, instance)
      if (search && (act === 'crashed' || act === 'worked')) await ensureTested(app, id, search, args)
      return { instance, search }
    }
    const { instance, search: before } = await app.alone(id, look)
    if (act === 'status') return app.alone(id, () => status(app, instance, storedSearch(app, id)))
    await app.consent.allow(['content'], instance, args)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const { instance: fresh, search: now } = await look()
        if (act === 'stop') return { ...NONE, missing: await endSearch(app, fresh, args) }
        const items = await readItems(app, fresh)
        if (act === 'start') {
          if (now && !now.back) return view(await carryOut(app, fresh, now, items, args), items)
          ensureNoSearch(app, fresh, items, true)
          return view(await carryOut(app, fresh, await start(app, fresh, items, args), items, args), items)
        }
        if (!now || now.round !== before?.round) throw new Refusal('REFUSED', 'The search went on in the meantime. Look with status first.')
        if (!isSet(now, items)) {
          await carryOut(app, fresh, now, items, args)
          throw new Refusal('REFUSED', 'Not every mod was switched as this round needs it. Now they are. Start the game again, then say what happened.')
        }
        const next = answer({ ...now, place: placeOf(args) ?? now.place }, act === 'crashed', items)
        if (!next.end) return view(await carryOut(app, fresh, next, items, args), items)
        const back = await carryOut(app, fresh, { ...next, back: [] }, items, args).then(() => true, () => false)
        const left = await readItems(app, fresh)
        return { ...view(next, left), off: stillOff(next, left), back, missing: missing(next, left).map(({ title }) => title) }
      }).catch((e) => {
        if (refusalOf(e).code !== 'LOST') throw e
        return status(app, instance, storedSearch(app, id))
      })
    })
  },
})
