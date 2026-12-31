import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { BOX } from '../../shared/icons.ts'
import { button, entryIcon, openWindow, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { entryNamed, isForPlayers, isGone, lookThrough, modsOf, PACKS, pathOf, SHADERS, type List, type ListedItem, type Mod } from './files.ts'
import { findDialog, openForm, type Form } from './form.ts'
import { keep, keptFor, type Audience, type Kept } from './kept.ts'
import { isPicked, picksAgain, samePicks, topOf, withMoves, withPick, type Entry, type Move, type Picks, type Side } from './picks.ts'
import { strings } from './strings.ts'

const ITEMS = 'plugin:instance|instance_get_content_items'
const PACK = 'plugin:instance|instance_get_linked_modpack_content'
const FILES = 'plugin:instance|instance_get_pack_export_candidates'
const EXPORT = 'plugin:instance|instance_export_mrpack'
const SAVE = 'plugin:dialog|save'
const TIME_TO_READ_MS = 1000

interface Sent {
  instanceId?: unknown
  exportLocation?: unknown
  includedOverrides?: unknown
  excludedOverrides?: unknown
  versionId?: unknown
  description?: unknown
}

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
  logins: Set<string>
  unread: Set<string>
  copies: Set<string>
  warned: Map<string, number>
  compared: Promise<void>
  looked: Promise<void>
  lookedThrough(): void
  isSaving: boolean
  savedAt: number
  target: unknown
  state: 'idle' | 'reading' | 'stopped' | 'failed'
}

interface Told {
  one: Session
  audience: Audience
  picks: Picks
  sent: Sent
  files: string[]
  folders: string[]
}

