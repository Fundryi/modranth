import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { BOX } from '../../shared/icons.ts'
import { button, entryIcon, openWindow, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { findLogins, isForPlayers, isGone, modsOf, PACKS, pathOf, SHADERS, type List, type ListedItem, type Mod } from './files.ts'
import { findDialog, openForm, type Form } from './form.ts'
import { keep, keptFor, type Audience, type Kept } from './kept.ts'
import { isPicked, picksAgain, samePicks, topOf, withMoves, withPick, type Entry, type Move, type Picks, type Side } from './picks.ts'
import { strings } from './strings.ts'

const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const FILES = 'plugin:instance|instance_get_pack_export_candidates'
const EXPORT = 'plugin:instance|instance_export_mrpack'

interface Session {
  instance: string
  form: Form
  kept: Kept | null
  list: List
  top: Entry[]
  audience: Audience
  sides: Partial<Record<Audience, Picks>>
  restored: Picks | null
  mods: Mod[]
  filled: Set<string>
  logins: string[]
  state: 'idle' | 'reading' | 'failed'
}

const report = { opened: 0, restored: 0, moved: 0, exports: 0, players: 0, unknown: 0, logins: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let session: Session | null = null
    let unreadable: Element | null = null
    let draw = () => {}
    useStyles(api)

    const isLive = (one: Session) => session === one && one.form.isOpen()
    const failed = (what: string, e: unknown) => {
      report.lastError = message(e)
      api.report(`${what} (${message(e)})`)
    }
    const readItems = async (instance: string): Promise<ListedItem[]> => {
      const [own, pack] = await Promise.all([api.appCommand<ListedItem[]>(ITEMS, { instanceId: instance }), api.contentQuery<Array<{ id: string; link?: unknown }>>(['instances', 'list'])?.find(({ id }) => id === instance)?.link ? api.appCommand<ListedItem[]>(PACK, { instanceId: instance }) : []])
      return [...pack, ...own]
    }
    const apply = async (one: Session, picks: Picks) => {
      one.form.pick(picks)
      await Promise.resolve()
      if (!isLive(one)) return
      if (!samePicks(one.form.picks(), picks)) api.report('the export window did not take the picks')
      draw()
    }
    const movesFor = async (one: Session, side: Side): Promise<Move[]> => {
      const nested = [...side.included, ...side.excluded].filter((path) => path.includes('/') && one.top.some((entry) => entry.path === topOf(path)))
      const gone: string[] = []
      for (const path of nested) if (await isGone(path, one.top, one.list)) gone.push(path)
      if (!gone.length) return []
      const items = gone.some((path) => side.projects[path]) ? await readItems(one.instance) : []
      const ruled = new Set(nested)
      return gone.map((from) => {
        const next = items.find((item) => item.project?.id === side.projects[from] && topOf(pathOf(item)) === topOf(from) && !ruled.has(pathOf(item)))
        return { from, to: next ? pathOf(next) : null }
      })
    }

    const begin = (instance: string, form: Form): Session => {
      const lists = new Map<string, Promise<Entry[]>>()
      const list: List = (folder) => {
        const known = lists.get(folder) ?? api.appCommand<Entry[]>(FILES, { instanceId: instance, parent: folder })
        lists.set(folder, known)
        return known
      }
      const kept = keptFor(api, instance)
      if (kept) form.fill(kept.version, kept.description)
      void list('config').catch(() => {})
      report.opened++
      return { instance, form, kept, list, top: [], audience: 'players', sides: {}, restored: null, mods: [], filled: new Set(), logins: [], state: 'idle' }
    }
    const start = async (one: Session) => {
      const side = one.kept?.sides.players
      if (side) {
        one.restored = picksAgain(side, one.top)
        report.restored++
        void apply(one, one.restored)
        try {
          const moves = await movesFor(one, side)
          if (!isLive(one)) return
          if (moves.length) {
            report.moved += moves.length
            one.restored = withMoves(one.restored, moves)
            if (one.audience === 'players') void apply(one, withMoves(one.form.picks(), moves))
            else if (one.sides.players) one.sides.players = withMoves(one.sides.players, moves)
          }
        } catch (e) {
          failed('last picks not compared', e)
          one.restored = null
        }
      }
      const logins = await findLogins(one.top, one.list)
      if (!isLive(one)) return
      one.logins = logins
      report.logins = logins.length
      draw()
    }

    const toPlayers = (one: Session) => {
      if (one.audience === 'players' || !one.sides.players) return
      one.sides.server = one.form.picks()
      one.audience = 'players'
      void apply(one, one.sides.players)
    }
    const toServer = async (one: Session) => {
      if (one.audience === 'server' || one.state === 'reading' || !one.top.length) return
      one.state = 'reading'
      draw()
      try {
        const side = one.kept?.sides.server
        const filesIn = async (folder: string) => (one.top.some(({ path }) => path === folder) ? one.list(folder) : [])
        const [items, mods, packs, shaders, moves] = await Promise.all([readItems(one.instance), filesIn('mods'), filesIn(PACKS), filesIn(SHADERS), side && !one.sides.server ? movesFor(one, side) : []])
        if (!isLive(one)) return
        one.mods = modsOf(items, mods)
        one.filled = new Set([...(packs.length ? [PACKS] : []), ...(shaders.length ? [SHADERS] : [])])
        const players = one.form.picks()
        let next = one.sides.server
        if (!next) {
          next = side ? withMoves(picksAgain(side, one.top), moves) : players
          const known = new Set([...(side?.seen ?? []), ...(side?.mods ?? [])])
          const out = [...one.top.map(({ path }) => path).filter((path) => isForPlayers(path) && !known.has(path)), ...one.mods.filter(({ key, need }) => need === 'player' && !known.has(key)).map(({ path }) => path)]
          for (const path of out) next = withPick(next, path, false)
        }
        one.sides.players = players
        one.audience = 'server'
        one.state = 'idle'
        report.players = one.mods.filter(({ need }) => need === 'player').length
        report.unknown = one.mods.filter(({ need }) => need === 'unknown').length
        await apply(one, next)
      } catch (e) {
        failed('mods not read', e)
        one.state = 'failed'
        if (isLive(one)) draw()
      }
    }

    const neverHere = (one: Session, picks: Picks) => {
      const before = one.sides.players ?? picks
      return one.top.map(({ path }) => path).filter((path) => isForPlayers(path) && (path === PACKS || path === SHADERS ? one.filled.has(path) : isPicked(before, path) || isPicked(picks, path)))
    }
    const change = (one: Session, path: string, on: boolean) => apply(one, withPick(one.form.picks(), path, on))

    const showThem = (one: Session) => {
      const picks = one.form.picks()
      const app = openWindow(api, { title: strings.title })
      app.body.classList.add('modranth-export-list')
      const row = (path: string, name: string, picture: HTMLElement, isOff = false) => {
        const state = el(document, 'span', { class: 'modranth-status', attrs: { role: 'status' } })
        const act = button('', () => {
          const on = !isPicked(one.form.picks(), path)
          void change(one, path, on).then(() => update())
        }, 'small')
        const update = () => {
          const on = isPicked(one.form.picks(), path)
          state.textContent = on ? strings.goesIn : strings.staysOut
          act.textContent = on ? strings.leaveOut : strings.putIn
          act.setAttribute('aria-label', (on ? strings.leaveOutName : strings.putInName)({ name }))
        }
        update()
        return el(document, 'li', { class: 'modranth-entry' }, [picture, el(document, 'span', { class: 'modranth-export-name' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: name, attrs: { title: name } }), ...(isOff ? [el(document, 'span', { class: 'modranth-tag', text: words.disabled })] : [])]), state, act])
      }
      const section = (title: string, rows: HTMLElement[]) => (rows.length ? [el(document, 'section', {}, [el(document, 'h3', { text: title }), el(document, 'ul', {}, rows)])] : [])
      const mods = (need: Mod['need']) => one.mods.filter((mod) => mod.need === need).map((mod) => row(mod.path, mod.name, entryIcon(mod.icon), !mod.enabled))
      const never = neverHere(one, picks).map((path) => row(path, path, el(document, 'span', { class: 'modranth-entry-icon' }, [icon(document, 16, BOX)])))
      app.body.append(...section(strings.titleCheck, mods('unknown')), ...section(strings.titlePlayer, mods('player')), ...section(strings.titleNever, never), ...section(strings.titleServer, mods('server')))
      if (!app.body.childElementCount) app.body.append(el(document, 'p', { text: strings.noMods }))
      app.footer.append(el(document, 'span', { class: 'grow' }), button(words.close, app.close))
    }

    const leftOut = (one: Session, picks: Picks): Array<Node | string> => {
      const mods = one.mods.filter(({ path, need }) => need === 'player' && !isPicked(picks, path)).length
      const never = neverHere(one, picks).filter((path) => !isPicked(picks, path))
      const others = never.filter((path) => path !== PACKS && path !== SHADERS).length
      const first = mods ? strings.mods({ count: mods }) : ''
      const things = [...(first ? [first] : []), ...(never.includes(PACKS) ? [strings.packs] : []), ...(never.includes(SHADERS) ? [strings.shaders] : []), ...(others ? [strings.others({ count: others })] : [])]
      if (!things.length) return [strings.nothing]
      const all = listed(things)
      const said = first && all.startsWith(first) ? el(document, 'span', {}, [el(document, 'b', { text: first }), all.slice(first.length)]) : el(document, 'span', { text: all })
      return strings.leftOut.parts({ things: said }).map((part) => (part instanceof Node ? part : String(part)))
    }

    api.island({
      id: 'better-export',
      place: () => (session?.top.length && session.form.isOpen() && session.form.tree.parentElement ? { parent: session.form.tree.parentElement, before: session.form.tree } : null),
      render(element, onUnmount) {
        const one = session
        if (!one) return
        element.className = 'modranth-export'
        const side = (label: string, onClick: () => void) => el(document, 'button', { class: 'modranth-export-side', text: label, attrs: { type: 'button' }, onClick })
        const players = side(strings.players, () => toPlayers(one))
        const server = side(strings.server, () => void toServer(one))
        const said = el(document, 'span', { class: 'modranth-export-said', attrs: { role: 'status' } })
        const text = el(document, 'div', { attrs: { role: 'status' } })
        const show = button(strings.show, () => showThem(one), 'small')
        const again = button(strings.again, () => void toServer(one), 'small')
        const note = el(document, 'div', { class: 'modranth-export-note' }, [text, show, again])
        const loginText = el(document, 'div', { attrs: { role: 'status' } })
        const loginNames = () => one.logins.filter((path) => isPicked(one.form.picks(), path))
        const loginOut = button(strings.leaveOut, () => void apply(one, loginNames().reduce((picks, path) => withPick(picks, path, false), one.form.picks())), 'small')
        const login = el(document, 'div', { class: 'modranth-export-note modranth-export-login' }, [el(document, 'span', { class: 'modranth-dot' }), loginText, loginOut])
        element.append(el(document, 'div', { class: 'modranth-export-row' }, [el(document, 'div', { class: 'modranth-export-sides', attrs: { role: 'group', 'aria-label': strings.audience } }, [players, server]), said]), note, login)
        let drawn = ''
        draw = () => {
          if (!one.form.isOpen()) return
          const picks = one.form.picks()
          const now = JSON.stringify([one.audience, one.state, picks, one.logins, one.restored])
          if (now === drawn) return
          drawn = now
          const isServer = one.audience === 'server'
          players.setAttribute('aria-pressed', String(!isServer))
          server.setAttribute('aria-pressed', String(isServer))
          const version = one.kept?.sides.players?.version
          const isSame = !isServer && one.restored && samePicks(picks, one.restored)
          said.textContent = isServer ? strings.onlyPack : isSame ? (version ? strings.same({ version }) : strings.sameNoVersion) : ''
          note.hidden = !isServer && one.state === 'idle'
          show.hidden = !isServer
          again.hidden = isServer || one.state !== 'failed'
          if (isServer) {
            const count = one.mods.filter(({ path, need }) => need === 'unknown' && isPicked(picks, path)).length
            text.replaceChildren(el(document, 'p', {}, leftOut(one, picks)), ...(count ? [el(document, 'p', {}, [el(document, 'b', { text: strings.check({ count }) }), ' ', strings.checkWhy({ count })])] : []))
          } else text.replaceChildren(...(one.state === 'idle' ? [] : [el(document, 'p', { text: one.state === 'reading' ? strings.reading : strings.failed })]))
          const files = loginNames()
          login.hidden = !files.length
          if (files.length) loginText.replaceChildren(el(document, 'p', { attrs: { title: listed(files) } }, strings.login.parts({ files: el(document, 'b', { text: listed(files) }) }).map((part) => (part instanceof Node ? part : String(part)))), el(document, 'p', { text: strings.loginWhy }))
        }
        draw()
        onUnmount(() => {
          draw = () => {}
        })
      },
    })

    const look = () => {
      const { path, params } = api.route()
      const dialog = path.startsWith('/instance/') && params.id ? findDialog(api) : null
      if (!dialog || !params.id) {
        unreadable = null
        return
      }
      if (session?.form.dialog !== dialog || !session.form.isOpen()) {
        if (unreadable === dialog) return
        const form = openForm(api, dialog)
        if (!form) {
          unreadable = dialog
          api.report('the export window could not be read')
          return
        }
        session = begin(params.id, form)
      }
      const one = session
      if (!one.top.length && one.form.entries().length) {
        one.top = [...one.form.entries()]
        void start(one)
      }
      draw()
    }
    api.onDomChange(look)
    look()

    api.answerIpc(EXPORT, ({ args }) => {
      const one = session
      const sent = args as { instanceId?: unknown; includedOverrides?: unknown; excludedOverrides?: unknown; versionId?: unknown; description?: unknown } | undefined
      if (!one || sent?.instanceId !== one.instance || !Array.isArray(sent.includedOverrides) || !Array.isArray(sent.excludedOverrides)) return undefined
      const picks = one.form.picks()
      if (!samePicks(picks, { included: sent.includedOverrides, excluded: sent.excludedOverrides })) return undefined
      void remember(one, picks, String(sent.versionId ?? ''), String(sent.description ?? ''))
      return undefined
    })
    const remember = async (one: Session, picks: Picks, version: string, description: string) => {
      const { audience, instance } = one
      const nested = [...picks.included, ...picks.excluded].filter((path) => path.includes('/'))
      const side: Side = { ...picks, version, seen: one.top.map(({ path }) => path), projects: {}, mods: audience === 'server' ? one.mods.map(({ key }) => key) : [] }
      keep(api, instance, audience, description, side)
      report.exports++
      if (!nested.length) return
      try {
        const projects = new Map((await readItems(instance)).map((item) => [pathOf(item), item.project?.id]))
        side.projects = Object.fromEntries(nested.flatMap((path) => (projects.get(path) ? [[path, projects.get(path) ?? '']] : [])))
        keep(api, instance, audience, description, side)
      } catch (e) {
        failed('projects of the picks not read', e)
      }
    }
    api.onDispose(() => {
      const one = session
      session = null
      if (one?.form.isOpen() && one.audience === 'server' && one.sides.players) one.form.pick(one.sides.players)
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
