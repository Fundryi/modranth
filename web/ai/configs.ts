import { redact } from '../modules/shared/redact.ts'
import { Refusal, type Args, type Hand } from './api.ts'
import { isoOf, textOf, type App } from './app.ts'
import { changeText, list, MOST_KEPT, readText } from './files.ts'
import { jsonError } from './json.ts'
import { ensureFree, sharesWithOthers } from './guards.ts'
import { readInstance } from './instances.ts'

interface Edit {
  find: string
  replace: string
}

type Wish = { edits: Edit[] } | { text: string } | { remove: true }

interface Line {
  line: number
  from: string | null
  to: string | null
}

const TOP_FILES = ['options.txt', 'optionsshaders.txt', 'optionsof.txt']
const TOP_FOLDERS = ['config', 'defaultconfigs', 'kubejs', 'scripts']
const PLACE = /^(?:options(?:shaders|of)?\.txt|(?:config|defaultconfigs|kubejs|scripts|saves\/[^/]+\/serverconfig)\/.+)$/
const NOT_PLAIN = /^\/|[:\x00-\x1f]|(?:^|\/)\.{0,2}(?:\/|$)|[. ](?:\/|$)/
const CODE = /^(?:kubejs|scripts)\/|\.(?:[cm]?[jt]s|zs|groovy|kts?|py|lua|rb|java|jar|class|sh|bat|cmd|ps1|vbs|exe|dll|so|dylib)$/i
const TEXT = /\.(?:toml|json[5c]?|hjson|properties|cfg|conf|ini|txt|ya?ml|xml|snbt|mcmeta|lang|csv|log|md|js|ts|zs|groovy)$/i
const REPLACED = /\{(?:COMPUTER_USERNAME|COMPUTER_NAME|MINECRAFT_USERNAME|MINECRAFT_UUID|MINECRAFT_ACCESS_TOKEN|AUTH_TOKEN|REFRESH_TOKEN|IPV4_ADDRESS|IPV6_ADDRESS|SERVER_ADDRESS)\}/
const BOM = '\uFEFF'
const MOST_FILES = 200
const MOST_FOLDERS = 400
const MOST_LINES = 200
const LONGEST_LINE = 400

function readPath(args: Args): string {
  const path = textOf(args, 'file').replaceAll('\\', '/')
  if (NOT_PLAIN.test(path) || !PLACE.test(path)) throw new Refusal('REFUSED', `"${path}" is not one of the settings files. They are in ${TOP_FOLDERS.join(', ')} and saves/<world>/serverconfig, or are named ${TOP_FILES.join(', ')}.`)
  return path
}

const hide = (text: string, whole: string) => redact(text, whole).replace(/^(lastServer:)[^\r\n]+/gm, '$1{SERVER_ADDRESS}')

