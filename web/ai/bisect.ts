import { allOff, allOn, answer, asSearch, begin, changes, dependents, FINDER, missing, roundsOf, searchKey, type Search } from '../modules/shared/crash-search.ts'
import { loadNeeds } from '../modules/shared/needs.ts'
import { Refusal, type Hand } from './api.ts'
import { keep, readStored, textOf, type App } from './app.ts'
import { ensureFree, ensureInTime, holdMods, lockedWhy, tellFinder, toggle } from './guards.ts'
import { nameOf, readInstance, readItems, type AppInstance, type Listed } from './instances.ts'

const LEAST = 2

export const storedSearch = (app: App, id: string): Search | null => asSearch(readStored<Search>(app.store, FINDER, searchKey(id)))

const isBack = (search: Search, items: Listed[]) => {
  const { on, off } = changes(search, items)
  return !!search.back && !on.length && !off.length
}

const usersOwn = () => new Refusal('REFUSED', 'The user has started a search with the crash finder in this instance. It has to be finished or stopped there, on the page of the instance.')

const NONE = { state: 'none', round: 0, rounds: 0, test: null, why: null, off: [], culprit: null, needs: [] }

function view(search: Search | null) {
  if (!search || search.back) return NONE
  const { mods, on, round, end } = search
  const title = (i: number) => mods[i]?.title ?? ''
  const found = end === 'found'
  return {
    state: !end ? 'searching' : found ? 'found' : 'nothing',
    round,
    rounds: end ? round : roundsOf(search),
    test: end ? null : allOn(search) ? 'all_on' : allOff(search) ? 'all_off' : 'some_off',
    why: end && !found ? end : null,
    off: mods.flatMap((mod, i) => (mod.on && !on.includes(i) ? [mod.title] : [])),
    culprit: found ? search.suspects.map(title).join(', ') : null,
    needs: found ? dependents(search).map(title) : [],
  }
}

async function carryOut(app: App, instance: AppInstance, search: Search, items: Listed[]): Promise<Search | null> {
  const before = storedSearch(app, instance.id)
  if (!keep(app.store, FINDER, searchKey(instance.id), search)) {
    keep(app.store, FINDER, searchKey(instance.id), before)
    throw new Refusal('APP_ERROR', 'The search cannot be saved, so nothing was changed.')
  }
  tellFinder(app)
  const { on, off } = changes(search, items)
  for (const item of off) await toggle(app, instance, item, false)
  for (const item of on) await toggle(app, instance, item, true)
  if (!search.back) return search
  if (!isBack(search, await readItems(app, instance))) throw new Refusal('APP_ERROR', 'Not every mod is back on. Try "stop" again.')
  keep(app.store, FINDER, searchKey(instance.id), null)
  return null
}

export async function endSearch(app: App, instance: AppInstance): Promise<string[]> {
  const search = storedSearch(app, instance.id)
  if (!search) return []
  const items = await readItems(app, instance)
  if (search.by === 'ai') await carryOut(app, instance, { ...search, back: search.back ?? [] }, items)
  else if (!isBack(search, items)) throw usersOwn()
  return missing(search, items).map(({ title }) => title)
}

export function ensureNoSearch(app: App, { id }: AppInstance, items: Listed[], starting = false): void {
  const search = storedSearch(app, id)
  if (!search) return
  if (isBack(search, items) && !(starting && search.by !== 'ai' && missing(search, items).length)) {
    if (search.by === 'ai') keep(app.store, FINDER, searchKey(id), null)
    return
  }
  throw search.by === 'ai' ? new Refusal('REFUSED', 'The search for the mod that crashes is not over. Stop it first, that puts all mods back.') : usersOwn()
}

async function start(app: App, instance: AppInstance, items: Listed[]): Promise<Search> {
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
  return { ...search, by: 'ai' }
}

async function status(app: App, instance: AppInstance, search: Search | null) {
  if (!search?.back) return view(search)
  const items = await readItems(app, instance)
  if (isBack(search, items)) return NONE
  if (search.by !== 'ai') throw usersOwn()
  return { ...view({ ...search, back: null }), state: 'not_back', test: null, why: null, off: changes(search, items).on.map(nameOf) }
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
      if (act === 'start' && running) throw new Refusal('REFUSED', 'A search is running already. Go on with crashed or worked, or stop it.')
      if (act !== 'start' && !search) throw new Refusal('NOT_FOUND', 'No search is running in this instance. The user may have stopped it.')
      if ((act === 'crashed' || act === 'worked') && (!running || search.end)) throw new Refusal('REFUSED', 'This search is over. Stop it, that puts all mods back.')
      await ensureFree(app, instance)
      return { instance, search }
    }
    const { instance, search: before } = await app.alone(id, look)
    if (act === 'status') return app.alone(id, () => status(app, instance, storedSearch(app, id)))
    await app.consent.allow(instance)
    return app.alone(id, () => {
      ensureInTime(args)
      return holdMods(app, instance, async () => {
        const { instance: fresh, search: now } = await look()
        if (act === 'stop') return { ...NONE, missing: await endSearch(app, fresh) }
        const items = await readItems(app, fresh)
        if (act === 'start') {
          ensureNoSearch(app, fresh, items, true)
          return view(await carryOut(app, fresh, await start(app, fresh, items), items))
        }
        if (!now || now.round !== before?.round) throw new Refusal('REFUSED', 'The search went on in the meantime. Look with status first.')
        const { on, off } = changes(now, items)
        if (on.length + off.length) {
          await carryOut(app, fresh, now, items)
          throw new Refusal('REFUSED', 'Not every mod was switched as this round needs it. Now they are. Start the game again, then say what happened.')
        }
        const next = answer(now, act === 'crashed', items)
        if (!next.end) return view(await carryOut(app, fresh, next, items))
        const back = await carryOut(app, fresh, { ...next, back: [] }, items).then(() => true, () => false)
        return { ...view(next), back, missing: missing(next, items).map(({ title }) => title) }
      })
    })
  },
})
