import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { wayBack } from './gate.ts'
import { ensureClosed, ensureInTime, sharesWithOthers } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { changeValue, mark, markOf, valuesOf, writeValues, type Value } from './kept.ts'
import { hideText } from './private.ts'
import { REPLACED } from './secrets.ts'
import { forgetServers, withoutServer } from './servers.ts'
import { nameServers } from './worlds.ts'

type PackStatus = 'enabled' | 'disabled' | 'prompt'

export interface Server {
  name: string
  address: string
  packs: PackStatus
}

interface Listed extends Server {
  serverId: string
  shown: string
  index: number
  isShared: boolean
}

interface AppServer {
  type: string
  name: string
  address?: string
  index: number
  server_id?: string
  source?: string
  pack_status?: PackStatus
}

interface Status {
  description?: unknown
  players?: { max: number; online: number }
  version?: { name: string }
  ping?: number
}

export const SERVER = 'server:'
const OF_ONE_INSTANCE = `${SERVER}own:`
const LONGEST_NAME = 100
const LONGEST_ADDRESS = 255
const LONGEST_MOTD = 200
const OLD_PROTOCOL = { version: 74, legacy: true }
const OF_ITS_OWN = ['server_project', 'server_project_modpack', 'modrinth_hosting']
const COLOURS = /\u00a7./g

const plain = ({ name, address, packs }: Server): Server => ({ name, address, packs })

async function readList(app: App, instance: AppInstance): Promise<Listed[]> {
  const [worlds, isSharing] = await Promise.all([app.call<AppServer[]>('worlds', { instanceId: instance.id }), sharesWithOthers(app, instance, 'multiplayer_servers')])
  const all = worlds.flatMap(({ type, name, address, index, server_id: serverId = '', source, pack_status: packs = 'prompt' }) => (type === 'server' && address ? [{ name, address, index, serverId, packs, isShared: isSharing && source === 'user_synced' }] : []))
  const names = nameServers(all)
  return all.map((one, i) => ({ ...one, shown: names[i] ?? '' }))
}

function findServer(all: Listed[], wanted: string): Listed {
  const found = all.find(({ shown }) => shown === wanted) ?? all.find(({ name }) => name === wanted)
  if (!found) throw new Refusal('NOT_FOUND', `There is no server with the name "${wanted}" in the list. manage_servers do=list shows all.`)
  return found
}

const sharingServers = async (app: App, { id }: AppInstance): Promise<string[]> =>
  (await app.call<AppInstance[]>('instances')).filter((one) => one.id !== id && one.synced_options?.multiplayer_servers && !OF_ITS_OWN.includes(one.link?.type ?? '')).map(({ name }) => name)

const find = (all: Listed[], wanted: Server | null) => (wanted ? all.find((one) => mark(plain(one)) === mark(wanted)) : undefined)

function showServers(app: App, id: string): void {
  forgetServers(app)
  for (const key of [['worlds', id], ['worlds'], ['synced-servers', 'list']]) app.api().refreshQuery(key)
}

export async function readServer(app: App, instance: AppInstance, key: string): Promise<Server | null> {
  const { was, now, or } = valuesOf(app, instance.id)[key] ?? {}
  const all = (await readList(app, instance)).map(plain)
  return all.find((one) => [now, or].includes(mark(one))) ?? all.find((one) => mark(one) === mark(was ?? null)) ?? null
}

async function keepHere(app: App, instance: AppInstance, server: Server, before: Set<string>, args: Args): Promise<void> {
  const { id } = instance
  const readAdded = async () => (await readList(app, instance)).find((one) => one.isShared && !before.has(one.serverId) && mark(plain(one)) === mark(server))
  try {
    const added = await readAdded()
    if (added) await app.change('desyncServer', { instanceId: id, serverId: added.serverId, mode: 'remove_from_other_instances' }, args)
  } catch (e) {
    const { code, message } = refusalOf(e)
    const isOut = await readAdded().then(async (added) => {
      if (added) await app.change('removeServer', { instanceId: id, index: added.index }, args)
      return true
    }).catch(() => false)
    throw new Refusal(code, isOut ? `The app could not keep it in this instance only, so it was taken out again: ${message}` : `It is back, but the app put it into the other instances that share the server list too and could not take it out: ${message} The user can remove it there.`)
  }
}