async function listFiles(app: App, id: string) {
  const top = await list(app, id, '')
  const isFolder = (name: string) => top.some((one) => one.name === name && one.type === 'directory')
  const found = top.filter(({ name, type }) => type === 'file' && TOP_FILES.includes(name)).map((file) => ({ ...file, path: file.name }))
  let folders = TOP_FOLDERS.filter(isFolder)
  if (isFolder('saves')) {
    const worlds = (await list(app, id, 'saves')).filter(({ type }) => type === 'directory').slice(0, MOST_FOLDERS)
    const inside = await Promise.all(worlds.map(({ name }) => list(app, id, `saves/${name}/serverconfig`).then(() => [`saves/${name}/serverconfig`], () => [])))
    folders.push(...inside.flat())
  }
  let left = MOST_FOLDERS
  while (folders.length && left > 0) {
    const lists = await Promise.all(folders.slice(0, left).map(async (folder) => (await list(app, id, folder)).map((file) => ({ ...file, path: `${folder}/${file.name}` }))))
    found.push(...lists.flat().filter(({ name, type }) => type === 'file' && TEXT.test(name)))
    left -= lists.length
    folders = lists.flat().flatMap(({ path, type }) => (type === 'directory' ? [path] : []))
  }
  return found.sort((a, b) => a.path.localeCompare(b.path))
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

function carryOut(file: string, now: string | null, wish: Wish): { next: string | null; lines: Line[] } {
  if (now === null && !('text' in wish)) throw new Refusal('NOT_FOUND', `There is no file "${file}".`)
  if ('remove' in wish) return { next: null, lines: [] }
  const before = now ?? ''
  const windows = /\r\n/.test(before) && !/(?<!\r)\n/.test(before)
  const ends = (text: string) => (windows ? text.replace(/\r?\n/g, '\r\n') : text)
  if ('text' in wish) {
    const next = (before.startsWith(BOM) && !wish.text.startsWith(BOM) ? BOM : '') + ends(wish.text)
    return { next, lines: diff(before, next) }
  }
  let next = before
  const lines: Line[] = []
  for (const edit of wish.edits) {
    const [find, replace] = [ends(edit.find), ends(edit.replace)]
    const parts = next.split(find)
    if (parts.length !== 2) throw new Refusal('BAD_REQUEST', `The text to find is there ${parts.length - 1} times, it has to be there exactly once: ${edit.find.slice(0, LONGEST_LINE)}`)
    const changed = parts.join(replace)
    lines.push(...diff(next, changed))
    next = changed
  }
  return { next, lines }
}

export const configHands = (app: App): Record<string, Hand> => ({
  async configs(args) {
    const { id } = await readInstance(app, args)
    const search = typeof args.search === 'string' ? args.search.toLowerCase() : ''
    const found = (await listFiles(app, id)).filter(({ path }) => path.toLowerCase().includes(search))
    const more = found.length - MOST_FILES
    return { files: found.slice(0, MOST_FILES).map(({ path, size, modified }) => ({ file: path, size: size ?? null, at: isoOf(modified) })), ...(more > 0 && { more }) }
  },
  async config(args) {
    const { id } = await readInstance(app, args)
    const file = readPath(args)
    const text = await readText(app, id, file)
    if (text === null) throw new Refusal('NOT_FOUND', `There is no file "${file}".`)
    const shown = hide(text, text).replace(BOM, '').replaceAll('\r\n', '\n')
    const cut = shown.length > MOST_KEPT
    return { file, text: cut ? shown.slice(0, shown.lastIndexOf('\n', MOST_KEPT) + 1 || MOST_KEPT) : shown, cut }
  },
  async configEdit(args) {
    const file = readPath(args)
    if (CODE.test(file)) throw new Refusal('REFUSED', `"${file}" is code that the game runs. An AI may read it here, but only the user may change it.`)
    const wish = readWish(args)
    return app.alone(textOf(args, 'id'), async () => {
      const look = async () => {
        const instance = await readInstance(app, args)
        if (file === 'options.txt' && (await sharesWithOthers(app, instance, 'game_options'))) throw new Refusal('REFUSED', 'The app shares the game settings of the user between his instances, so a change here would reach the others too. Only the user can change them.')
        if (args.apply === true) await ensureFree(app, instance)
        const now = await readText(app, instance.id, file, MOST_KEPT)
        const { next, lines } = carryOut(file, now, wish)
        if (next !== null && new TextEncoder().encode(next).length > MOST_KEPT) throw new Refusal('REFUSED', `The file would be larger than ${MOST_KEPT / 1024} KB.`)
        const wrong = next !== null && /\.json$/i.test(file) && (now === null || !jsonError(now)) ? jsonError(next) : null
        if (wrong) throw new Refusal('BAD_REQUEST', `The file would not be valid JSON any more: line ${wrong}. Nothing was changed.`)
        const part = (text: string | null) => (text === null ? null : hide(text, now ?? '').slice(0, LONGEST_LINE))
        return { instance, now, next, lines: lines.slice(0, MOST_LINES).map(({ line, from, to }) => ({ line, from: part(from), to: part(to) })) }
      }
      const { instance, now, next, lines } = await look()
      if (args.apply !== true || now === next) return { file, lines, applied: false }
      await app.consent.allow(instance)
      const late = await look()
      await changeText(app, late.instance, file, late.now, late.next)
      return { file, lines: late.lines, applied: true }
    })
  },
})
