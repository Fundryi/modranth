import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { BOX } from '../../shared/icons.ts'
import { button, entryIcon, openWindow, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { entryNamed, isForPlayers, isGone, lookThrough, modsOf, PACKS, pathOf, SHADERS, type Found, type List, type ListedItem, type Mod } from './files.ts'
import { findDialog, openForm, type Form } from './form.ts'
import { keep, keptFor, type Audience, type Kept } from './kept.ts'
import { isPicked, picksAgain, samePicks, topOf, withMoves, withPick, type Entry, type Move, type Picks, type Side } from './picks.ts'
import { strings } from './strings.ts'

const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const FILES = 'plugin:instance|instance_get_pack_export_candidates'
const EXPORT = 'plugin:instance|instance_export_mrpack'
const SAVE = 'plugin:dialog|save'

type Sent = Record<'instanceId' | 'exportLocation' | 'versionId', string> & Record<'includedOverrides' | 'excludedOverrides', string[]> & { description: string | null }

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
  found: Found
  compared: Promise<void>
  looked: Promise<void>
  lookedThrough(): void
  isSaving: boolean
  state: 'idle' | 'reading' | 'stopped' | 'failed'
}

const report = { opened: 0, restored: 0, moved: 0, exports: 0, players: 0, unknown: 0, logins: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let session: Session | null = null
    let notOurs = findDialog(api)
    let remembered = Promise.resolve()
    let isOn = true
    const messages = new Map<string, { close(): void; takenOut: string[] }>()
    let draw = () => {}
    useStyles(api)

    const isLive = (one: Session) => session === one && one.form.isOpen()
    const failed = (what: string, e: unknown) => {
      report.lastError = message(e)
      api.report(`${what} (${message(e)})`)
    }
    const readItems = async ({ instance, top }: Session): Promise<ListedItem[]> => {
      const [pack, own] = await Promise.all([PACK, ITEMS].map((command) => api.appCommand<ListedItem[]>(command, { instanceId: instance })))
      return [...(pack ?? []), ...(own ?? [])].map((item) => {
        const path = pathOf(item)
        const folder = topOf(path)
        return { ...item, file_path: (entryNamed(folder, top)?.path ?? folder) + path.slice(folder.length) }
      })
    }
    const listFiles = (instanceId: string, parent: string | null) => api.appCommand<Entry[]>(FILES, { instanceId, parent })
    const inPack = (paths: string[], picks: Picks) => paths.filter((path) => isPicked(picks, path)).sort()
    const without = (paths: string[], picks: Picks) => inPack(paths, picks).reduce((left, path) => withPick(left, path, false), picks)
    const apply = async (one: Session, wanted: Picks): Promise<boolean> => {
      const picks = one.isSaving ? without(one.found.copies, wanted) : wanted
      const before = one.form.picks()
      one.form.pick(picks)
      await Promise.resolve()
      if (!isLive(one)) return false
      const isTaken = samePicks(one.form.picks(), picks)
      if (!isTaken) {
        api.report('the export window did not take the picks')
        one.form.pick(before)
      }
      draw()
      return isTaken
    }
    const movesFor = async (one: Session, side: Side): Promise<Move[]> => {
      const nested = [...side.included, ...side.excluded].filter((path) => path.includes('/') && one.top.some((entry) => entry.path === topOf(path)))
      const isAway = await Promise.all(nested.map((path) => isGone(path, one.top, one.list)))
      const gone = nested.filter((_, i) => isAway[i])
      if (!gone.length) return []
      const items = gone.some((path) => side.projects[path]) ? await readItems(one) : []
      const ruled = new Set(nested)
      return gone.map((from) => {
        const project = side.projects[from]
        const next = project && items.find((item) => item.project?.id === project && topOf(pathOf(item)) === topOf(from) && !ruled.has(pathOf(item)))
        return { from, to: next ? pathOf(next) : null }
      })
    }

    const begin = (instance: string, form: Form): Session => {
      const lists = new Map<string, Promise<Entry[]>>()
      const list: List = (folder) => {
        const known = lists.get(folder) ?? listFiles(instance, folder)
        lists.set(folder, known)
        known.catch(() => lists.delete(folder))
        return known
      }
      const kept = keptFor(api, instance)
      if (kept) form.fill(kept.version, kept.description)
      void list('config')
      report.opened++
      let lookedThrough = () => {}
      const looked = new Promise<void>((resolve) => {
        lookedThrough = resolve
      })
      return { instance, form, kept, list, top: [], audience: 'players', sides: {}, restored: null, mods: [], filled: new Set(), found: { logins: [], copies: [], unread: [] }, compared: Promise.resolve(), looked, lookedThrough, isSaving: false, state: 'idle' }
    }
    const compare = async (one: Session, side: Side) => {
      one.restored = picksAgain(side, one.top)
      report.restored++
      void apply(one, one.restored)
      try {
        const moves = await movesFor(one, side)
        if (!isLive(one) || !moves.length) return
        report.moved += moves.length
        one.restored = withMoves(one.restored, moves)
        await apply(one, withMoves(one.form.picks(), moves))
      } catch (e) {
        failed('last picks not compared', e)
        one.restored = null
      }
    }
    const lookForFiles = async (one: Session) => {
      one.found = await lookThrough(one.top, one.list)
      report.logins = one.found.logins.length
      if (one.isSaving && isLive(one)) void apply(one, one.form.picks())
      draw()
    }
    const start = (one: Session) => {
      void lookForFiles(one).then(one.lookedThrough)
      const side = one.kept?.sides.players
      if (side) one.compared = compare(one, side)
    }

    const switchTo = async (one: Session, audience: Audience, picks: Picks): Promise<boolean> => {
      const left = one.form.picks()
      if (!(await apply(one, picks))) return false
      one.sides[one.audience] = left
      one.audience = audience
      return true
    }
    const toPlayers = async (one: Session) => {
      if (one.audience === 'server' && one.sides.players && (await switchTo(one, 'players', one.sides.players))) draw()
    }
    const serverPicks = async (one: Session): Promise<Picks> => {
      const side = one.kept?.sides.server
      const filesIn = async (name: string) => {
        const folder = entryNamed(name, one.top)
        return folder ? one.list(folder.path) : []
      }
      const [items, mods, packs, shaders, moves] = await Promise.all([readItems(one), filesIn('mods'), filesIn(PACKS), filesIn(SHADERS), side ? movesFor(one, side) : [], one.compared])
      one.mods = modsOf(items, mods)
      one.filled = new Set([...(packs.length ? [PACKS] : []), ...(shaders.length ? [SHADERS] : [])])
      report.players = one.mods.filter(({ need }) => need === 'player').length
      report.unknown = one.mods.filter(({ need }) => need === 'unknown').length
      const known = new Set([...(side?.seen ?? []), ...(side?.mods ?? [])])
      const out = [...one.top.map(({ path }) => path).filter((path) => isForPlayers(path) && !known.has(path)), ...one.mods.filter(({ key, need }) => need === 'player' && !known.has(key)).map(({ path }) => path)]
      return out.reduce((picks, path) => withPick(picks, path, false), side ? withMoves(picksAgain(side, one.top), moves) : one.form.picks())
    }
    const toServer = async (one: Session) => {
      if (one.audience === 'server' || one.state === 'reading' || !one.top.length) return
      one.state = 'reading'
      draw()
      try {
        const next = one.sides.server ?? (await serverPicks(one))
        if (!isLive(one) || one.state !== 'reading') return
        if (!(await switchTo(one, 'server', next))) throw new Error('picks not taken')
        one.state = 'idle'
        draw()
      } catch (e) {
        failed('mods not read', e)
        if (one.state === 'reading') one.state = 'failed'
        if (isLive(one)) draw()
      }
    }

    const neverHere = (one: Session, picks: Picks) => {
      const before = one.sides.players ?? picks
      return one.top.map(({ path }) => path).filter((path) => isForPlayers(path) && ([PACKS, SHADERS].includes(path.toLowerCase()) ? one.filled.has(path.toLowerCase()) : isPicked(before, path) || isPicked(picks, path)))
    }

    const showThem = (one: Session) => {
      const picks = one.form.picks()
      const app = openWindow(api, { title: strings.title })
      app.body.classList.add('modranth-export-list', 'modranth-sections')
      const row = (path: string, name: string, picture: HTMLElement, isOff = false) => {
        const state = el(document, 'span', { class: 'modranth-status', attrs: { role: 'status' } })
        const act = button('', () => {
          const now = one.form.picks()
          void apply(one, withPick(now, path, !isPicked(now, path))).then(update)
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
      const never = neverHere(one, picks).filter((path) => !isPicked(picks, path)).map((path) => path.toLowerCase())
      const others = never.filter((path) => path !== PACKS && path !== SHADERS).length
      const first = mods ? strings.mods({ count: mods }) : ''
      const things = [...(first ? [first] : []), ...(never.includes(PACKS) ? [strings.packs] : []), ...(never.includes(SHADERS) ? [strings.shaders] : []), ...(others ? [strings.others({ count: others })] : [])]
      if (!things.length) return [strings.nothing]
      const all = listed(things)
      const said = first && all.startsWith(first) ? el(document, 'span', {}, [el(document, 'b', { text: first }), all.slice(first.length)]) : el(document, 'span', { text: all })
      return strings.leftOut.parts({ things: said })
    }

    const panel = api.island({
      id: 'better-export',
      place: () => (session?.top.length && session.form.isOpen() && session.form.tree.parentElement ? { parent: session.form.tree.parentElement, before: session.form.tree } : null),
      render(element, onUnmount) {
        const one = session
        if (!one) return
        element.className = 'modranth-export'
        const side = (label: string, onClick: () => void) => el(document, 'button', { class: 'modranth-export-side', text: label, attrs: { type: 'button' }, onClick })
        const players = side(strings.players, () => void toPlayers(one))
        const server = side(strings.server, () => void toServer(one))
        const said = el(document, 'span', { class: 'modranth-export-said', attrs: { role: 'status' } })
        const text = el(document, 'div', { attrs: { role: 'status' } })
        const show = button(strings.show, () => showThem(one), 'small')
        const again = button(strings.again, () => void toServer(one), 'small')
        const note = el(document, 'div', { class: 'modranth-export-note' }, [text, show, again])
        const loginText = el(document, 'div', { attrs: { role: 'status' } })
        const loginOut = button(strings.leaveOut, () => void apply(one, without(one.found.logins, one.form.picks())), 'small')
        const lookAgain = button(strings.again, () => void lookForFiles(one), 'small')
        const login = el(document, 'div', { class: 'modranth-export-note modranth-export-login' }, [el(document, 'span', { class: 'modranth-dot' }), loginText, loginOut, lookAgain])
        element.append(el(document, 'div', { class: 'modranth-export-row' }, [el(document, 'div', { class: 'modranth-export-sides', attrs: { role: 'group', 'aria-label': strings.audience } }, [players, server]), said]), login, note)
        let drawn = ''
        draw = () => {
          if (!one.form.isOpen()) return
          const picks = one.form.picks()
          const now = JSON.stringify([one.audience, one.state, picks, one.found, one.restored])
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
          again.hidden = isServer || one.state === 'reading'
          if (isServer) {
            const count = one.mods.filter(({ path, need }) => need === 'unknown' && isPicked(picks, path)).length
            text.replaceChildren(el(document, 'p', {}, leftOut(one, picks)), ...(count ? [el(document, 'p', {}, [el(document, 'b', { text: strings.check({ count }) }), ' ', strings.checkWhy({ count })])] : []))
          } else text.replaceChildren(...(one.state === 'idle' ? [] : [el(document, 'p', { text: strings[one.state] })]))
          const files = inPack(one.found.logins, picks)
          const folders = inPack(one.found.unread, picks)
          login.hidden = !files.length && !folders.length
          loginOut.hidden = !files.length
          lookAgain.hidden = !folders.length
          loginText.replaceChildren(
            ...(files.length ? [el(document, 'p', { attrs: { title: listed(files) } }, strings.login.parts({ files: el(document, 'b', { text: listed(files) }) })), el(document, 'p', { text: strings.loginWhy })] : []),
            ...(folders.length ? [el(document, 'p', {}, strings.unread.parts({ folders: el(document, 'b', { text: listed(folders) }) }))] : []),
          )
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
        notOurs = null
        return
      }
      if (session?.form.dialog !== dialog || !session.form.isOpen()) {
        if (notOurs === dialog) return
        const form = openForm(api, dialog)
        if (!form) {
          notOurs = dialog
          api.report('the export window could not be read')
          return
        }
        session = begin(params.id, form)
      }
      const one = session
      if (!one.top.length && one.form.entries().length) {
        one.top = [...one.form.entries()]
        start(one)
        panel.refresh()
      }
      draw()
    }
    api.onDomChange(look)
    look()

    const nameForServer = ({ target }: Event) => {
      if (session?.audience !== 'server' || !session.form.isOpen() || !session.form.isExport(target)) return
      const back = session.form.rename((name) => strings.fileName({ name }).trim())
      window.addEventListener('click', back, { once: true })
      api.after(0, back)
    }
    document.addEventListener('click', nameForServer, true)

    api.beforeCommand(SAVE, () => {
      const one = session
      if (!one?.form.isOpen()) return null
      one.isSaving = true
      if (one.state === 'reading') one.state = 'stopped'
      void apply(one, one.form.picks())
      return one.looked.then(() => one.compared)
    })
    api.afterCommand(SAVE, () => {
      const one = session
      if (!one?.form.isOpen()) return
      return (path) => {
        one.isSaving = !!path
      }
    })
    api.afterCommand(EXPORT, (args) => {
      const sent = args as Sent
      const isByAi = sent.description === null
      if (isByAi) return
      const picks = { included: sent.includedOverrides, excluded: sent.excludedOverrides }
      const one = session?.instance === sent.instanceId ? session : null
      const audience = one?.audience
      return () => {
        if (!isOn) return
        if (one && audience) remembered = remembered.then(() => remember(one, audience, picks, sent)).catch((e: unknown) => failed('picks not kept', e))
        void lookIntoPack(sent, picks)
      }
    })

    const lookIntoPack = async (sent: Sent, picks: Picks) => {
      const { instanceId, exportLocation } = sent
      const before = messages.get(exportLocation)
      const takenOut = before?.takenOut ?? []
      if (!takenOut.length) before?.close()
      const mine = { close() {}, takenOut: [] as string[] }
      messages.set(exportLocation, mine)
      const found = await listFiles(instanceId, null).then((top) => lookThrough(top, (folder) => listFiles(instanceId, folder)), () => ({ logins: [], unread: picks.included }))
      if (messages.get(exportLocation) !== mine) return
      before?.close()

      const files = inPack(found.logins, picks)
      const folders = inPack(found.unread, picks)
      const count = files.length
      const bold = (...names: string[]) => el(document, 'b', { class: 'modranth-strong', text: listed(names) })
      const name = exportLocation.split(/[\\/]/).at(-1) ?? ''
      const show = (hasFailed = false) => {
        const again = button(strings.without({ count }), () => {
          again.disabled = true
          again.textContent = strings.exporting
          mine.takenOut = files
          const { included, excluded } = without(files, picks)
          api.appCommand(EXPORT, { ...sent, includedOverrides: included, excludedOverrides: excluded }).catch((e: unknown) => {
            failed('not exported again', e)
            mine.takenOut = []
            mine.close()
            if (messages.get(exportLocation) === mine) show(true)
          })
        }, 'main')
        const lines = [
          ...(hasFailed ? [strings.notReplaced.parts({ files: bold(...files), pack: bold(name) })] : []),
          ...(count && !hasFailed ? [strings.told.parts({ count, files: bold(...files), pack: bold(name) }), [strings.toldWhy({ count })]] : []),
          ...(!count && takenOut.length ? [strings.replaced.parts({ files: bold(...takenOut), pack: bold(name) })] : []),
          ...(folders.length ? [strings.toldUnread.parts({ folders: bold(...folders), pack: bold(name) })] : []),
        ]
        if (!lines.length) return
        const app = openWindow(api, { title: count + folders.length ? strings.toldTitle : strings.replacedTitle })
        mine.close = app.close
        app.body.append(el(document, 'div', { class: 'modranth-export-told' }, lines.map((line) => el(document, 'p', {}, line))))
        app.footer.append(el(document, 'span', { class: 'grow' }), button(words.close, app.close), ...(count ? [again] : []))
      }
      show()
    }
    const remember = async (one: Session, audience: Audience, picks: Picks, { versionId: version, description }: Sent) => {
      const excluded = picks.excluded.filter((path) => !one.found.copies.includes(path))
      const known = new Map<string, string | undefined>(one.mods.map(({ path, key }) => [path, key === path ? undefined : key]))
      const nested = [...picks.included, ...excluded].filter((path) => /^(?:mods|resourcepacks|shaderpacks|datapacks)\//i.test(path))
      if (nested.some((path) => !known.has(path))) {
        try {
          for (const item of await readItems(one)) known.set(pathOf(item), item.project?.id)
        } catch (e) {
          failed('projects of the picks not read', e)
        }
      }
      const projects = Object.fromEntries(nested.flatMap((path) => {
        const project = known.get(path)
        return project ? [[path, project]] : []
      }))
      keep(api, one.instance, audience, description ?? '', { included: picks.included, excluded, version, seen: one.top.map(({ path }) => path), projects, mods: audience === 'server' ? one.mods.map(({ key }) => key) : [] })
      report.exports++
    }
    api.onDispose(() => {
      document.removeEventListener('click', nameForServer, true)
      const one = session
      session = null
      isOn = false
      messages.clear()
      if (one?.form.isOpen() && one.audience === 'server' && one.sides.players) one.form.pick(one.sides.players)
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
