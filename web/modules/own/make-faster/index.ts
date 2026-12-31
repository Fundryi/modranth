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
import { isBefore, isNamed, lookAt, neededStill, offersFor, pinsOf, titleOf, usersFirst, type Installed, type Listed, type Offer } from './offers.ts'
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
  hash: string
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
  strangers?: string[]
  video?: Change[]
}

type State = 'ready' | 'waiting' | 'working' | 'done' | 'failed'

interface Row {
  element: HTMLElement
  box: HTMLInputElement
  offer: Offer | null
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
const isOurs = (item: Listed, { id, versions }: Added) => item.project?.id === id && !!item.version && versions.includes(item.version.id)
const isAbout = (item: Listed, { id, hash }: Added) => (item.project ? item.project.id === id : item.hash === hash)
const isStranger = (item: Listed) => item.project_type === 'mod' && !item.project
const judge = (items: Listed[]) => ({ mods }: Kept) => ({
  mods: mods.flatMap((entry) => (items.some((item) => isAbout(item, entry)) ? [{ ...entry, hash: items.find((item) => isOurs(item, entry))?.hash ?? entry.hash }] : [])),
})
const without = (gone: Listed[]) => ({ mods }: Kept) => ({ mods: mods.filter(({ id }) => !gone.some((item) => item.project?.id === id)) })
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
    let release = () => {}
    const page = contentPage(api, {
      arrive(manager) {
        const id = manager.persistKey
        if (!id || manager.target.value.kind !== 'instance') return
        const found = api.componentProvide<InstancePage>('modrinth:InstancePageContext')
        const lost = STATES.filter((field) => !found || !(field in found))
        own = lost.length ? undefined : found
        if (lost.length) api.report(`the page of the instance does not tell ${lost.join(', ')} any more`)
        const stops = [onUpdates(manager, (selections) => follow(id, manager.items.value, selections)), api.onQueryChange(['instances', 'content', id], () => watch(id))]
        release = () => stops.forEach((stop) => stop())
        watch(id)
      },
      leave() {
        own = undefined
        release()
      },
    })