export async function changeServer(app: App, instance: AppInstance, key: string, now: Server | null, next: Server | null, args: Args): Promise<void> {
  const { id } = instance
  const look = async () => {
    const all = await readList(app, instance)
    const there = find(all, next) ?? find(all, now)
    return there ? plain(there) : null
  }
  await changeValue(app, instance, key, now, next, async (note) => {
    const all = await readList(app, instance)
    const target = find(all, now)
    if (now && !target) throw new Refusal('NOT_READY', 'The server list was changed just now, so nothing was changed. Try again.')
    const fields = next && { name: next.name, address: next.address, packStatus: next.packs }
    if (!target) {
      await app.change('addServer', { instanceId: id, ...fields }, args, note)
      if (next && key.startsWith(OF_ONE_INSTANCE)) await keepHere(app, instance, next, new Set(all.map(({ serverId }) => serverId)), wayBack(args))
      return
    }
    return fields ? app.change('editServer', { instanceId: id, index: target.index, ...fields }, args, note) : app.change('removeServer', { instanceId: id, index: target.index }, args, note)
  }, look).finally(() => showServers(app, id))
  if (mark(await look()) !== mark(next)) throw new Refusal('APP_ERROR', 'The app did not keep this change of the server list.')
}

export const nameOfServer = (...all: unknown[]): string => {
  const server = all.find((one): one is Server => !!one)
  return server ? `Server ${hideText(withoutServer(server.name, server.address))}` : 'Server'
}

