import { Refusal, type Args, type Hand } from './api.ts'
import { isoOf, textOf, type App } from './app.ts'
import { changeOptions, changeText, decodeFile, findFile, foldName, list, listInside, MOST_KEPT, moveText, NOT_PLAIN, OPTIONS_QUEUE, readText, showFiles } from './files.ts'
import { jsonError } from './json.ts'
import { ensureFree, ensureInTime, sharingOptions } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { linesOf, OPTIONS, withCustomPreset, withVersion } from './options.ts'
import { hiddenAlready, hideFile, hideName, noteFile, realFile } from './private.ts'
import { REPLACED } from './secrets.ts'
import { nameWithoutServers, NO_SERVERS, readServers, type Servers } from './servers.ts'
import { tomlError } from './toml.ts'

interface Edit {
  find: string
  replace: string
}

type Wish = { edits: Edit[] } | { text: string } | { remove: true }

interface Setting {
  file: string
  line: number
  text: string
}

interface Line {
  line: number
  from: string | null
  to: string | null
}

const TOP_FILES = ['options.txt', 'optionsshaders.txt', 'optionsof.txt']
const TOP_FOLDERS = ['config', 'defaultconfigs', 'kubejs', 'scripts']
const NOT_OPEN = new Set(['mods', 'resourcepacks', 'datapacks', 'versions', 'libraries', 'assets', 'natives', 'logs', 'modrinth_logs', 'crash-reports', 'debug', 'backups', 'screenshots', 'downloads', 'server-resource-packs', 'saves', 'shaderpacks'])
const SAVES_CONFIG = /^saves\/[^/]+\/serverconfig\/./
const SHADER_SETTINGS = /^shaderpacks\/[^/]+\.txt$/i
const CODE = /^(?:kubejs|scripts)\//
const SETTINGS = /\.(?:toml|json[5c]?|hjson|properties|cfg|conf|ini|txt|ya?ml|xml|snbt|mcmeta|mcfunction|config|fm|lang|csv|md)$/i
const CODE_OR_LOG = /\.(?:log|js|ts|zs|groovy)$/i
const LOG = /\.log$/i
const PUT_ASIDE = /\.(?:bak|old|off|disabled)$/i
const BOM = '\uFEFF'
const MOST_FILES = 200
const MOST_FOLDERS = 400
const MOST_LINES = 200
const LONGEST_LINE = 400
const LISTS_AT_ONCE = 8
const MOST_SETTINGS = 40
const MOST_SEARCHED = 2 * 1024 * 1024
const SEARCH_MS = 8000
const SHOWN_SETTING = 200
const ABOUT_KEYS = /key|bind|control|hotkey/i
const KEY = /^key_((?!key\.debug\.)[^:]+):(key\.(?!keyboard\.unknown\b).+|-?[1-9]\d*(?::.+)?)$/
const CHECKED = [['json', jsonError], ['toml', tomlError]] as const
const PRIVATE_NAME = 'A part of this name stands for something private, and it does not lead to a file any more. Call config_files without file for the list, and take the name from there as it is.'
const PRIVATE = 'This would touch or show something private that was replaced before you saw it. Change other lines. This one only the user can change.'

interface Place {
  file: string
  shown: string
}

const isOpenFolder = (name: string) => !name.startsWith('.') && !NOT_OPEN.has(foldName(name))

function isOpen(path: string): boolean {
  if (TOP_FILES.includes(path) || SAVES_CONFIG.test(path) || SHADER_SETTINGS.test(path)) return true
  const [top = '', ...inside] = path.split('/')
  return inside.length > 0 && isOpenFolder(top)
}

const withRealFolder = (wanted: string, { file, shown }: Place): string => {
  const [real, seen] = [file, shown].map((path) => path.slice(0, path.lastIndexOf('/') + 1))
  return seen && wanted.startsWith(seen) ? real + wanted.slice(seen.length) : wanted
}

function readPath(app: App, args: Args, isFile = isText): Place {
  const shown = textOf(args, 'file').replaceAll('\\', '/')
  return { file: checkPath(REPLACED.test(shown) ? realFile(app, textOf(args, 'id'), shown) : shown, isFile), shown }
}

function checkPath(path: string, isFile: (name: string) => boolean): string {
  if (REPLACED.test(path)) throw new Refusal('REFUSED', PRIVATE_NAME)
  if (NOT_PLAIN.test(path) || !isOpen(path)) throw new Refusal('REFUSED', `"${path}" is not one of the files that are open here: ${TOP_FILES.join(', ')}, saves/<world>/serverconfig, shaderpacks/<name>.txt and all folders except those for mods, packs, worlds, logs and pictures.`)
  if (!isFile(path)) throw new Refusal('REFUSED', `"${path}" is not a text file with settings, as its ending says.`)
  return path
}

