import assert from 'node:assert/strict'
import test from 'node:test'
import type { App } from '../../ai/app.ts'
import { configHands } from '../../ai/configs.ts'

const SERVER = 'play.friends.example'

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