    const everything = (): Record<string, Kept> => {
      const kept = api.stored<Record<string, Kept>>(KEPT)
      return kept && typeof kept === 'object' ? kept : {}
    }
    const keptOf = (id: string): Kept | null => {
      const kept = everything()[id]
      return Array.isArray(kept?.mods) ? kept : null
    }
    const change = (id: string, to: (kept: Kept) => Partial<Kept>) => {
      const kept = keptOf(id) ?? { at: Date.now(), mods: [] }
      const next = { ...kept, ...to(kept) }
      if (JSON.stringify(next) === JSON.stringify(kept)) return
      const instances = api.contentQuery<Array<{ id: string }>>(['instances', 'list'])
      const known = Array.isArray(instances) && instances.length ? new Set(instances.map((instance) => instance.id)) : null
      const rest = Object.entries(everything()).filter(([other]) => other !== id && (!known || known.has(other)))
      const all = [...rest, ...(next.mods.length || next.video?.length ? [[id, next] as const] : [])]
      api.store(KEPT, all.length ? Object.fromEntries(all) : null)
    }
    const follow = (id: string, items: Listed[], selections: Array<{ id: string; version: { id: string } }>) => {
      for (const { id: item, version } of selections) {
        const old = items.find((entry) => entry.id === item)
        if (old) change(id, ({ mods }) => ({ mods: mods.map((entry) => (isOurs(old, entry) ? { ...entry, versions: [...new Set([...entry.versions, version.id])] } : entry)) }))
      }
    }
    const watch = (id: string) => {
      const items = api.contentQuery<{ contentItems?: Listed[] | null }>(['instances', 'content', id])?.contentItems
      const kept = keptOf(id)
      if (!kept || !Array.isArray(items) || addingNow(id)) return
      if (kept.mods.every((entry) => items.some((item) => isAbout(item, entry)))) return change(id, judge(items))
      void api.appCommand<Listed[]>(ITEMS, { instanceId: id }).then((fresh) => {
        if (!addingNow(id)) change(id, judge(fresh))
      }, () => {})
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

      const listOf = (command: string) => api.appCommand<Listed[]>(command, { instanceId: id })
      const read = async (): Promise<{ added: Listed[]; all: Listed[] }> => {
        const [added, pack] = await Promise.all([listOf(ITEMS), now().link ? listOf(PACK) : []])
        return { added, all: [...pack, ...added] }
      }
      const settle = (added: Listed[]) => {
        change(id, judge(added))
        const noted = keptOf(id)?.mods ?? []
        const about = added.filter((item) => noted.some((entry) => isAbout(item, entry)))
        const ours = about.filter((item) => noted.some((entry) => isOurs(item, entry)))
        return { ours, unclear: about.filter((item) => !ours.includes(item)) }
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
        if (!kept) return strings.canTakeBack
        const count = kept.mods.length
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
          back.hidden = !keptOf(id)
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
      const notSure = (items: Listed[]) => strings.notSure({ count: items.length, mods: listed(items.map(titleOf)) })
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
        const ids = [...found.offers.map(({ mod }) => mod.project), ...[...found.leftOut.values()].flat().map(({ project }) => project)]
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
            const { unclear } = settle(added)
            const isMod = (item: Listed) => item.project_type === 'mod' && !item.installing
            const installed = lookAt(all.filter(isMod), target)
            return findOffers(installed, all.filter(isMod)).then(
              (found) => ({ installed, found, unclear }),
              (e: unknown) => {
                failed('speed mods that fit', e)
                offline = true
                return { installed, found: null, unclear }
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
        const { installed, found, unclear } = mods.status === 'fulfilled' ? mods.value : { installed: null, found: null, unclear: [] }
        const title = (project: string) => found?.projects.get(project)?.title ?? ''
        const offered = (found?.offers ?? []).map((offer) => {
          const { mod, version, helper, helperIs, safe } = offer
          const base = { text: texts[mod.text], mod: mod.helper?.name ?? '' }
          const withHelper = helper ? strings.comesWith(base) : helperIs === 'off' ? strings.helperOff(base) : helperIs === 'missing' ? strings.helperMissing(base) : base.text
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
        const remarks = [...(found && !offered.length ? [(installed?.already.length ? strings.nothingMore : strings.nothing)({ version: runs })] : []), ...leftOut, ...(inAlready.length ? [strings.already({ mods: listed(inAlready) })] : []), ...(unclear.length ? [notSure(unclear)] : [])]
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

      const inPlace = async <T>(project: string, job: (tell: (added: Listed[]) => void) => Promise<T>): Promise<T | undefined> => {
        let place = takePlace(id, project)
        for (; !place; place = takePlace(id, project)) await addingNow(id)?.done
        const end = place
        let added: string[] = []
        const leave = api.onDispose(() => end(added))
        try {
          if (!alive || view !== mine) return undefined
          return await job((items) => {
            added = items.flatMap((item) => item.project?.id ?? [])
          })
        } finally {
          leave()
        }
      }

      const takeAway = async (items: Listed[]): Promise<Listed[]> => {
        for (const [i, item] of items.entries()) {
          try {
            const reason = await inTheWay()
            if (reason) throw new Error(reason)
            await api.appCommand(REMOVE, { instanceId: id, projectPath: pathOf(item) })
            change(id, without([item]))
          } catch (e) {
            report.lastError = message(e)
            if (!whyNot()) api.report(`mod not removed (${message(e)})`)
            return items.slice(i)
          }
        }
        return []
      }
      const undone = async (items: Listed[], why: string): Promise<Result> => {
        const stuck = await takeAway(items)
        return { added: stuck, why: stuck.length ? strings.stayed({ mods: listed(stuck.map(titleOf)) }) : why }
      }

      const addOne = async (version: Version): Promise<Result> => {
        const { all } = await read()
        const isNew = (project: string) => !all.some((item) => item.project?.id === project)
        const project = version.project_id
        if (!isNew(project)) return { added: [] }
        const reason = await inTheWay()
        if (reason) return { added: [], why: reason }
        let came = [project, ...(version.dependencies ?? []).flatMap((need) => (need.dependency_type === 'required' && need.project_id ? [need.project_id] : []))]
        let why = ''
        try {
          came = await install(api, id, { project, type: 'mod', version })
        } catch (e) {
          if (!alive) return { added: [], why }
          report.lastError = message(e)
          if (!(e instanceof InstallFailed)) api.report(`mod not added (${message(e)})`)
          else if (!e.message) return { added: [], why: strings.slow, isSlow: true }
          why = strings.failed
        }
        const paths = new Set(all.map(pathOf))
        const items = await listOf(ITEMS)
        const fresh = came.filter(isNew).flatMap((one) => items.filter((item) => item.project?.id === one && !paths.has(pathOf(item))))
        if (fresh.length) {
          change(id, (kept) => ({
            at: Date.now(),
            mods: [...without(fresh)(kept).mods, ...fresh.map((item) => ({ id: item.project?.id ?? '', hash: item.hash ?? '', versions: item.version ? [item.version.id] : [] }))],
            strangers: kept.strangers ?? all.filter(isStranger).flatMap((item) => item.hash ?? []),
          }))
        }
        why ||= (await whyBroken(look, now(), target, fresh, all)) ?? ''
        return why ? undone(fresh, why) : { added: fresh }
      }
      const addRow = ({ mod, version, helper }: Offer) =>
        inPlace(mod.project, async (tell): Promise<Result> => {
          const done: Listed[] = []
          for (const one of [version, ...(helper ? [helper] : [])]) {
            const { added, why, isSlow } = await addOne(one)
            done.push(...added)
            tell(done)
            if (why === undefined) continue
            if (isSlow || added.length || !done.length) return { added: done, why, isSlow }
            const result = await undone(done, why)
            tell(result.added)
            return result
          }
          return { added: done }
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
          try {
            const { written, isWhole } = await setLow(api, now())
            hasVideo = written.length > 0
            if (hasVideo) change(id, ({ video = [] }) => ({ at: Date.now(), video: [...video.filter((older) => !written.some((newer) => newer.id === older.id)), ...written] }))
            row.state = isWhole ? 'done' : 'failed'
            row.draw(isWhole ? undefined : hasVideo ? strings.videoUnsure : strings.videoFailed)
          } catch (e) {
            row.state = 'failed'
            row.draw(strings.videoUnsure)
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
          let result: Result | undefined = { added: [], why: strings.unsure }
          try {
            result = await addRow(offer)
          } catch (e) {
            report.lastError = message(e)
            api.report(`mod not added (${message(e)})`)
          }
          if (!result || !alive) break
          const { added, why, isSlow } = result
          const isIn = why === undefined || (!!isSlow && added.length > 0)
          row.state = isIn ? 'done' : 'failed'
          row.draw(why)
          if (!isIn) continue
          if (added.some((item) => item.project?.id === offer.mod.project)) count++
          for (const item of added) if (item.project && item.project.id !== offer.mod.project) cameWith.set(item.project.id, titleOf(item))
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
          const { ours, unclear } = settle(added)
          const kept = keptOf(id)
          if (ours.length) {
            const needs = await loadNeeds(api, all)
            const strangers = all.filter((item) => item.enabled && isStranger(item) && !kept?.strangers?.some((hash) => hash === item.hash))
            const { users, unclear: unread } = await usersByFile(look, strangers, ours)
            const stays = neededStill(needs, ours.filter((item) => !unread.includes(item)), users)
            const reason = await inTheWay()
            if (reason) throw new Error(reason)
            const going = usersFirst(needs, ours.filter((item) => !stays.has(item) && !unread.includes(item)))
            const stuck = await takeAway(going)
            const count = going.length - stuck.length
            report.takenBack += count
            if (count) told.push(strings.taken({ count }))
            for (const [item, by] of stays) told.push(strings.stays({ mod: titleOf(item), count: by.length, users: listed(by.map(titleOf)) }))
            if (unread.length) told.push(strings.staysUnsure({ count: unread.length, mods: listed(unread.map(titleOf)) }))
            if (stuck.length) told.push(strings.takeBackFailed)
          }
          if (unclear.length) told.push(notSure(unclear))
          if (kept?.video) {
            const reason = await inTheWay()
            if (reason) throw new Error(reason)
            const { text, left } = await putBack(api, now(), kept.video)
            told.push(text)
            change(id, () => ({ video: left.length ? left : undefined }))
          }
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