const report = { opened: 0, restored: 0, moved: 0, exports: 0, players: 0, unknown: 0, logins: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    let session: Session | null = null
    let notOurs = findDialog(api)
    let remembered = Promise.resolve()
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
    const inPack = (paths: Iterable<string>, picks: Picks) => [...paths].filter((path) => isPicked(picks, path)).sort()
    const without = (paths: Iterable<string>, picks: Picks) => inPack(paths, picks).reduce((left, path) => withPick(left, path, false), picks)
    const apply = async (one: Session, wanted: Picks): Promise<boolean> => {
      const picks = one.isSaving ? without(one.copies, wanted) : wanted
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
        const known = lists.get(folder) ?? api.appCommand<Entry[]>(FILES, { instanceId: instance, parent: folder })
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
      return { instance, form, kept, list, top: [], audience: 'players', sides: {}, restored: null, mods: [], filled: new Set(), logins: new Set(), unread: new Set(), copies: new Set(), warned: new Map(), compared: Promise.resolve(), looked, lookedThrough, isSaving: false, savedAt: 0, target: null, state: 'idle' }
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
      one.unread.clear()
      await lookThrough(one.top, one.list, {
        login(path) {
          one.logins.add(path)
          draw()
        },
        copy(path) {
          one.copies.add(path)
          if (one.isSaving && isLive(one)) void apply(one, one.form.picks())
        },
        unread(folder) {
          one.unread.add(folder)
          draw()
        },
      })
      report.logins = one.logins.size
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
      app.body.classList.add('modranth-export-list')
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
        const loginOut = button(strings.leaveOut, () => void apply(one, without(one.logins, one.form.picks())), 'small')
        const lookAgain = button(strings.again, () => void lookForFiles(one), 'small')
        const login = el(document, 'div', { class: 'modranth-export-note modranth-export-login' }, [el(document, 'span', { class: 'modranth-dot' }), loginText, loginOut, lookAgain])
        let isSeen = false
        const warned = () => {
          if (isSeen) for (const path of inPack([...one.logins, ...one.unread], one.form.picks())) if (!one.warned.has(path)) one.warned.set(path, Date.now())
        }
        const seen = new IntersectionObserver((changes) => {
          isSeen = !!changes.at(-1)?.isIntersecting
          warned()
        }, { threshold: 0.9 })
        seen.observe(login)
        element.append(el(document, 'div', { class: 'modranth-export-row' }, [el(document, 'div', { class: 'modranth-export-sides', attrs: { role: 'group', 'aria-label': strings.audience } }, [players, server]), said]), login, note)
        let drawn = ''
        draw = () => {
          if (!one.form.isOpen()) return
          const picks = one.form.picks()
          const now = JSON.stringify([one.audience, one.state, picks, ...[one.logins, one.unread].map((paths) => [...paths]), one.restored])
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
          const files = inPack(one.logins, picks)
          const folders = inPack(one.unread, picks)
          login.hidden = !files.length && !folders.length
          loginOut.hidden = !files.length
          lookAgain.hidden = !folders.length
          loginText.replaceChildren(
            ...(files.length ? [el(document, 'p', { attrs: { title: listed(files) } }, strings.login.parts({ files: el(document, 'b', { text: listed(files) }) })), el(document, 'p', { text: strings.loginWhy })] : []),
            ...(folders.length ? [el(document, 'p', {}, strings.unread.parts({ folders: el(document, 'b', { text: listed(folders) }) }))] : []),
          )
          warned()
        }
        draw()
        onUnmount(() => {
          draw = () => {}
          seen.disconnect()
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
      one.savedAt = Date.now()
      if (one.state === 'reading') one.state = 'stopped'
      void apply(one, one.form.picks())
      return one.looked.then(() => one.compared)
    })
    api.afterCommand(SAVE, () => {
      const one = session
      if (!one?.form.isOpen()) return
      return (path) => {
        one.isSaving = !!path
        if (path) one.target = path
      }
    })
    api.afterCommand(EXPORT, (args) => {
      const one = session
      const sent = args as Sent | undefined
      if (!one || sent?.instanceId !== one.instance || !Array.isArray(sent.includedOverrides) || !Array.isArray(sent.excludedOverrides)) return
      const { audience, savedAt } = one
      const picks = { included: sent.includedOverrides.map(String), excluded: sent.excludedOverrides.map(String) }
      return () => {
        if (!session || !sent.exportLocation || sent.exportLocation !== one.target) return
        one.target = null
        rememberNext(one, audience, picks, sent)
        void tellUnseen(one, audience, picks, sent, savedAt)
      }
    })

    const tellUnseen = async (one: Session, audience: Audience, picks: Picks, sent: Sent, savedAt: number) => {
      await one.looked
      if (one.unread.size) await lookForFiles(one)
      const unseen = (paths: Iterable<string>) => inPack(paths, picks).filter((path) => (one.warned.get(path) ?? Infinity) > savedAt - TIME_TO_READ_MS)
      const [files, folders] = [unseen(one.logins), unseen(one.unread)]
      if (session && files.length + folders.length) showUnseen({ one, audience, picks, sent, files, folders })
    }
    const showUnseen = (told: Told, hasFailed = false) => {
      const { one, audience, picks, sent, files, folders } = told
      const app = openWindow(api, { title: strings.toldTitle })
      const bold = (text: string) => el(document, 'b', { class: 'modranth-strong', text })
      const pack = () => bold(String(sent.exportLocation).split(/[\\/]/).at(-1) ?? '')
      const count = files.length
      const say = (...lines: Array<Array<Node | string>>) => text.replaceChildren(...lines.map((line) => el(document, 'p', {}, line)))
      const text = el(document, 'div', { class: 'modranth-export-told', attrs: { role: 'status' } })
      const unread = folders.length ? [strings.toldUnread.parts({ folders: bold(listed(folders)), pack: pack() })] : []
      if (hasFailed) say(strings.notReplaced.parts({ files: bold(listed(files)), pack: pack() }), ...unread)
      else say(...(count ? [strings.told.parts({ files: bold(listed(files)), pack: pack() }), [`${strings.toldWhy({ count })} ${strings.replaces}`]] : []), ...unread)
      const again = button(strings.without({ count }), async () => {
        again.disabled = true
        say([strings.exporting])
        const less = without(files, picks)
        try {
          await api.appCommand(EXPORT, { ...sent, includedOverrides: less.included, excludedOverrides: less.excluded })
          rememberNext(one, audience, less, sent)
          say(strings.replaced.parts({ files: bold(listed(files)), pack: pack() }), ...unread)
          again.remove()
        } catch (e) {
          failed('not exported again', e)
          app.close()
          if (session) showUnseen(told, true)
        }
      }, 'main')
      app.body.append(text)
      app.footer.append(el(document, 'span', { class: 'grow' }), button(words.close, app.close), ...(count ? [again] : []))
    }
    const rememberNext = (one: Session, audience: Audience, picks: Picks, { versionId, description }: Sent) => {
      remembered = remembered.then(() => remember(one, audience, picks, String(versionId ?? ''), String(description ?? ''))).catch((e: unknown) => failed('picks not kept', e))
    }
    const remember = async (one: Session, audience: Audience, picks: Picks, version: string, description: string) => {
      const excluded = picks.excluded.filter((path) => !one.copies.has(path))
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
      keep(api, one.instance, audience, description, { included: picks.included, excluded, version, seen: one.top.map(({ path }) => path), projects, mods: audience === 'server' ? one.mods.map(({ key }) => key) : [] })
      report.exports++
    }
    api.onDispose(() => {
      document.removeEventListener('click', nameForServer, true)
      const one = session
      session = null
      if (one?.form.isOpen() && one.audience === 'server' && one.sides.players) one.form.pick(one.sides.players)
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
