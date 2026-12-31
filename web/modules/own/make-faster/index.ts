import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { isOutage } from '../../../loader/src/public-api.ts'
import { forIntl, listed } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { aboveMessages, addingNow, emptyButton, fittingVersions, install, InstallFailed, kindsOf, takePlace, type Job } from '../../shared/add.ts'
import { contentPage, loaderName, loadersFor, loadVersions, onUpdates, type ContentManager, type Target, type Version } from '../../shared/content.ts'
import { isSearching } from '../../shared/crash-search.ts'
import { LOADER_APIS, loadNeeds } from '../../shared/needs.ts'
import { tool } from '../../shared/places.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { isIn, isVersion, readMod, type Inside } from './inside.ts'
import { mods as texts } from './mods.ts'
import { isBefore, isNamed, lookAt, neededStill, offersFor, pinsOf, stemOf, titleOf, type Installed, type Listed, type Offer } from './offers.ts'
import { strings } from './strings.ts'
import { planVideo, putBack, setLow, type Change, type PlayedInstance } from './video.ts'

interface Instance extends PlayedInstance {
  loader_version?: string | null
  link?: unknown
  install_stage?: string
  content_locked?: boolean
  quarantined?: boolean
  shared_instance?: { role?: string } | null
}

interface InstancePage {
  instance?: { value?: Instance }
  playing?: { value: unknown }
  loading?: { value: unknown }
  stopping?: { value: unknown }
}

interface Project {
  id: string
  title: string
  icon_url?: string | null
}

interface Added {
  id: string
  file: string
  versions: string[]
}

interface Result {
  added: Listed[]
  why?: string
  isSlow?: boolean
}

interface Kept {
  at: number
  mods: Added[]
  extras: Added[]
  strangers: string[]
  unsure?: string[]
  video?: Change[]
}

type State = 'ready' | 'waiting' | 'working' | 'done' | 'failed'

interface Row {
  element: HTMLElement
  box: HTMLInputElement
  offer: Offer | null
  video: string
  state: State
  usable: boolean
  draw(why?: string): void
}

interface View {
  reason: string
  whyNot(): string
  draw(): void
}