const noFile = (file: string) => `There is no file "${file}" that an AI can open.`
const isText = (name: string) => SETTINGS.test(name) || CODE_OR_LOG.test(name)
const nameOf = (app: App, path: string, servers: Servers) => hideName(app, nameWithoutServers(path, servers), servers)
const canBeRenamed = (name: string) => isText(name.replace(PUT_ASIDE, ''))

async function readOpenServers(app: App, id: string, { file, shown }: Place): Promise<Servers> {
  const servers = await readServers(app, id)
  if (file === shown && REPLACED.test(nameOf(app, file, servers)) && (await findFile(app, id, file))) throw new Refusal('NOT_FOUND', noFile(file))
  return servers
}

const numbered = new WeakMap<App, Map<string, string[]>>()

function showPath(app: App, id: string, path: string, servers: Servers): string {
  const [real, seen] = [path.split('/'), nameOf(app, path, servers).split('/')]
  const all = numbered.get(app) ?? new Map<string, string[]>()
  numbered.set(app, all)
  const shown = real.length !== seen.length ? seen.join('/') : seen.map((part, i) => {
    if (!REPLACED.test(part)) return part
    const key = `${id}\n${real.slice(0, i).join('/')}\n${part}`
    const alike = all.get(key) ?? []
    if (!alike.includes(real[i] ?? '')) all.set(key, [...alike, real[i] ?? ''])
    const number = (all.get(key) ?? []).indexOf(real[i] ?? '')
    return number ? part.replace(REPLACED, (name) => `${name}#${number + 1}`) : part
  }).join('/')
  noteFile(app, id, path, shown)
  return shown
}

const visibleParts = (shown: string): string[] => shown.split(REPLACED)

async function listFiles(app: App, id: string) {
  const top = await list(app, id, '')
  const isFolder = (name: string) => top.some((one) => one.name === name && one.type === 'directory')
  const found = top.filter(({ name, type }) => type === 'file' && TOP_FILES.includes(name)).map((file) => ({ ...file, path: file.name }))
  const folders = TOP_FOLDERS.filter(isFolder)
  if (isFolder('saves')) folders.push(...(await list(app, id, 'saves').catch(() => [])).filter(({ type }) => type === 'directory').slice(0, MOST_FOLDERS).map(({ name }) => `saves/${name}/serverconfig`))
  const others = top.flatMap(({ name, type }) => (type === 'directory' && !TOP_FOLDERS.includes(name) && isOpenFolder(name) ? [name] : []))
  const inside = [await listInside(app, id, folders), isFolder('shaderpacks') ? (await list(app, id, 'shaderpacks').catch(() => [])).map((file) => ({ ...file, path: `shaderpacks/${file.name}` })).filter(({ path }) => SHADER_SETTINGS.test(path)) : [], await listInside(app, id, others)]
  const byPath = <T extends { path: string }>(all: T[]) => all.sort((a, b) => a.path.localeCompare(b.path))
  return [found, ...inside].flatMap((all) => byPath(all.filter(({ name, type }) => type === 'file' && isText(name))))
}

const squeeze = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

async function findSettings(app: App, id: string, files: Array<Awaited<ReturnType<typeof listFiles>>[number] & { shown: string }>, search: string, servers: Servers) {
  const wanted = squeeze(search)
  const fits = (shown: string) => visibleParts(shown).some((part) => squeeze(part).includes(wanted))
  const found: Setting[] = []
  const open = files.filter(({ path }) => SETTINGS.test(path) && !CODE.test(path)).sort((a, b) => Number(b.path === OPTIONS) - Number(a.path === OPTIONS) || Number(fits(b.shown)) - Number(fits(a.shown)) || (a.size ?? 0) - (b.size ?? 0))
  const until = Date.now() + SEARCH_MS
  let left = MOST_SEARCHED
  let skipped = 0
  while (open.length && found.length < MOST_SETTINGS && Date.now() < until) {
    const some = open.splice(0, LISTS_AT_ONCE).filter(({ size }) => {
      const isSmall = typeof size === 'number' && size <= Math.min(left, MOST_KEPT)
      if (isSmall) left -= size
      else skipped++
      return isSmall
    })
    const texts = await Promise.all(some.map(async ({ path, shown }) => ({ path, shown, text: await decodeFile(app, id, path).catch(() => null) })))
    for (const { path, shown, text } of texts) {
      if (text === null) skipped++
      else found.push(...hideFile(path, text, text, servers, app).replace(BOM, '').split(/\r?\n/).flatMap((line, i) => (fits(line) ? [{ file: shown, line: i + 1, text: line.trim().slice(0, SHOWN_SETTING) }] : [])))
    }
  }
  found.sort((a, b) => Number(b.file === OPTIONS) - Number(a.file === OPTIONS) || a.file.localeCompare(b.file) || a.line - b.line)
  return { settings: found.slice(0, MOST_SETTINGS), moreSettings: Math.max(found.length - MOST_SETTINGS, 0), notSearched: skipped + open.length }
}

