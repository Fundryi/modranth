import assert from 'node:assert/strict'
import test from 'node:test'
import { newScan, scanOn } from '../../modules/own/copy-logs/errors.ts'
import { listText, type Listed } from '../../modules/own/copy-logs/list.ts'
import { shownOfBuffer } from '../../modules/own/copy-logs/live.ts'
import { shownBy, type Line } from '../../modules/shared/terminal.ts'
import { redact } from '../../modules/shared/redact.ts'

const error = (text: string): Line => ({ text, level: 'error' })
const info = (text: string): Line => ({ text, level: 'info' })
const log = [
  info('[14:31:10] [main/INFO]: Loading'),
  error('[14:31:15] [main/ERROR]: Mixin apply failed'),
  error('java.lang.NoSuchMethodError: isGliding'),
  error('\tat dev.example.Trail.render(Trail.java:88)'),
  error('Caused by: java.lang.Error: inner'),
  error('[14:31:16] [main/ERROR]: Next one'),
  info('[14:31:17] [main/INFO]: Done'),
  { text: 'java.util.ConcurrentModificationException', level: null },
  error('\tat java.util.ArrayList.next(ArrayList.java:1)'),
]
const rows = (lines: Line[], levels = ['all'], search = '') => {
  const scan = newScan()
  scanOn(scan, lines, shownBy(new Set(levels), search))
  return scan.starts.map((start) => start.row)
}

test('an error with its stack lines counts once, at its row among the shown lines', () => {
  assert.deepEqual(rows(log), [1, 5, 7])
  assert.deepEqual(rows(log, ['error']), [0, 4])
  assert.deepEqual(rows(log, ['all'], 'next one'), [0])
  const scan = newScan()
  for (const upto of [2, 3, 9]) scanOn(scan, log.slice(0, upto), null)
  assert.deepEqual(scan.starts.map((start) => start.row), [1, 5, 7])
})

test('names, tokens and addresses never leave with a log', () => {
  const token = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJkZW1vIn0', 'c2lnbmF0dXJl'].join('.')
  const id = '00000000-1111-2222-3333-444444444444'
  const whole = [
    'Setting user: DemoPlayer',
    'C:\\Users\\Name Person\\mods and D:\\\\Users\\\\example\\\\x and /home/user/games and /media/user/disk and -Duser.home=/home/user',
    `launch --accessToken abc --uuid ${id} token ${token}`,
    `(Session ID is token:abc:${id.replaceAll('-', '')})`,
    `UUID of player DemoPlayer is ${id}`,
    'joined 203.0.113.7:25565 and 2001:db8::7 from 127.0.0.1',
  ].join('\n')
  const out = redact(whole, whole)
  for (const secret of ['DemoPlayer', 'Name Person', 'example', '/user', 'abc', token, id, id.replaceAll('-', ''), '203.0.113.7', '2001:db8']) assert.ok(!out.includes(secret), `${secret} in ${out}`)
  const harmless = '[14:31:10] [main/INFO]: Loading mod 1.2.3.4.5 with Foo::bar at 127.0.0.1, version 1.2.3.4'
  assert.equal(redact(harmless, harmless), harmless)
  assert.equal(redact('hello DemoPlayer', whole), 'hello {MINECRAFT_USERNAME}')
})

test('the name of the computer user is found in every form of a home folder', () => {
  const NAME = '{COMPUTER_USERNAME}'
  const dotted = ['name', 'example'].join('.')
  const cases = [
    ['-Duser.home=C:\\Users\\{} -Xmx2G', dotted],
    ['HOME=/Users/{}', 'name'],
    ['"C:\\\\Users\\\\{}"', 'Name Person'],
    ['user.home=C:\\Users\\{}', 'name person'],
    ['no access to C:\\Users\\{} (denied)', 'Name Person'],
    ["'/home/{}'", 'name-example'],
    ['file:///C:/Users/{}/mods', 'Name%20Person'],
    ['C%3A%5CUsers%5C{}%5Cmods', 'name'],
    ['c:\\users\\{}: denied', 'NAME~1'],
    ['/var/home/{}, /mnt/c/Users/{}; (/run/media/{}/disk) /tmp/hsperfdata_{}/12', 'name'],
    ['Z:\\home\\{}\\.wine', 'name'],
    ['saved in /home/{}.', 'name'],
    ['USERNAME={} USERDOMAIN=x', dotted],
    ['user.name={}', 'name-example'],
    ['{"user.name": "{}", "USER": "{}"}', 'Name Person'],
  ] as const
  for (const [form, name] of cases) assert.equal(redact(form.replaceAll('{}', name), ''), form.replaceAll('{}', NAME))
  assert.equal(redact(`USERNAME=${NAME}.example`, ''), `USERNAME=${NAME}`)
  assert.equal(redact('/data/NAME/x and demoPLAYER', 'HOME=/home/name\nSetting user: DemoPlayer'), `/data/${NAME}/x and {MINECRAFT_USERNAME}`)
  assert.equal(redact('[--username, DemoPlayer, --accessToken, abc, --demo]', '[--username, DemoPlayer]'), '[--username, {MINECRAFT_USERNAME}, --accessToken, {MINECRAFT_ACCESS_TOKEN}, --demo]')
  for (const words of ['The user name is wrong, go /home or /home/ now', 'GET https://example.com/users/list and assets/demo/home/door.png', 'C:\\Users\\Public\\x', 'USER: ready, home is set', `at ${NAME} Users/x`]) assert.equal(redact(words, words), words)
})

