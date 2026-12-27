import { allOff, allOn, answer, asSearch, begin, changes, dependents, FINDER, missing, roundsOf, searchKey, type Search } from '../modules/shared/crash-search.ts'
import { loadNeeds } from '../modules/shared/needs.ts'
import { Refusal, type Hand } from './api.ts'
import { keep, readStored, textOf, type App } from './app.ts'
import { ensureFree, holdMods, lockedWhy, tellFinder, toggle } from './guards.ts'
import { readInstance, readItems, type AppInstance, type Listed } from './instances.ts'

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
  const now = await readItems(app, instance)
  if (!isBack(search, now)) throw new Refusal('APP_ERROR', 'Not every mod is back on. Try "stop" again.')
  if (missing(search, now).length) return search
  keep(app.store, FINDER, searchKey(instance.id), null)
  return null
}

export async function endSearch(app: App, instance: AppInstance): Promise<void> {
  const search = storedSearch(app, instance.id)
  if (!search) return
  const items = await readItems(app, instance)
  if (isBack(search, items)) return
  if (search.by !== 'ai') throw usersOwn()
  await carryOut(app, instance, { ...search, back: search.back ?? [] }, items)
}

export function ensureNoSearch(app: App, { id }: AppInstance, items: Listed[], starting = false): void {
  const search = storedSearch(app, id)
  if (!search || (isBack(search, items) && !(starting && search.by !== 'ai' && missing(search, items).length))) return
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
  return { ...begin(mods, (item, other) => (needs.get(item.version?.id ?? '') ?? []).some((need) => need.type === 'required' && has(other, need.project)), staysOn), by: 'ai' }
}

export const bisectHands = (app: App): Record<string, Hand> => ({
  async bisect(args) {
    const act = textOf(args, 'do')
    if (!['start', 'crashed', 'worked', 'stop', 'status'].includes(act)) throw new Refusal('BAD_REQUEST', `"${act}" is not start, crashed, worked, stop or status.`)
    return app.alone(textOf(args, 'id'), async () => {
      const instance = await readInstance(app, args)
      const before = storedSearch(app, instance.id)
      const running = before && !before.back
      if (running && before.by !== 'ai') throw usersOwn()
      if (act === 'status') return view(before)
      if (act === 'start' && running) throw new Refusal('REFUSED', 'A search is running already. Go on with crashed or worked, or stop it.')
      if (act !== 'start' && !before) throw new Refusal('NOT_FOUND', 'No search is running in this instance. The user may have stopped it.')
      if ((act === 'crashed' || act === 'worked') && (!running || before.end)) throw new Refusal('REFUSED', 'This search is over. Stop it, that puts all mods back.')
      await ensureFree(app, instance)
      await app.consent.allow(instance)
      return holdMods(app, instance, async () => {
        const fresh = await readInstance(app, args)
        await ensureFree(app, fresh)
        if (act === 'stop') {
          await endSearch(app, fresh)
          return view(null)
        }
        const items = await readItems(app, fresh)
        if (act === 'start') {
          ensureNoSearch(app, fresh, items, true)
          return view(await carryOut(app, fresh, await start(app, fresh, items), items))
        }
        const now = storedSearch(app, fresh.id)
        if (!now || now.back || now.by !== 'ai') throw new Refusal('NOT_FOUND', 'The user has stopped the search.')
        const { on, off } = changes(now, items)
        if (on.length + off.length) {
          await carryOut(app, fresh, now, items)
          throw new Refusal('REFUSED', 'Not every mod was switched as this round needs it. Now they are. Start the game again, then say what happened.')
        }
        return view(await carryOut(app, fresh, answer(now, act === 'crashed', items), items))
      })
    })
  },
})