const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const REMOVE = 'plugin:instance|instance_remove_project'
const FILE = 'plugin:files|file_read'
const PROCESSES = 'plugin:process|process_get_by_instance_id'
const STATES = ['instance', 'playing', 'loading', 'stopping']
const MOST_BYTES = 8e6
const KEPT = 'kept.added'
const GAUGE: Shape[] = [['path', { d: 'm12 14 4-4M3.34 19a10 10 0 1 1 17.32 0' }]]
const SCREEN: Shape[] = [['path', { d: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 21h8M12 17v4' }]]

const report = { lastError: null as string | null, offered: 0, added: 0, takenBack: 0 }

const pathOf = (item: Listed) => item.file_path ?? item.id
const fileOf = (item: Listed) => pathOf(item).replace(/\.disabled$/, '')
const versionOf = (item: Listed) => item.version?.id ?? ''
const isLike = (item: Listed, { id, file }: Added) => (item.project ? item.project.id === id : stemOf(fileOf(item)) === stemOf(file))
const isOurs = (item: Listed, of: Added[]) => of.some(({ id, versions }) => item.project?.id === id && versions.includes(versionOf(item)))
const addedOf = (items: Listed[]): Added[] => items.flatMap((item) => (item.project ? [{ id: item.project.id, file: fileOf(item), versions: [versionOf(item)] }] : []))
const strangersOf = (items: Listed[]) => items.filter((item) => item.project_type === 'mod' && !item.project).map(fileOf)
const plainId = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')

function videoText(changes: Change[]): string {
  const distance = changes.find(({ id }) => id === 'render_distance')
  const values = { from: Number(distance?.before.value), to: Number(distance?.after.value) }
  if (!distance) return strings.videoShadows
  return changes.some(({ id }) => id === 'entity_shadows') ? strings.videoBoth(values) : strings.videoDistance(values)
}

type Look = (item: Listed) => Promise<Inside | null | undefined>

const lookInside = (api: ReadyApi, instance: string, loader: string): Look => async (item) => {
  if ((item.size ?? 0) > MOST_BYTES) return undefined
  try {
    return await readMod(Uint8Array.from(await api.appCommand<number[]>(FILE, { instanceId: instance, path: pathOf(item) })), loader)
  } catch (e) {
    report.lastError = message(e)
    return undefined
  }
}

async function whyBroken(look: Look, instance: Instance, { loader, gameVersion }: Target, fresh: Listed[], others: Listed[]): Promise<string | null> {
  const version = (instance.loader_version ?? '').replace(`${gameVersion}-`, '')
  for (const item of fresh) {
    const inside = await look(item)
    if (!inside) continue
    if (loader !== 'quilt' && isVersion(version) && inside.loader.length && !isIn(version, inside.loader)) {
      return strings.needsLoader({ loader: loader === 'fabric' ? 'Fabric Loader' : loaderName(loader), needed: /\d[\w.]*/.exec(inside.loader[0] ?? '')?.[0] ?? '', version })
    }
    for (const [id, ranges] of Object.entries(inside.breaks)) {
      for (const other of others.filter((entry) => entry.enabled && isNamed(entry, [plainId(id)]))) {
        const found = await look(other)
        if (found?.id === id && isVersion(found.version) && isIn(found.version, ranges)) return strings.clash({ mod: titleOf(other), version: found.version })
      }
    }
  }
  return null
}

async function usersByFile(look: Look, strangers: Listed[], ours: Listed[]): Promise<{ users: Map<Listed, Listed[]>; unclear: Listed[] }> {
  const users = new Map<Listed, Listed[]>()
  const wanted: Array<[Listed, string[]]> = []
  for (const stranger of strangers) {
    const inside = await look(stranger)
    if (inside === undefined) return { users, unclear: ours }
    wanted.push([stranger, inside?.needs ?? []])
  }
  const unclear: Listed[] = []
  for (const item of wanted.some(([, needs]) => needs.length) ? ours : []) {
    const ids = (await look(item))?.ids
    const isApi = LOADER_APIS.includes(item.project?.id ?? '')
    if (ids) users.set(item, wanted.flatMap(([stranger, needs]) => (needs.some((need) => ids.includes(need) || (isApi && /^fabric(-|$)/.test(need))) ? [stranger] : [])))
    else unclear.push(item)
  }
  return { users, unclear }
}

const content: StrategyHooks = {
  ready(api) {
    let view: View | null = null
    let alive = true
    let last: Promise<unknown> = Promise.resolve()
    const inTurn = (job: () => Promise<void>): Promise<void> => {
      const mine = last.then(job)
      last = mine.catch(() => {})
      return mine
    }
    api.onDispose(() => {
      alive = false
    })
    let own: InstancePage | undefined
    let seen: unknown = null
    const awaited = new Set<string>()
    let release = () => {}
    const page = contentPage(api, {
      arrive(manager) {
        const found = api.componentProvide<InstancePage>('modrinth:InstancePageContext')
        const lost = STATES.filter((field) => !found || !(field in found))
        own = lost.length ? undefined : found
        if (lost.length) api.report(`the page of the instance does not tell ${lost.join(', ')} any more`)
        const id = manager.persistKey
        if (id) release = onUpdates(manager, (selections) => follow(id, manager.items.value, selections))
      },
      leave() {
        own = undefined
        seen = null
        release()
      },
    })

    const everything = (): Record<string, Kept> => {
      const kept = api.stored<Record<string, Kept>>(KEPT)
      return kept && typeof kept === 'object' ? kept : {}
    }
    const keptOf = (id: string): Kept | null => {
      const kept = everything()[id]
      const isWhole = [kept?.mods, kept?.extras, kept?.strangers].every(Array.isArray) && [...(kept as Kept).mods, ...(kept as Kept).extras].every((entry) => Array.isArray(entry?.versions))
      return isWhole ? (kept as Kept) : null
    }
    const change = (id: string, to: (kept: Kept) => Partial<Kept>, all: Listed[] = []) => {
      const kept = keptOf(id) ?? { at: Date.now(), mods: [], extras: [], strangers: strangersOf(all) }
      const next = { ...kept, ...to(kept) }
      if (JSON.stringify(next) !== JSON.stringify(kept)) keep(id, next)
    }
    const eachMod = (to: (entry: Added) => Added[]) => ({ mods, extras }: Kept) => ({ mods: mods.flatMap(to), extras: extras.flatMap(to) })
    const follow = (id: string, items: Listed[], selections: Array<{ id: string; version: { id: string } }>) => {
      for (const { id: item, version } of selections) {
        const old = items.find((entry) => entry.id === item)
        if (old) change(id, eachMod((entry) => [isOurs(old, [entry]) && !entry.versions.includes(version.id) ? { ...entry, versions: [...entry.versions, version.id] } : entry]))
      }
    }
    const forgetGone = () => {
      const id = page.manager()?.persistKey
      const items = id && api.contentQuery<{ contentItems?: Listed[] | null }>(['instances', 'content', id])?.contentItems
      if (!id || !Array.isArray(items) || items === seen) return
      seen = items
      change(id, eachMod((entry) => {
        const isThere = items.some((item) => isLike(item, entry))
        if (isThere) awaited.delete(entry.id)
        return isThere || awaited.has(entry.id) ? [entry] : []
      }))
    }
    const keep = (id: string, kept: Kept) => {
      const instances = api.contentQuery<Array<{ id: string }>>(['instances', 'list'])
      const known = Array.isArray(instances) && instances.length ? new Set(instances.map((instance) => instance.id)) : null
      const isEmpty = !(kept.mods.length || kept.extras.length || kept.unsure?.length || kept.video?.length)
      const rest = Object.entries(everything()).filter(([other]) => other !== id && (!known || known.has(other)))
      const next = [...rest, ...(isEmpty ? [] : [[id, kept] as const])]
      api.store(KEPT, next.length ? Object.fromEntries(next) : null)
    }

    const show = () => {
      const manager = page.manager()
      const game = own
      const first = game?.instance?.value
      if (!manager || !first?.id) return
      const id = first.id
      const now = (): Instance => game?.instance?.value ?? first
      const target: Target = manager.target.value
      const runs = `${loaderName(target.loader)} ${target.gameVersion}`
      const isPack = (manager.managed?.value as { card?: { kind?: string } } | null | undefined)?.card?.kind === 'modpack'

      const isMember = first.shared_instance?.role === 'member'
      const look = lookInside(api, id, target.loader)

      let rows: Row[] = []
      let phase: 'looking' | 'ready' | 'working' | 'done' = 'looking'
      let offline = false
      let said = ''
      let turn = 0
      let doubtful: string[] = []

      const read = async (): Promise<{ added: Listed[]; all: Listed[] }> => {
        const of = { instanceId: id }
        const [added, pack] = await Promise.all([api.appCommand<Listed[]>(ITEMS, of), now().link ? api.appCommand<Listed[]>(PACK, of) : []])
        return { added, all: [...pack, ...added] }
      }
      const failed = (what: string, e: unknown) => {
        report.lastError = message(e)
        api.loadFailed(what, e)
      }

      const list = el(document, 'div', { class: 'modranth-faster-list', attrs: { tabindex: '0', role: 'group', 'aria-label': strings.title } })
      const note = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
      const again = button(strings.again, () => {
        said = ''
        void load()
      })
      const back = button(strings.takeBack, () => void begin(() => inPlace('', takeBack), strings.takingBack))
      const close = button(words.cancel, () => app.close())
      const add = button('', () => void begin(work), 'main')

      const whyNot = (): string => {
        const instance = game?.instance?.value
        if (instance?.content_locked || instance?.quarantined) return strings.locked
        if (instance?.install_stage !== 'installed' || (manager.busy?.value && phase !== 'working') || manager.items.value.some((item) => item.installing)) return strings.installing
        if (game?.playing?.value || game?.loading?.value || game?.stopping?.value || api.rootProvide<{ isStarting(id: string): boolean }>('modrinth:instanceLaunchState')?.isStarting(id)) return strings.playing
        return isSearching(id) ? words.searching : ''
      }
      const inTheWay = async (): Promise<string> => whyNot() || ((await api.appCommand<unknown[] | null>(PROCESSES, { instanceId: id }))?.length ? strings.playing : '')
      const chosen = () => rows.filter((row) => row.usable && row.box.checked && row.state !== 'done')
      const keptText = (): string => {
        const kept = keptOf(id)
        const count = kept && (kept.mods.length || kept.extras.length)
        if (!kept || !(count || kept.video)) return strings.canTakeBack
        const date = new Date(kept.at).toLocaleDateString(forIntl(), { day: 'numeric', month: 'long' })
        return count ? strings.keptMods({ count, date }) : strings.keptVideo({ date })
      }
      const mine: View = {
        reason: '',
        whyNot,
        draw() {
          mine.reason = whyNot()
          const idle = phase === 'ready' || phase === 'done'
          for (const row of rows) {
            row.box.disabled = !row.usable || !idle || !!mine.reason || row.state === 'done'
            row.element.classList.toggle('off', !row.usable)
          }
          const picked = chosen()
          const count = picked.filter((row) => row.offer).length
          const label = !count && (picked.length || !rows.some((row) => row.offer)) ? strings.change : count && picked.length > count ? strings.addBoth({ count }) : strings.addMods({ count })
          if (add.textContent !== label) add.textContent = label
          add.hidden = !rows.some((row) => row.usable && row.state !== 'done') || (phase === 'done' && !picked.length)
          add.disabled = !idle || !!mine.reason || !picked.length
          const kept = keptOf(id)
          back.hidden = !(kept?.mods.length || kept?.extras.length || kept?.video)
          back.disabled = !idle || !!mine.reason
          again.hidden = !offline || !idle || !!mine.reason
          close.textContent = add.hidden ? words.close : words.cancel
          const text = mine.reason || said || (offline ? strings.offline : phase === 'looking' || (add.hidden && back.hidden) ? '' : keptText())
          if (note.textContent !== text) note.textContent = text
        },
      }

      const createRow = (spec: { name: string; text: string; picture: HTMLElement; tag?: string; offer: Offer | null; usable: boolean; checked: boolean }): Row => {
        const box = el(document, 'input', { attrs: { type: 'checkbox' } })
        box.checked = spec.checked
        box.addEventListener('change', () => {
          said = ''
          mine.draw()
        })
        const line = el(document, 'span', { text: spec.text })
        const status = el(document, 'span', { class: 'modranth-status' })
        const element = el(document, 'label', { class: 'modranth-entry modranth-faster-entry' }, [
          box,
          spec.picture,
          el(document, 'span', { class: 'grow' }, [
            el(document, 'span', { class: 'modranth-faster-name' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: spec.name, attrs: { title: spec.name } }), ...(spec.tag ? [el(document, 'span', { class: 'modranth-tag warn', text: spec.tag })] : [])]),
            line,
          ]),
          status,
        ])
        const row: Row = {
          element,
          box,
          offer: spec.offer,
          video: spec.text,
          state: 'ready',
          usable: spec.usable,
          draw(why) {
            const label: Record<State, string> = { ready: '', waiting: strings.waiting, working: row.offer ? strings.adding : strings.changing, done: row.offer ? strings.added : strings.changed, failed: row.offer ? strings.notAdded : strings.notChanged }
            status.textContent = label[row.state]
            status.className = `modranth-status ${row.state === 'done' ? 'good' : row.state === 'failed' ? 'warn' : ''}`
            line.textContent = why ?? spec.text
            line.classList.toggle('modranth-faster-why', why !== undefined)
          },
        }
        return row
      }
      const heading = (parts: Array<string | Node>) => el(document, 'h3', {}, parts)
      const section = (title: HTMLElement, entries: Row[]) => (entries.length ? [el(document, 'section', {}, [title, ...entries.map((row) => row.element)])] : [])
      const remark = (text: string) => el(document, 'p', { text })

      const findOffers = async (installed: Installed, all: Listed[]) => {
        const type = 'mod'
        const [first, needs] = await Promise.all([
          fittingVersions(api, installed.wanted.flatMap(({ project, helper }) => [{ project, type }, ...(helper && isBefore(target.gameVersion, helper.before) ? [{ project: helper.project, type }] : [])]), target),
          loadNeeds(api, all),
        ])
        const pins = pinsOf(needs, first)
        const pinned = pins.size ? await loadVersions(api, pins.values()) : new Map<string, Version>()
        for (const [project, pin] of pins) {
          const version = pinned.get(pin)
          if (version?.game_versions.includes(target.gameVersion) && loadersFor(target.loader).some((loader) => version.loaders.includes(loader))) first.set(project, version)
          else first.delete(project)
        }
        const found = offersFor(installed, needs, first, target)
        const ids = [...found.offers.flatMap(({ mod, helper }) => [mod.project, ...(helper ? [helper.project_id] : [])]), ...[...found.leftOut.values()].flat().map(({ project }) => project)]
        const projects = ids.length ? await api.publicApi.getMany<Project>('/v2/projects', ids.sort()) : []
        return { ...found, projects: new Map(projects.map((project) => [project.id, project])) }
      }

      const load = async () => {
        const at = ++turn
        phase = 'looking'
        offline = false
        if (!rows.length) {
          list.classList.add('looking')
          list.replaceChildren(remark(strings.looking))
        }
        mine.draw()
        await last
        if (view !== mine || at !== turn) return
        const [mods, video] = await Promise.allSettled([
          read().then(({ added, all }) => {
            doubtful = settle(added).map(titleOf)
            const isMod = (item: Listed) => item.project_type === 'mod' && !item.installing
            const installed = lookAt(all.filter(isMod), target)
            return findOffers(installed, all.filter(isMod)).then(
              (found) => ({ installed, found }),
              (e: unknown) => {
                failed('speed mods that fit', e)
                offline = true
                return { installed, found: null }
              },
            )
          }),
          planVideo(api, now()),
        ])
        if (view !== mine || at !== turn) return
        if (mods.status === 'rejected') {
          failed('mods of this instance', mods.reason)
          offline = true
        }
        if (video.status === 'rejected') failed('game settings', video.reason)
        const { installed, found } = mods.status === 'fulfilled' ? mods.value : { installed: null, found: null }
        const title = (project: string) => found?.projects.get(project)?.title ?? ''
        const offered = (found?.offers ?? []).map((offer) => {
          const { mod, version, helper, helperOff, safe } = offer
          const base = texts[mod.text]
          const withHelper = helper ? strings.comesWith({ text: base, mod: title(helper.project_id) }) : helperOff ? strings.helperOff({ text: base, mod: helperOff }) : base
          return createRow({
            name: title(mod.project) || version.name,
            text: target.loader === 'quilt' && !version.loaders.includes('quilt') ? strings.notForQuilt({ text: withHelper }) : withHelper,
            picture: entryIcon(found?.projects.get(mod.project)?.icon_url),
            tag: version.version_type === 'alpha' ? strings.alpha : version.version_type === 'beta' ? strings.beta : undefined,
            offer,
            usable: true,
            checked: safe,
          })
        })
        const plan = video.status === 'fulfilled' ? video.value : null
        const isLow = plan !== null && 'changes' in plan && !plan.changes.length
        const settings =
          plan && !isLow
            ? [createRow({ name: strings.video, text: 'changes' in plan ? videoText(plan.changes) : plan.cannot, picture: el(document, 'span', { class: 'modranth-entry-icon' }, [icon(document, 16, SCREEN)]), offer: null, usable: 'changes' in plan, checked: false })]
            : []
        rows = [...offered, ...settings]
        report.offered = offered.length
        const inAlready = [...(installed?.already ?? []).map((item) => (item.enabled ? titleOf(item) : strings.alreadyOff({ mod: titleOf(item) }))), ...(isLow ? [strings.video] : [])]
        const leftOut = [...(found?.leftOut ?? [])].map(([other, against]) => strings.leftOut({ mod: other, mods: listed(against.map(({ project }) => title(project))) }))
        const remarks = [...(found && !offered.length ? [(installed?.already.length ? strings.nothingMore : strings.nothing)({ version: runs })] : []), ...leftOut, ...(inAlready.length ? [strings.already({ mods: listed(inAlready) })] : []), ...(doubtful.length ? [strings.notSure({ count: doubtful.length, mods: listed(doubtful) })] : [])]
        list.replaceChildren(
          ...((isPack || isMember) && offered.length ? [el(document, 'div', { class: 'modranth-line modranth-faster-pack' }, [el(document, 'span', { class: 'modranth-dot' }), el(document, 'span', { class: 'grow', text: isPack ? strings.pack : strings.shared })])] : []),
          ...section(heading(strings.safe.parts({ safe: el(document, 'b', { text: strings.safeWord }), version: runs })), offered.filter((row) => row.offer?.safe)),
          ...section(heading([el(document, 'b', { text: strings.risk })]), offered.filter((row) => !row.offer?.safe)),
          ...section(heading([el(document, 'b', { text: strings.inGame })]), settings),
          ...remarks.map(remark),
        )
        list.classList.remove('looking')
        list.scrollTop = 0
        phase = 'ready'
        mine.draw()
      }

      const isDoubtful = (item: Listed, { mods, extras, unsure }: Kept) => !isOurs(item, [...mods, ...extras]) && (unsure?.includes(item.project?.id ?? '') || [...mods, ...extras].some((entry) => isLike(item, entry)))
      const settle = (added: Listed[]): Listed[] => {
        change(id, eachMod((entry) => (added.some((item) => isLike(item, entry)) ? [entry] : [])))
        const kept = keptOf(id)
        return kept ? added.filter((item) => isDoubtful(item, kept)) : []
      }

      const inPlace = async <T>(project: string, job: (tell: (added: string[]) => void) => Promise<T>): Promise<T> => {
        let place = takePlace(id, project)
        for (; !place; place = takePlace(id, project)) await addingNow(id)?.done
        const end = place
        let added: string[] = []
        const leave = api.onDispose(() => end(added))
        try {
          return await job((ids) => {
            added = ids
          })
        } finally {
          leave()
        }
      }

      const takeAway = async (items: Listed[]): Promise<Listed[]> => {
        const stuck: Listed[] = []
        for (const item of items) {
          try {
            const reason = await inTheWay()
            if (reason) throw new Error(reason)
            await api.appCommand(REMOVE, { instanceId: id, projectPath: pathOf(item) })
          } catch (e) {
            stuck.push(item)
            report.lastError = message(e)
            if (!whyNot()) api.report(`mod not removed (${message(e)})`)
          }
        }
        return stuck
      }

      const addOne = (job: Job, isHelper: boolean) =>
        inPlace(job.project, async (tell): Promise<Result> => {
          const before = await read()
          const isNew = (project: string) => !before.all.some((item) => item.project?.id === project)
          if (!isNew(job.project)) return { added: [] }
          const reason = await inTheWay()
          if (reason) return { added: [], why: reason }
          const planned = [job.project, ...(job.version.dependencies ?? []).flatMap((need) => (need.dependency_type === 'required' && need.project_id && isNew(need.project_id) ? [need.project_id] : []))]
          change(id, ({ unsure = [] }) => ({ unsure: [...new Set([...unsure, ...planned])] }), before.all)
          let mineNow = planned
          let hasFailed = false
          try {
            mineNow = await install(api, id, job)
          } catch (e) {
            if (!alive) return { added: [], why: '' }
            report.lastError = message(e)
            if (!(e instanceof InstallFailed)) api.report(`mod not added (${message(e)})`)
            else if (!e.message) return { added: [], why: strings.slow, isSlow: true }
            hasFailed = true
          }
          const old = new Set(before.all.map(pathOf))
          const after = await read()
          const fresh = after.added.filter((item) => item.project && mineNow.includes(item.project.id) && isNew(item.project.id) && !old.has(pathOf(item)))
          const broken = hasFailed ? strings.failed : await whyBroken(look, now(), target, fresh, before.all)
          const left = broken ? await takeAway(fresh) : fresh
          const isMain = (item: Listed) => !broken && !isHelper && item.project?.id === job.project
          for (const item of left) if (item.project) awaited.add(item.project.id)
          seen = null
          change(id, ({ at, mods, extras, unsure = [] }) => ({
            at: left.length ? Date.now() : at,
            mods: [...mods, ...addedOf(left.filter(isMain))],
            extras: [...extras, ...addedOf(left.filter((item) => !isMain(item)))],
            unsure: unsure.filter((project) => !planned.includes(project)),
          }))
          tell(left.flatMap((item) => item.project?.id ?? []))
          if (!broken) return { added: left }
          return { added: [], why: left.length ? strings.stayed({ mods: listed(left.map(titleOf)) }) : broken }
        })

      const work = async () => {
        const picked = chosen()
        for (const row of picked) {
          row.state = 'waiting'
          row.draw()
        }
        mine.draw()
        const cameWith = new Map<string, string>()
        let hasVideo = false
        const { all } = await read()
        let reason = ''
        const goOn = async () => {
          if (!alive || view !== mine || reason) return false
          reason = await inTheWay()
          return !reason
        }
        for (const row of picked.filter((entry) => !entry.offer)) {
          if (!(await goOn())) continue
          row.state = 'working'
          row.draw()
          const earlier = keptOf(id)
          try {
            hasVideo = (await setLow(api, now(), (video) => {
              change(id, ({ video: older = [] }) => ({ at: Date.now(), video: [...older.filter((one) => !video.some((newer) => newer.id === one.id)), ...video] }), all)
            })) > 0
            row.state = 'done'
            row.draw()
          } catch (e) {
            row.state = 'failed'
            const plan = await planVideo(api, now()).catch(() => null)
            const isAsBefore = plan !== null && 'changes' in plan && row.video === videoText(plan.changes)
            row.draw(isAsBefore ? strings.videoFailed : strings.videoUnsure)
            if (isAsBefore) change(id, ({ at }) => ({ at: earlier?.at ?? at, video: earlier?.video }))
            report.lastError = message(e)
            api.report(`video settings not changed (${message(e)})`)
          }
        }
        let count = 0
        for (const row of picked) {
          const { offer } = row
          if (!offer || !(await goOn())) continue
          row.state = 'working'
          row.draw()
          let why: string | undefined
          let isIn = false
          try {
            const done: Listed[] = []
            let isSlow = false
            for (const version of [offer.version, ...(offer.helper ? [offer.helper] : [])]) {
              const result = await addOne({ project: version.project_id, type: 'mod', version }, version === offer.helper)
              done.push(...result.added)
              why = result.why
              isSlow = !!result.isSlow
              if (why !== undefined) break
              isIn = true
            }
            if (why !== undefined && done.length && alive && !isSlow) {
              isIn = false
              const stuck = await inPlace('', () => takeAway(done))
              if (stuck.length) why = strings.stayed({ mods: listed(stuck.map(titleOf)) })
              settle((await read()).added)
            }
            if (isIn && done.some((item) => item.project?.id === offer.mod.project)) count++
            if (why === undefined) for (const item of done) if (item.project && item.project.id !== offer.mod.project) cameWith.set(item.project.id, titleOf(item))
          } catch (e) {
            report.lastError = message(e)
            api.report(`mod not added (${message(e)})`)
            why = strings.unsure
            isIn = false
          }
          if (!alive) return
          row.state = isIn ? 'done' : 'failed'
          row.draw(why)
        }
        report.added += count
        for (const row of picked) {
          if (row.state !== 'waiting') continue
          row.state = 'ready'
          row.draw()
        }
        for (const row of picked) if (row.state === 'failed') row.box.checked = false
        if (view !== mine) return
        for (const project of picked.flatMap((row) => row.offer?.mod.project ?? [])) cameWith.delete(project)
        const extra = listed([...cameWith.values()])
        said = [...(count ? [strings.doneMods({ count })] : []), ...(count && cameWith.size ? [strings.doneWith({ count, mods: extra })] : []), ...(hasVideo ? [strings.doneVideo] : []), ...(reason ? [reason] : [])].join(' ')
        phase = 'done'
        mine.draw()
      }

      const takeBack = async () => {
        const told: string[] = []
        try {
          const { added, all } = await read()
          const doubts = settle(added)
          const kept = keptOf(id)
          if (!kept) return void (said = strings.gone)
          const entries = [...kept.mods, ...kept.extras]
          const nameless = entries.filter((entry) => doubts.some((item) => !item.project && isLike(item, entry)))
          if (nameless.length) await api.publicApi.getMany('/v2/projects', nameless.map((entry) => entry.id))
          const ours = added.filter((item) => isOurs(item, entries))
          const needs = ours.length ? await loadNeeds(api, all) : null
          const strangers = all.filter((item) => item.enabled && strangersOf([item]).some((file) => !kept.strangers.includes(file)))
          const { users, unclear } = await usersByFile(look, strangers, ours)
          const stays = needs ? neededStill(needs, ours, users) : new Map<Listed, Listed[]>()
          const unsure = unclear.filter((item) => !stays.has(item))
          const reason = await inTheWay()
          if (reason) throw new Error(reason)
          const going = ours.filter((item) => !stays.has(item) && !unsure.includes(item))
          const stuck = await takeAway(going)
          const taken = going.filter((item) => !stuck.includes(item))
          report.takenBack += taken.length
          if (taken.length) told.push(strings.taken({ count: taken.length }))
          for (const [item, by] of stays) told.push(strings.stays({ mod: titleOf(item), count: by.length, users: listed(by.map(titleOf)) }))
          if (unsure.length) told.push(strings.staysUnsure({ count: unsure.length, mods: listed(unsure.map(titleOf)) }))
          if (doubts.length) told.push(strings.notSure({ count: doubts.length, mods: listed(doubts.map(titleOf)) }))
          change(id, (now) => ({
            ...eachMod((entry) => ([...taken, ...doubts].some((item) => isLike(item, entry)) ? [] : [entry]))(now),
            unsure: now.unsure?.filter((project) => !doubts.some((item) => item.project?.id === project)),
          }))
          if (kept.video) {
            const later = await inTheWay()
            if (later) throw new Error(later)
            const result = await putBack(api, now(), kept.video)
            told.push({ all: strings.videoBack, some: strings.videoPartly, none: strings.videoStays, shared: strings.videoShared }[result])
            if (result !== 'shared') change(id, () => ({ video: undefined }))
          }
          if (stuck.length) told.push(strings.takeBackFailed)
          if (!told.length) told.push(strings.gone)
        } catch (e) {
          failed('what the other mods need', e)
          told.push((await inTheWay().catch(() => '')) || (told.length || !isOutage(e) ? strings.takeBackFailed : strings.takeBackOffline))
        }
        if (view !== mine) return
        said = told.join(' ')
      }
      const begin = async (job: () => Promise<void>, text = '') => {
        if (mine.reason || phase === 'working' || phase === 'looking') return
        phase = 'working'
        said = text
        mine.draw()
        await inTurn(job).catch((e: unknown) => {
          report.lastError = message(e)
          api.report(`speed mods stopped (${message(e)})`)
        })
        if (view !== mine) return
        if (phase === 'working') await load()
        focusBack()
      }
      const focusBack = () => {
        if (view === mine && !app.element.contains(document.activeElement)) close.focus({ preventScroll: true })
      }

      const app = aboveMessages(
        openWindow(api, {
          title: strings.title,
          onClose() {
            if (view === mine) view = null
          },
        }),
      )
      view = mine
      app.body.classList.add('modranth-faster-body')
      app.body.append(list)
      app.footer.append(note, again, back, close, add)
      void load()
    }

    api.onDomChange(() => {
      forgetGone()
      if (view && view.reason !== view.whyNot()) view.draw()
    })
    const shown = () => {
      const manager: ContentManager | null = page.manager()
      return !!own && manager?.target.value.kind === 'instance' && kindsOf(manager).includes('mod')
    }
    emptyButton(api, page, 'make-faster', { label: () => strings.tool, shapes: GAUGE, changes: true, shown, onClick: show })
    tool(api, page, 'make-faster', { label: () => strings.tool, tip: () => strings.toolTip, shapes: GAUGE, shown, onClick: show })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
