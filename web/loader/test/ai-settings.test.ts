import assert from 'node:assert/strict'
import test from 'node:test'
import type { App } from '../../ai/app.ts'
import { configHands } from '../../ai/configs.ts'
import { logHands } from '../../ai/logs.ts'
import { guarded } from '../../ai/private.ts'

const SERVER = 'play.friends.example'
const HOME = ['C:', 'Users', 'DemoOwner', 'x']

function appWith(files: Record<string, string>): App {
  const bytes = (text: string) => [...new TextEncoder().encode(text)]
  const answers: Record<string, (args: { path?: string }) => unknown> = {
    instance: () => ({ id: 'one', name: 'One', game_version: '1.21.1' }),
    worlds: () => [{ type: 'server', name: 'Friends', address: `${SERVER}:25570` }],
    file: ({ path = '' }) => bytes(files[path] ?? ''),
    files: ({ path = '' }) => {
      const start = path && `${path}/`
      const inside = Object.keys(files).filter((name) => name.startsWith(start)).map((name) => name.slice(start.length))
      return [...new Set(inside.map((name) => name.split('/')[0] ?? ''))].map((name) => ({ name, modified: 1, ...(inside.includes(name) ? { type: 'file', size: bytes(files[start + name] ?? '').length } : { type: 'directory' }) }))
    },
  }
  return { call: async (command: string, args: { path?: string } = {}) => answers[command]?.(args) } as unknown as App
}

const secrets = [
  ['xaz4red', '192.168.4.50', 'mc.addr.example'],
  ['q0q9w8w', '203.0.113.77', 'xy.zzzz.example'],
]
const filesWith = ([password = '', ip = '', last = '']: string[]) => ({
  'options.txt': `\uFEFFlastServer:${last}\nrenderDistance:12\nkey_key.jump:key.keyboard.space\n`,
  'config/auth.toml': `password = "${password}"\nhost = "${ip}"\nvolume = 3\n`,
})

test('a search for settings answers the same whatever the replaced values are', async () => {
  const [one, two] = secrets.map((secret) => configHands(appWith(filesWith(secret))).configs)
  const letters = [...'abcdefghijklmnopqrstuvwxyz0123456789']
  const words = [...letters, ...letters.flatMap((a) => letters.map((b) => a + b)), ...secrets.flat(), 'redacted', 'server_address', 'ipv4', 'address', 'username', 'token']
  for (const search of words) assert.deepEqual(await one?.({ id: 'one', search }), await two?.({ id: 'one', search }), search)
  for (const search of ['redacted', 'ipv4address', 'serveraddress', ...secrets.flat()]) assert.deepEqual((await one?.({ id: 'one', search }) as { settings: unknown[] }).settings, [], search)
  assert.equal((await one?.({ id: 'one', search: 'render distance' }) as { settings: unknown[] }).settings.length, 1)
})

test('the address of a saved server is in no text and no file name', async () => {
  const hands = configHands(appWith({ 'config/map/Multiplayer_play.friends.example.txt': 'a=1\n', 'config/voice/198.51.100.42.properties': 'a=1\n', 'config/rpc.toml': `text = "on ${SERVER}"\n` }))
  const all = JSON.stringify([await hands.configs?.({ id: 'one' }), await hands.configs?.({ id: 'one', search: 'text' }), await hands.config?.({ id: 'one', file: 'config/rpc.toml' })])
  assert.doesNotMatch(all, /friends|198\.51/)
  await assert.rejects(hands.config?.({ id: 'one', file: 'config/voice/{SERVER_ADDRESS}.properties' }) ?? Promise.resolve(), { code: 'REFUSED' })
})

test('a preview shows the words of the AI as they are, whether or not they fit something hidden', async () => {
  const hands = configHands({ ...appWith({ 'config/a.toml': `home = "${HOME.join('\\\\')}"\nnote = "hello"\n` }), alone: (_: string, work: () => Promise<unknown>) => work() } as App)
  const { lines } = await hands.configEdit?.({ id: 'one', file: 'config/a.toml', edits: [{ find: '"hello"', replace: `"/DemoOwner/ ${SERVER}"` }] }) as { lines: unknown[] }
  assert.deepEqual(lines, [{ line: 2, from: 'note = "hello"', to: `note = "/DemoOwner/ ${SERVER}"` }])
})

test('nothing private leaves with any answer or error, and a hidden name still leads to the thing', async () => {
  const asked: unknown[] = []
  const hands = guarded(appWith({}), {
    list: async () => ({ all: ['World 198.51.100.7', 'Twin 198.51.100.8', 'Twin 198.51.100.9'], said: `${SERVER} ${['demo', 'mail.example'].join('@')} ${HOME.join('\\')}` }),
    open: async (args) => asked.push(args.world),
    broken: async () => { throw new Error(`No answer of ${SERVER}`) },
  })
  const { all, said } = await hands.list?.({ id: 'one' }) as { all: string[]; said: string }
  assert.deepEqual(all, ['World {IPV4_ADDRESS}', 'Twin {IPV4_ADDRESS}', 'Twin {IPV4_ADDRESS}'])
  assert.equal(said, '{SERVER_ADDRESS} {EMAIL_ADDRESS} C:\\Users\\{COMPUTER_USERNAME}\\x')
  await hands.open?.({ id: 'one', world: all[0] })
  assert.deepEqual(asked, ['World 198.51.100.7'])
  await assert.rejects(hands.open?.({ id: 'one', world: all[1] }) ?? Promise.resolve(), { code: 'REFUSED' })
  await assert.rejects(hands.broken?.({ id: 'one' }) ?? Promise.resolve(), { message: 'No answer of {SERVER_ADDRESS}' })
})

test('a search goes through the whole log and gives the real line', async () => {
  const lines = Array.from({ length: 60_000 }, (_, i) => (i === 30_000 ? 'The one cause' : `[12:00:00] [Render thread/INFO]: Loaded texture ${i} of the atlas minecraft:block/stone_${i} without a fault`))
  const app = appWith({ 'logs/latest.log': 'x', 'logs/debug.log': 'x' })
  const hands = logHands({ ...app, call: async (command: string, args?: object) => (command === 'log' ? lines.join('\n') : app.call(command as 'files', args as Record<string, unknown>)) } as App)
  const search = (words: string) => hands.log?.({ id: 'one', kind: 'game', name: 'latest.log', search: words }) as Promise<{ hits: number; lines: Array<{ line: number; text: string }>; lookIn?: string }>
  const found = await search('ONE cause')
  assert.equal(found.hits, 1)
  assert.equal(found.lines.find(({ text }) => text === 'The one cause')?.line, 30_001)
  assert.equal((await search('nothing like it')).lookIn, 'debug.log')
})