async function sameKeys(app: App, id: string, servers: Servers) {
  const text = await readText(app, id, OPTIONS, MOST_KEPT).catch(() => null)
  const uses = new Map<string, string[]>()
  for (const line of hideFile(OPTIONS, text ?? '', text ?? '', servers, app).split(/\r?\n/)) {
    const [, name, key] = line.match(KEY) ?? []
    if (name && key) uses.set(key, [...(uses.get(key) ?? []), name])
  }
  return [...uses].flatMap(([key, names]) => (names.length > 1 ? [{ key, names }] : []))
}

function readWish({ edits, text, remove }: Args): Wish {
  if ([edits !== undefined && edits !== null, typeof text === 'string', remove === true].filter(Boolean).length !== 1) throw new Refusal('BAD_REQUEST', 'Name one of "edits", "text" and "remove".')
  if (remove === true) return { remove }
  const isEdit = (one?: Edit) => typeof one?.find === 'string' && one.find !== '' && typeof one.replace === 'string'
  if (typeof text !== 'string' && !(Array.isArray(edits) && edits.length && edits.every(isEdit))) throw new Refusal('BAD_REQUEST', '"edits" is a list of {find, replace}, find is not empty.')
  const written = typeof text === 'string' ? [text] : (edits as Edit[]).flatMap(({ find, replace }) => [find, replace])
  const name = written.map((part) => part.match(REPLACED)?.[0]).find(Boolean)
  if (name) throw new Refusal('REFUSED', `"${name}" stands for something private that was replaced before you saw it. Writing it would destroy the file. Change other lines with "edits".`)
  if (written.some((part) => part.includes('\0'))) throw new Refusal('BAD_REQUEST', 'Only text can be written.')
  return typeof text === 'string' ? { text } : { edits: edits as Edit[] }
}

function diff(before: string, after: string): Line[] {
  const [a, b] = [before.split(/\r?\n/), after.split(/\r?\n/)]
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const [from, to] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
  return Array.from({ length: Math.max(from.length, to.length) }, (_, i) => ({ line: start + i + 1, from: from[i] ?? null, to: to[i] ?? null })).filter((line) => line.from !== line.to)
}

