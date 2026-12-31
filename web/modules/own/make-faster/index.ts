import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { forIntl, listed } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { aboveMessages, addingNow, addProjects, emptyButton, fittingVersions, InstallFailed, kindsOf, type Job } from '../../shared/add.ts'
import { contentPage, loaderName, loadVersions, type ContentManager, type Target, type Version } from '../../shared/content.ts'
import { loadNeeds } from '../../shared/needs.ts'
import { tool } from '../../shared/places.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { isIn, isVersion, readMod } from './inside.ts'
import { mods as texts } from './mods.ts'
import { isBefore, isNamed, lookAt, neededStill, offersFor, pinsOf, titleOf, type Installed, type Listed, type Offer } from './offers.ts'
import { strings } from './strings.ts'
import { planVideo, putBack, setLow, type Change, type PlayedInstance } from './video.ts'

interface Instance extends PlayedInstance {
  loader_version?: string | null
  link?: unknown
  install_stage?: string
  content_locked?: boolean
  quarantined?: boolean
}

interface InstancePage {
  instance?: { value?: Instance }
  playing?: { value: unknown }
  loading?: { value: unknown }
}

interface Project {
  id: string
  title: string
  icon_url?: string | null
}

interface Added {
  id: string
  file: string
}

interface Kept {
  at: number
  mods: Added[]
  extras: Added[]
  strangers: string[]
  started?: string[]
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
const KEPT = 'kept.added'
const GAUGE: Shape[] = [['path', { d: 'm12 14 4-4M3.34 19a10 10 0 1 1 17.32 0' }]]
const SCREEN: Shape[] = [['path', { d: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 21h8M12 17v4' }]]

const report = { lastError: null as string | null, offered: 0, added: 0, takenBack: 0 }

const pathOf = (item: Listed) => item.file_path ?? item.id
const fileOf = (item: Listed) => pathOf(item).replace(/\.disabled$/, '')
const isOne = (item: Listed, of: Added[]) => of.some(({ id, file }) => (item.project ? item.project.id === id : fileOf(item) === file))
const addedOf = (items: Listed[]): Added[] => items.flatMap((item) => (item.project ? [{ id: item.project.id, file: fileOf(item) }] : []))
const strangersOf = (items: Listed[]) => items.filter((item) => item.project_type === 'mod' && !item.project).map(fileOf)
const plainId = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')

function videoText(changes: Change[]): string {
  const distance = changes.find(({ id }) => id === 'render_distance')
  const values = { from: Number(distance?.before.value), to: Number(distance?.after.value) }
  if (!distance) return strings.videoShadows
  return changes.some(({ id }) => id === 'entity_shadows') ? strings.videoBoth(values) : strings.videoDistance(values)
}

async function whyBroken(api: ReadyApi, instance: Instance, { loader, gameVersion }: Target, fresh: Listed[], others: Listed[]): Promise<string | null> {
  const look = async (item: Listed) => {
    try {
      return await readMod(Uint8Array.from(await api.appCommand<number[]>(FILE, { instanceId: instance.id, path: pathOf(item) })), loader)
    } catch (e) {
      report.lastError = message(e)
      return null
    }
  }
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
    const page = contentPage(api)

    const everything = (): Record<string, Kept> => {
      const kept = api.stored<Record<string, Kept>>(KEPT)
      return kept && typeof kept === 'object' ? kept : {}
    }
    const keptOf = (id: string): Kept | null => {
      const kept = everything()[id]
      return [kept?.mods, kept?.extras, kept?.strangers].every(Array.isArray) ? (kept as Kept) : null
    }
    const keep = (id: string, kept: Kept | null) => {
      const instances = api.contentQuery<Array<{ id: string }>>(['instances', 'list'])
      const known = Array.isArray(instances) && instances.length ? new Set(instances.map((instance) => instance.id)) : null
      const isEmpty = !kept || !(kept.mods.length || kept.extras.length || kept.started?.length || kept.video?.length)
      const rest = Object.entries(everything()).filter(([other]) => other !== id && (!known || known.has(other)))
      const next = [...rest, ...(isEmpty ? [] : [[id, kept] as const])]
      api.store(KEPT, next.length ? Object.fromEntries(next) : null)
    }

    const show = () => {
      const manager = page.manager()
      const own = api.componentProvide<InstancePage>('modrinth:InstancePageContext')
      const first = own?.instance?.value
      if (!manager || !first?.id) return
      const id = first.id
      const now = (): Instance => own?.instance?.value ?? first
      const target: Target = manager.target.value
      const runs = `${loaderName(target.loader)} ${target.gameVersion}`
      const isPack = (manager.managed?.value as { card?: { kind?: string } } | null | undefined)?.card?.kind === 'modpack'

      let rows: Row[] = []
      let phase: 'looking' | 'ready' | 'working' | 'done' = 'looking'
      let offline = false
      let said = ''
      let turn = 0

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
      const back = button(strings.takeBack, () => void begin(takeBack, strings.takingBack))
      const close = button(words.cancel, () => app.close())
      const add = button('', () => void begin(work), 'main')

      const whyNot = (): string => {
        const instance = own?.instance?.value
        if (instance?.content_locked || instance?.quarantined) return strings.locked
        if (instance?.install_stage !== 'installed' || (manager.busy?.value && phase !== 'working')) return strings.installing
        return own?.playing?.value || own?.loading?.value ? strings.playing : ''
      }
      const chosen = () => rows.filter((row) => row.usable && row.box.checked && row.state !== 'done')
      const keptText = (): string => {
        const kept = keptOf(id)
        if (!kept) return strings.canTakeBack
        const date = new Date(kept.at).toLocaleDateString(forIntl(), { day: 'numeric', month: 'long' })
        return kept.mods.length ? strings.keptMods({ count: kept.mods.length, date }) : strings.keptVideo({ date })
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
          close.classList.toggle('main', add.hidden)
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
          if (version?.game_versions.includes(target.gameVersion) && version.loaders.includes(target.loader)) first.set(project, version)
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
            settle(added)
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
          const { mod, version, helper, safe } = offer
          const base = texts[mod.text]
          const withHelper = helper ? strings.comesWith({ text: base, mod: title(helper.project_id) }) : base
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
        const remarks = [...(found && !offered.length ? [(installed?.already.length ? strings.nothingMore : strings.nothing)({ version: runs })] : []), ...leftOut, ...(inAlready.length ? [strings.already({ mods: listed(inAlready) })] : [])]
        list.replaceChildren(
          ...(isPack && offered.length ? [el(document, 'div', { class: 'modranth-line modranth-faster-pack' }, [el(document, 'span', { class: 'modranth-dot' }), el(document, 'span', { class: 'grow', text: strings.pack })])] : []),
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

      const settle = (added: Listed[]) => {
        const kept = keptOf(id)
        if (!kept) return
        const { started = [], ...rest } = kept
        const isThere = (one: Added) => added.some((item) => isOne(item, [one]))
        const [main, ...others] = started.map((project) => added.flatMap((item) => (item.project?.id === project && !isOne(item, [...kept.mods, ...kept.extras]) ? [{ id: project, file: fileOf(item) }] : [])))
        keep(id, { ...rest, mods: [...kept.mods.filter(isThere), ...(main ?? [])], extras: [...kept.extras.filter(isThere), ...others.flat()] })
      }
      const start = (all: Listed[]): Kept => keptOf(id) ?? { at: Date.now(), mods: [], extras: [], strangers: strangersOf(all) }

      const takeAway = async (items: Listed[]): Promise<Listed[]> => {
        const stuck: Listed[] = []
        for (const item of items) {
          if (mine.whyNot()) {
            stuck.push(item)
            continue
          }
          try {
            await api.appCommand(REMOVE, { instanceId: id, projectPath: pathOf(item) })
          } catch (e) {
            stuck.push(item)
            report.lastError = message(e)
            api.report(`mod not removed (${message(e)})`)
          }
        }
        return stuck
      }

      const addOne = async (job: Job, isHelper: boolean): Promise<{ added: Listed[] } | { why: string }> => {
        for (let other = addingNow(id); other; other = addingNow(id)) await other.done
        const before = await read()
        if (before.all.some((item) => item.project?.id === job.project)) return { added: [] }
        const old = new Set(before.all.map(pathOf))
        const planned = [job.project, ...(job.version.dependencies ?? []).flatMap((need) => (need.dependency_type === 'required' && need.project_id && !before.all.some((item) => item.project?.id === need.project_id) ? [need.project_id] : []))]
        const kept = start(before.all)
        keep(id, { ...kept, at: Date.now(), started: planned })
        const came = new Set<string>()
        let problem: unknown = null
        await addProjects(api, id, [job], came, {
          stopped: () => !alive || !!whyNot(),
          changed(_, state, e) {
            if (state === 'failed') problem = e ?? new Error('not added')
          },
        })
        if (!alive) return { why: '' }
        if (problem) {
          report.lastError = message(problem)
          if (!(problem instanceof InstallFailed)) api.report(`mod not added (${message(problem)})`)
          if (problem instanceof InstallFailed && !problem.message) return { why: strings.slow }
        }
        const after = await read()
        const ids = new Set([...planned, ...came])
        const fresh = after.added.filter((item) => !old.has(pathOf(item)) && ids.has(item.project?.id ?? ''))
        if (!problem && !came.size) {
          keep(id, kept)
          return { why: mine.whyNot() || strings.failed }
        }
        const broken = problem ? strings.failed : await whyBroken(api, now(), target, fresh, before.all)
        if (!broken) {
          const isMain = (item: Listed) => !isHelper && item.project?.id === job.project
          keep(id, { ...kept, at: Date.now(), mods: [...kept.mods, ...addedOf(fresh.filter(isMain))], extras: [...kept.extras, ...addedOf(fresh.filter((item) => !isMain(item)))] })
          return { added: fresh }
        }
        const stuck = await takeAway(fresh)
        keep(id, { ...kept, extras: [...kept.extras, ...addedOf(stuck)] })
        return { why: stuck.length ? strings.stayed({ mods: listed(stuck.map(titleOf)) }) : broken }
      }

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
        const goOn = () => alive && view === mine && !whyNot()
        for (const row of picked.filter((entry) => !entry.offer)) {
          if (!goOn()) continue
          row.state = 'working'
          row.draw()
          const earlier = keptOf(id)
          try {
            hasVideo = (await setLow(api, now(), (video) => {
              const kept = start(all)
              const older = new Map((kept.video ?? []).map((change) => [change.id, change.before]))
              const changed = video.map((change) => ({ ...change, before: older.get(change.id) ?? change.before }))
              keep(id, { ...kept, at: Date.now(), video: [...(kept.video ?? []).filter((change) => !video.some((one) => one.id === change.id)), ...changed] })
            })) > 0
            row.state = 'done'
            row.draw()
          } catch (e) {
            row.state = 'failed'
            const plan = await planVideo(api, now()).catch(() => null)
            const isAsBefore = plan !== null && 'changes' in plan && row.video === videoText(plan.changes)
            row.draw(isAsBefore ? strings.videoFailed : strings.videoUnsure)
            if (isAsBefore) keep(id, earlier)
            report.lastError = message(e)
            api.report(`video settings not changed (${message(e)})`)
          }
        }
        let count = 0
        for (const row of picked) {
          const { offer } = row
          if (!offer || !goOn()) continue
          row.state = 'working'
          row.draw()
          let why: string | undefined
          try {
            const done: Listed[] = []
            for (const version of [offer.version, ...(offer.helper ? [offer.helper] : [])]) {
              const result = await addOne({ project: version.project_id, type: 'mod', version }, version === offer.helper)
              if ('why' in result) {
                why = result.why
                break
              }
              done.push(...result.added)
            }
            if (why !== undefined && done.length && alive) {
              await takeAway(done)
              settle((await read()).added)
            }
            if (why === undefined) for (const item of done) if (item.project && item.project.id !== offer.mod.project) cameWith.set(item.project.id, titleOf(item))
          } catch (e) {
            report.lastError = message(e)
            api.report(`mod not added (${message(e)})`)
            why = strings.unsure
          }
          if (!alive) return
          row.state = why === undefined ? 'done' : 'failed'
          row.draw(why)
          if (why === undefined) count++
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
        said = [...(count ? [strings.doneMods({ count })] : []), ...(count && cameWith.size ? [strings.doneWith({ count, mods: extra })] : []), ...(hasVideo ? [strings.doneVideo] : [])].join(' ')
        phase = 'done'
        mine.draw()
      }

      const takeBack = async () => {
        const told: string[] = []
        try {
          for (let other = addingNow(id); other; other = addingNow(id)) await other.done
          const { added, all } = await read()
          settle(added)
          const kept = start(all)
          const ours = added.filter((item) => isOne(item, [...kept.mods, ...kept.extras]))
          const needs = ours.length ? await loadNeeds(api, all) : null
          const stays = needs ? neededStill(needs, ours) : new Map<Listed, Listed[]>()
          const isUnsure = strangersOf(all.filter((item) => !ours.includes(item))).some((file) => !kept.strangers.includes(file))
          const unsure = isUnsure ? ours.filter((item) => isOne(item, kept.extras) && !stays.has(item)) : []
          if (mine.whyNot()) throw new Error(mine.whyNot())
          const stuck = await takeAway(ours.filter((item) => !stays.has(item) && !unsure.includes(item)))
          const taken = ours.filter((item) => !stays.has(item) && !unsure.includes(item) && !stuck.includes(item))
          report.takenBack += taken.length
          if (taken.length) told.push(strings.taken({ count: taken.length }))
          for (const [item, users] of stays) told.push(strings.stays({ mod: titleOf(item), count: users.length, users: listed(users.map(titleOf)) }))
          if (unsure.length) told.push(strings.staysUnsure({ count: unsure.length, mods: listed(unsure.map(titleOf)) }))
          const left = (from: Added[]) => from.filter((one) => stuck.some((item) => isOne(item, [one])))
          const rest = { ...kept, mods: left(kept.mods), extras: left(kept.extras) }
          keep(id, rest)
          if (kept.video) {
            const result = await putBack(api, now(), kept.video)
            told.push({ all: strings.videoBack, some: strings.videoPartly, none: strings.videoStays }[result])
            keep(id, { ...rest, video: undefined })
          }
          if (stuck.length) told.push(strings.takeBackFailed)
          if (!told.length) told.push(strings.gone)
        } catch (e) {
          failed('what the other mods need', e)
          told.push(told.length ? strings.takeBackFailed : mine.whyNot() || strings.takeBackOffline)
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
      return manager?.target.value.kind === 'instance' && kindsOf(manager).includes('mod')
    }
    emptyButton(api, page, 'make-faster', { label: () => strings.tool, shapes: GAUGE, changes: true, shown, onClick: show })
    tool(api, page, 'make-faster', { label: () => strings.tool, tip: () => strings.toolTip, shapes: GAUGE, shown, onClick: show })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