test('versions with four numbers stay, addresses do not', () => {
  const versions = ['| jei-1.20.1-forge-15.2.0.27.jar |jei |19.21.0.247 |', 'mod foo requires jei 10.2.1.9 or later', 'range [40.1.60.2,)', 'found 1.20.1.4', '"schema": "2.1.0.0", "color": "255.128.64.255"', 'OpenJDK Server VM (25.0.4.1)', 'at Cafe::add']
  for (const text of versions) assert.equal(redact(text, text, true), text)
  const clear = ['| jei-1.20.1-forge-15.2.0.27.jar |jei |19.21.0.247 |', 'at TRANSFORMER/jei@19.56.0.4/mezz.jei.Main', 'version 1.20.1.4', 'driver 551.86.0.1', 'OpenJDK Server VM (25.0.4.1)', 'java.dll:OpenJDK Platform binary:25.0.1.0:Demo', 'needs [40.1.60.2,)']
  for (const text of clear) assert.equal(redact(text, text), text)
  const addresses = ['Lost /198.51.100.9:25565', 'Loaded map Multiplayer_198.51.100.9', 'bind_address=198.51.100.9', 'resolved to [198.51.100.9, 198.51.100.9]', 'Mod Demo loaded 198.51.100.9', 'play.example.net/198.51.100.9']
  for (const text of addresses) for (const isForAi of [false, true]) assert.doesNotMatch(redact(text, text, isForAi), /198/, text)
  for (const text of ['Packet from 18.210.5.9 dropped', 'Welcome to 5.9.12.40', 'Found 10.0.0.5 in cache']) for (const isForAi of [false, true]) assert.match(redact(text, text, isForAi), /IPV4/, text)
})

test('a name that is also a word of the log does not break the log', () => {
  const log = ['Setting user: Mixin', ['C:', 'Users', 'Error', 'mods'].join('\\'), '[main/ERROR]: Mixin apply failed at net.minecraft.Main', 'Mixin joined the game'].join('\n')
  assert.equal(redact(log, log, true), ['Setting user: {MINECRAFT_USERNAME}', 'C:\\Users\\{COMPUTER_USERNAME}\\mods', '[main/ERROR]: Mixin apply failed at net.minecraft.Main', '{MINECRAFT_USERNAME} joined the game'].join('\n'))
})

test('escaped paths, names in a chat and long lines do no harm', () => {
  for (const text of ['{"dir":"\\\\saves\\\\Demo\\\\level.dat"} saves/Demo', '"\\\\bfoo\\\\b" foo', ['List<Demo> sodium', 'mc1.21.1.jar'].join('@')]) assert.equal(redact(text, text), text)
  const chat = '[Render thread/INFO]: [CHAT] <Create> Ponder updated!\n[main/ERROR]: Create failed to load create-1.20.1.jar'
  assert.equal(redact(chat, chat), chat.replace('<Create>', '<{MINECRAFT_USERNAME}>'))
  const home = `icon_path="/${['home', 'demo-owner', 'x'].join('/')}/icon.png"`
  for (const isForAi of [false, true]) assert.equal(redact(home, home, isForAi), home.replace('demo-owner', '{COMPUTER_USERNAME}'))
  const long = Array.from({ length: 100_000 }, (_, i) => `"1.21.1.${i % 200}"`).join(',')
  const at = performance.now()
  redact(long, long)
  assert.ok(performance.now() - at < 1000)
})

test('a list names the instance, marks what is disabled and keeps markdown intact', () => {
  const about = { name: 'My pack', minecraft: '26.4.1', loader: 'neoforge', loaderVersion: '26.4.3' }
  const mods: Listed[] = [
    { project_type: 'mod', file_name: 'b.jar.disabled', enabled: false, project: { id: 'b1', slug: 'b', title: 'B [Neo]' }, version: { id: 'v', version_number: '1_0_1' } },
    { project_type: 'mod', file_name: 'a.jar', enabled: true },
  ]
  assert.equal(listText(about, mods, 'versions'), 'My pack, Minecraft 26.4.1, NeoForge 26.4.3\n\na.jar\nB [Neo] 1_0_1 (disabled)')
  assert.equal(listText(about, mods, 'links'), '**My pack, Minecraft 26.4.1, NeoForge 26.4.3**\n\n- a.jar\n- [B \\[Neo\\]](<https://modrinth.com/project/b>) 1\\_0\\_1 (disabled)')
  assert.equal(listText({ ...about, loader: 'vanilla' }, [...mods, { project_type: 'shaderpack', file_name: 's.zip', enabled: true }], 'files'), 'My pack, Minecraft 26.4.1\n\nMods\na.jar\nb.jar (disabled)\n\nShaders\ns.zip')
})

test('the live log is written and filtered like the page, with nothing taken from the page', () => {
  const page = [info('[14:31:10] [main/INFO]: key opaque-secret'), { text: '[14:31:11] [main/WARN]: Slow', level: 'warn' }, error('java.io.IOException'), error('[14:31:12] [main/FATAL]: Stop')]
  const buffer = '[14:31:10] [main] [net.demo.Log/INFO]: key {MINECRAFT_ACCESS_TOKEN}\n[14:31:11] [main] [net.demo.Log/WARN]: Slow\njava.io.IOException\n[14:31:12] [main] [FATAL]: Stop\n'
  assert.equal(shownOfBuffer(buffer, page, null), '[14:31:10] [main/INFO]: key {MINECRAFT_ACCESS_TOKEN}\n[14:31:11] [main/WARN]: Slow\njava.io.IOException\n[14:31:12] [main/FATAL]: Stop')
  assert.equal(shownOfBuffer(buffer, page, shownBy(new Set(['error']), '')), 'java.io.IOException\n[14:31:12] [main/FATAL]: Stop')
  assert.equal(shownOfBuffer(buffer, page, shownBy(new Set(['all']), 'net.demo')), '')
})