function findOnce(text: string, wanted: string, nth: string): { find: string; at: number } {
  const lines = wanted.split(/\r?\n/).map((line) => line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const found = [...text.matchAll(new RegExp(lines.join('\\r?\\n'), 'g'))]
  if (!found[0] || found.length > 1) throw new Refusal('BAD_REQUEST', `The text to find is there ${found.length} times, it has to be there exactly once: the ${nth} of "edits".`)
  return { find: found[0][0], at: found[0].index }
}

function withEnds(replace: string, find: string, above: string, below: string): string {
  const ends = find.match(/\r?\n/g) ?? []
  const usual = ends.at(-1) ?? below.match(/\r?\n/)?.[0] ?? above.match(/\r?\n/)?.[0] ?? '\n'
  return replace.split(/\r?\n/).reduce((text, line, i) => text + (ends[i - 1] ?? usual) + line)
}

function carryOut(app: App, file: string, now: string | null, wish: Wish, servers: Servers): { next: string | null; lines: Line[] } {
  if (now === null && !('text' in wish)) throw new Refusal('NOT_FOUND', noFile(file))
  if ('remove' in wish) return { next: null, lines: [] }
  const before = now ?? ''
  const shownOf = (text: string) => hideFile(file, text, before, servers, app)
  const shownAsAsked = (text: string) => hideFile(file, text, text, NO_SERVERS)
  const windows = /\r\n/.test(before) && !/(?<!\r)\n/.test(before)
  const ends = (text: string) => (windows ? text.replace(/\r?\n/g, '\r\n') : text)
  const shown = shownOf(before)
  if ('text' in wish) {
    if (REPLACED.test(shown)) throw new Refusal('REFUSED', PRIVATE)
    const next = (before.startsWith(BOM) && !wish.text.startsWith(BOM) ? BOM : '') + ends(wish.text)
    return { next, lines: diff(shown, shownAsAsked(next)) }
  }
  let next = before
  let seen = shown
  let visibleNow = shownAsAsked(shown)
  const lines: Line[] = []
  for (const [i, edit] of wish.edits.entries()) {
    const { find, at: from } = findOnce(seen, edit.find, `number ${i + 1}`)
    const [above, below] = [seen.slice(0, from), seen.slice(from + find.length)]
    const replace = withEnds(edit.replace, find, above, below)
    const [real, visible] = [next.split('\n'), seen.split('\n')]
    const first = above.split('\n').length - 1
    const isJoined = !/(?:^|\n)$/.test(above + replace)
    const touched = (isJoined ? find : find.replace(/\n$/, '')).split('\n').length
    if (real.length !== visible.length || real.slice(first, first + touched).some((line, i) => line !== visible[first + i])) throw new Refusal('REFUSED', PRIVATE)
    const at = real.slice(0, first).join('\n').length + (above.length - visible.slice(0, first).join('\n').length)
    next = next.slice(0, at) + replace + next.slice(at + find.length)
    seen = above + replace + below
    const after = shownAsAsked(seen)
    lines.push(...diff(visibleNow, after))
    visibleNow = after
  }
  if (shownOf(next) !== shownOf(seen)) throw new Refusal('REFUSED', PRIVATE)
  return { next, lines }
}

const countSharing = async (app: App, instance: AppInstance, file: string) => (file === OPTIONS ? (await sharingOptions(app, instance)).length : 0)
const showSharing = (shared: number) => shared > 1 && { shared }

export const configHands = (app: App): Record<string, Hand> => ({
  async configs(args) {
    const { id } = await readInstance(app, args)
    const search = typeof args.search === 'string' ? args.search.toLowerCase() : ''
    const servers = await readServers(app, id)
    const all = (await listFiles(app, id)).map((file) => ({ ...file, shown: showPath(app, id, file.path, servers) }))
    const inside = squeeze(search) ? await findSettings(app, id, all, search, servers) : {}
    const same = ABOUT_KEYS.test(search) ? await sameKeys(app, id, servers) : []
    const found = all.filter(({ shown }) => visibleParts(shown).some((part) => part.toLowerCase().includes(search)))
    const more = found.length - MOST_FILES
    return hiddenAlready({ files: found.slice(0, MOST_FILES).map(({ shown, size, modified }) => ({ file: shown, size: size ?? null, at: isoOf(modified) })), ...(more > 0 && { more }), ...inside, ...(same.length && { sameKeys: same }) }, 'files', 'settings', 'sameKeys')
  },
  async config(args) {
    const instance = await readInstance(app, args)
    const place = readPath(app, args)
    const { file } = place
    const servers = await readOpenServers(app, instance.id, place)
    const text = await readText(app, instance.id, file)
    if (text === null) throw new Refusal('NOT_FOUND', noFile(file))
    const shown = hideFile(file, text, text, servers, app).replace(BOM, '').replaceAll('\r\n', '\n')
    const cut = shown.length > MOST_KEPT
    return hiddenAlready({ file: place.shown, text: cut ? shown.slice(0, shown.lastIndexOf('\n', MOST_KEPT) + 1 || MOST_KEPT) : shown, cut, ...showSharing(await countSharing(app, instance, file)) }, 'text')
  },
  async configEdit(args) {
    const place = readPath(app, args)
    const { file, shown } = place
    if (LOG.test(file)) throw new Refusal('REFUSED', `"${file}" is a log. An AI may read it here, but only the user may change it.`)
    const wish = readWish(args)
    const id = textOf(args, 'id')
    const look = async () => {
      const instance = await readInstance(app, args)
      const shared = await countSharing(app, instance, file)
      if (shared && 'remove' in wish) throw new Refusal('REFUSED', 'The app shares the game settings and writes this file again before the next start, so removing it changes nothing. Change single lines.')
      if (args.apply === true) await ensureFree(app, instance)
      const servers = await readOpenServers(app, instance.id, place)
      const now = await readText(app, instance.id, file, MOST_KEPT)
      const { next: asked, lines } = carryOut(app, file, now, wish, servers)
      const next = file === OPTIONS && asked !== null ? withVersion(withCustomPreset(asked, now, instance.game_version), now) : asked
      if (file === OPTIONS && asked !== null && linesOf(asked).get('version') !== linesOf(now).get('version')) throw new Refusal('REFUSED', 'The line "version" belongs to the game. Leave it as it is.')
      if (asked !== null && next !== null && next !== asked) lines.push(...diff(asked, next))
      if (next !== null && new TextEncoder().encode(next).length > MOST_KEPT) throw new Refusal('REFUSED', `The file would be larger than ${MOST_KEPT / 1024} KB.`)
      const [kind = '', errorIn = null] = CHECKED.find(([ending]) => file.toLowerCase().endsWith(`.${ending}`)) ?? []
      const wrong = errorIn && next !== null && (now === null || !errorIn(now)) ? errorIn(next) : null
      if (wrong) throw new Refusal('BAD_REQUEST', `The file would not be valid ${kind.toUpperCase()} any more: line ${wrong}. Nothing was changed.`)
      const part = (text: string | null) => text?.slice(0, LONGEST_LINE) ?? null
      return { instance, shared, now, next, lines: lines.slice(0, MOST_LINES).map(({ line, from, to }) => ({ line, from: part(from), to: part(to) })) }
    }
    const { instance, shared, now, next, lines } = await app.alone(id, look)
    app.consent.ensureMay(['files'], args)
    if (args.apply !== true || now === next) return hiddenAlready({ file: shown, lines, applied: false, ...(now === next && { same: true }), ...showSharing(shared) }, 'lines')
    await app.consent.allow(['files'], instance, args)
    const change = async () => {
      ensureInTime(args)
      const late = await look()
      if (late.now === late.next) return { file: shown, lines: [], applied: false, same: true, ...showSharing(late.shared) }
      const stays = file === OPTIONS ? await changeOptions(app, late.instance, late.now, late.next, args) : await changeText(app, late.instance, file, late.now, late.next, args).then(() => [])
      return hiddenAlready({ file: shown, lines: late.lines, applied: true, ...showSharing(late.shared), ...(stays.length && { stays }) }, 'lines')
    }
    return app.alone(id, () => (file === OPTIONS ? app.alone(OPTIONS_QUEUE, change) : change()))
  },
  async renameFile(args) {
    const place = readPath(app, args, canBeRenamed)
    const { file, shown } = place
    const id = textOf(args, 'id')
    const to = textOf(args, 'to').replaceAll('\\', '/')
    const next = checkPath(withRealFolder(to, place), canBeRenamed)
    if ([file, next].some((path) => LOG.test(path))) throw new Refusal('REFUSED', 'A log keeps its name.')
    if ([file, next].includes(OPTIONS)) throw new Refusal('REFUSED', `The game and the app look for ${OPTIONS} under this name and write a new one when it is gone. Change single lines in it.`)
    const look = async () => {
      const instance = await readInstance(app, args)
      if (args.apply === true) await ensureFree(app, instance)
      await readOpenServers(app, id, place)
      const found = await findFile(app, id, file, Infinity)
      const there = await findFile(app, id, next, Infinity)
      const isDone = !found && !!there
      if (!found && !(isDone && args.apply === true)) throw new Refusal('NOT_FOUND', noFile(file))
      if (found && there) throw new Refusal('EXISTS', `There is a file "${to}" already. Take another name.`)
      const folder = next.slice(0, next.lastIndexOf('/'))
      if (found && folder && folder !== file.slice(0, file.lastIndexOf('/'))) await list(app, id, folder).catch(() => {
        throw new Refusal('NOT_FOUND', `There is no folder "${to.slice(0, to.lastIndexOf('/'))}" in this instance.`)
      })
      const text = found && (found.size ?? 0) <= MOST_KEPT ? await decodeFile(app, id, file) : null
      return { instance, isDone, text }
    }
    const { instance, isDone, text } = await app.alone(id, look)
    const answer = (applied: boolean) => ({ applied, was: shown, now: to, ...(text === null && !isDone && { notes: ['"Put back" does not bring back the old name, because the file is too large to be kept. Rename it back instead.'] }) })
    app.consent.ensureMay(['files'], args)
    if (args.apply !== true || isDone) return answer(isDone)
    await app.consent.allow(['files'], instance, args)
    return app.alone(id, async () => {
      ensureInTime(args)
      const late = await look()
      if (!late.isDone) await moveText(app, late.instance, file, next, late.text, args)
      showFiles(app, id)
      return answer(true)
    })
  },
})