function keyFor(app: App, instance: AppInstance, now: Server | null, isShared: boolean): string {
  const values = valuesOf(app, instance.id)
  const seen = markOf(SERVER, now)
  const known = now && Object.entries(values).find(([key, value]) => key.startsWith(SERVER) && value.now === seen)
  if (known && known[0].startsWith(OF_ONE_INSTANCE) !== isShared) return known[0]
  const key = `${isShared ? SERVER : OF_ONE_INSTANCE}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  if (known) {
    const { [known[0]]: value, ...others } = values
    writeValues(app, instance, { ...others, [key]: value as Value })
  }
  return key
}

function readName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > LONGEST_NAME || /\p{Cc}/u.test(name)) throw new Refusal('BAD_REQUEST', `"name" is one line of 1 to ${LONGEST_NAME} characters.`)
  if (REPLACED.test(name)) throw new Refusal('REFUSED', 'This name holds something private that was replaced before you saw it. Take another name.')
  return name
}

function readAddress(value: unknown): string {
  const address = typeof value === 'string' ? value.trim() : ''
  if (REPLACED.test(address)) throw new Refusal('REFUSED', 'Saved addresses are not shown to an AI, and this only stands for one. Leave "address" out to keep the old one, or write the real address.')
  if (!address || address.length > LONGEST_ADDRESS || /[\s\p{Cc}/]/u.test(address)) throw new Refusal('BAD_REQUEST', '"address" is the address of a server, like play.example.org or play.example.org:25565.')
  return address
}

function textIn(part: unknown): string {
  if (typeof part === 'string') return part
  if (Array.isArray(part)) return part.map(textIn).join('')
  if (!part || typeof part !== 'object') return ''
  const { text = '', extra = [], translate = '' } = part as { text?: unknown; extra?: unknown; translate?: unknown }
  return textIn(text) + (text ? '' : textIn(translate)) + textIn(extra)
}

const plainText = (part: unknown, address: string): string => [...hideText(withoutServer(textIn(part), address)).replace(COLOURS, '').replace(/[\p{Cc}\s]+/gu, ' ').trim()].slice(0, LONGEST_MOTD).join('')

const whyOffline = (text: string): string =>
  /timed? ?out|deadline/i.test(text) ? 'It did not answer within 5 seconds. It may be off, or something on the way blocks it.'
    : /dns|resolve|lookup|no such host|name or service/i.test(text) ? 'Its address was not found on the internet. It may be wrong or gone.'
      : /refused/i.test(text) ? 'The computer at its address answers, but no server runs there right now.'
        : /port|address/i.test(text) ? 'The app cannot read its address, so it is probably written wrong.' : 'It could not be reached.'

async function askStatus(app: App, id: string, address: string): Promise<Status> {
  const protocol = await app.call<typeof OLD_PROTOCOL | null>('protocol', { instanceId: id }).catch(() => null)
  const ask = (protocolVersion: typeof OLD_PROTOCOL | null) => app.call<Status>('serverStatus', { address, protocolVersion })
  return ask(protocol).catch((e) => {
    if (refusalOf(e).code === 'CHANGED' || protocol?.legacy) throw e
    return ask(OLD_PROTOCOL)
  })
}

export const serverHands = (app: App): Record<string, Hand> => ({
  async servers(args) {
    const all = await readList(app, await readInstance(app, args))
    return { servers: all.map(({ shown, isShared }) => ({ name: shown, shared: isShared })) }
  },
  async serverStatus(args) {
    const instance = await readInstance(app, args)
    const { address } = findServer(await readList(app, instance), textOf(args, 'server'))
    await app.consent.allow(['servers'], instance, args)
    ensureInTime(args)
    try {
      const { description, players, version, ping } = await askStatus(app, instance.id, address)
      return { online: true, version: version ? plainText(version.name, address) : null, players: players?.online ?? null, most: players?.max ?? null, motd: plainText(description, address), ms: ping ?? null }
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code !== 'APP_ERROR') throw e
      return { online: false, why: whyOffline(message) }
    }
  },
  async server(args) {
    const what = textOf(args, 'do')
    if (!['add', 'edit', 'remove'].includes(what)) throw new Refusal('BAD_REQUEST', '"do" is add, edit or remove.')
    const id = textOf(args, 'id')
    const name = what === 'add' || (what === 'edit' && args.name) ? readName(args.name) : null
    const address = what === 'add' || (what === 'edit' && args.address) ? readAddress(args.address) : null
    if (what === 'edit' && !name && !address) throw new Refusal('BAD_REQUEST', 'Name a new "name" or a new "address".')

    const look = async () => {
      const instance = await readInstance(app, args)
      const all = await readList(app, instance)
      const isWanted = (one: Listed) => (!name || one.name === name) && (!address || one.address === address)
      const done = what === 'add' ? all.find(isWanted) : undefined
      const target = what === 'add' ? undefined : findServer(all, textOf(args, 'server'))
      const next = what === 'remove' ? null : { name: name ?? target?.name ?? '', address: address ?? target?.address ?? '', packs: target?.packs ?? 'prompt' as const }
      const isDone = !!done || (!!target && !!next && isWanted(target))
      const isShared = what === 'add' ? await sharesWithOthers(app, instance, 'multiplayer_servers') && !OF_ITS_OWN.includes(instance.link?.type ?? '') : !!target?.isShared
      const others = isShared ? await sharingServers(app, instance) : []
      if (args.apply === true && !isDone) await ensureClosed(app, instance)
      return { instance, now: target ? plain(target) : null, next, isDone, isShared, others, shown: target?.shown ?? null }
    }
    const { instance, next, isDone, others, shown } = await app.alone(id, look)
    const notes = [
      ...(isDone ? ['The list has it like this already.'] : []),
      ...(others.length && !isDone ? [`The app shares the server list between instances, so this counts for all of them: ${others.map(quoted).join(', ')}.`] : []),
      ...(what === 'remove' ? ['"Put back" adds it again, but at the end of the list and without its picture.'] : []),
      ...(what === 'edit' && address && !isDone ? ['Its address changes. "Put back" brings the old one back.'] : []),
    ]
    const answer = (applied: boolean) => ({ applied, was: shown, now: next && (name ?? shown), shared_with: others, ...(notes.length && { notes }) })
    app.consent.ensureMay(['servers'], args)
    if (args.apply !== true) return answer(false)
    if (isDone) return answer(true)
    await app.consent.allow(['servers'], instance, args)
    return app.alone(id, async () => {
      ensureInTime(args)
      const late = await look()
      if (!late.isDone) await changeServer(app, late.instance, keyFor(app, late.instance, late.now, late.isShared), late.now, late.next, args)
      return answer(true)
    })
  },
})
