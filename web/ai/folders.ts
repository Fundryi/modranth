import { quoted, Refusal, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { list, NOT_PLAIN } from './files.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { realFile } from './private.ts'
import { readPlay } from './worlds.ts'

const FOLDERS: Record<string, string> = { instance: '', mods: 'mods', config: 'config', logs: 'logs', 'crash-reports': 'crash-reports', screenshots: 'screenshots', resourcepacks: 'resourcepacks', shaderpacks: 'shaderpacks', saves: 'saves' }
const STARTS_ON_A_MAC = /\.(?:app|action|bundle|mpkg|pkg|prefpane|saver|workflow)$/i
const ENDINGS = { windows: '.lnk', macos: '.app', linux: '.desktop' }

export async function fullPath(app: App, id: string, inside: string): Promise<string> {
  const folder = (await app.call<string>('folder', { instanceId: id })).replace(/[\\/]+$/, '')
  const sign = app.api().facts.os === 'windows' ? '\\' : '/'
  return [folder, ...inside.split('/').filter(Boolean)].join(sign)
}

async function ensureFolder(app: App, { id, name }: AppInstance, folder: string): Promise<void> {
  if (folder && !(await list(app, id, '')).some((one) => one.name === folder && one.type === 'directory')) throw new Refusal('NOT_FOUND', `${quoted(name)} has no folder ${folder} yet. The game makes it when it needs it.`)
}

export const folderHands = (app: App): Record<string, Hand> => ({
  async fullPath(args) {
    app.consent.ensureMay(['unpack'], args)
    const { id } = await readInstance(app, args)
    const { file = '' } = args
    if (typeof file !== 'string') throw new Refusal('BAD_REQUEST', '"file" is a path in the instance.')
    const inside = realFile(app, id, file.replaceAll('\\', '/'))
    if (inside && NOT_PLAIN.test(inside)) throw new Refusal('REFUSED', `"${file}" is not a path in the instance.`)
    return { path: await fullPath(app, id, inside) }
  },
  async openFolder(args) {
    const instance = await readInstance(app, args)
    const wanted = textOf(args, 'folder')
    const folder = Object.hasOwn(FOLDERS, wanted) ? FOLDERS[wanted] : undefined
    if (folder === undefined) throw new Refusal('BAD_REQUEST', `"folder" is one of ${Object.keys(FOLDERS).join(', ')}.`)
    await ensureFolder(app, instance, folder)
    await app.consent.allow(['folders'], instance, args)
    await ensureFolder(app, instance, folder)
    const path = await fullPath(app, instance.id, folder)
    if (app.api().facts.os === 'macos' && STARTS_ON_A_MAC.test(path)) throw new Refusal('REFUSED', 'macOS would start this folder as a program because of the ending of its name. Only the user can open it.')
    await app.change('openPath', { path }, args)
    return { opened: wanted }
  },
  async shortcut(args) {
    const instance = await readInstance(app, args)
    const path = textOf(args, 'path')
    const { os } = app.api().facts
    const parts = path.split(os === 'windows' ? /[\\/]/ : '/')
    const isWhole = os === 'windows' ? /^(?:[a-z]:[\\/]|\\\\)/i.test(path) : path.startsWith('/')
    if (!isWhole || parts.includes('..') || /\p{Cc}/u.test(path) || !path.endsWith(ENDINGS[os])) throw new Refusal('BAD_REQUEST', `"path" is the whole path of a new file that ends with ${ENDINGS[os]}.`)
    await readPlay(app, instance, args)
    await app.consent.allow(['folders'], instance, args)
    const { args: { world = null, address = null } } = await readPlay(app, instance, args)
    await app.change('makeShortcut', { instanceName: instance.name, instanceId: instance.id, outputPath: path, server: address, singleplayerWorld: world }, args)
    return { made: parts.at(-1) }
  },
})
