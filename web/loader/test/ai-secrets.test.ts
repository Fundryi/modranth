import assert from 'node:assert/strict'
import test from 'node:test'
import { jsonError } from '../../ai/json.ts'
import { hideInLines, hideSecrets } from '../../ai/secrets.ts'
import { joinedIn, withoutServers } from '../../ai/servers.ts'
import { tomlError } from '../../ai/toml.ts'

const HIDDEN = '{REDACTED}'
const cases: Array<[string, string]> = [
  ['a.toml', 'botToken = "S1"\ntokens = ["S1", "S2"]\n[discord.token]\nvalue = "S1"\n[other]\nvalue = "ok"\napi_key = \'S1\' # note\nsecret = """\nS1\nS2"""\n'],
  ['a.json', '{"password": "S1\\"S2", "name": "ok", "credentials": {"user": "S1", "port": 5, "list": ["S1", "S2"]}, "Bot Token":\n  "S1"}'],
  ['a.json', '{"url": "mysql://root:S1@db/x?password=S1", "text": "{\\"token\\":\\"S1\\"}", "ok": 1}'],
  ['a.properties', 'rcon.password=S1 S2, and "S1" # S2\nmysqlPass=S1\nmotd=ok\naccess token: S1\npassword=12345\n'],
  ['a.yaml', 'secret: |\n  S1\n  S2: S1\nok: 1\nauth:\n  tokens:\n  - S1\n  - "S2"\n  mode: ok\npassword: S1 # note\n# token: S1\n'],
  ['a.cfg', 'general {\n    S:"Bot Token"=S1 S2\n    S:apiKeys <\n        S1\n        S2\n     >\n    B:ok=true\n}\n'],
  ['a.xml', '<config><password>S1</password><entry key="token">S1</entry><name>ok</name></config>'],
  ['a.js', 'const token = "S1", name = "ok"\nconst secrets = { a: `S1`, b: \'S2\' }\n'],
  ['a.txt', 'https://discord.com/api/webhooks/1/S1 ok\nAuthorization: Bearer S1S1S1S1S1S1S1S1\nPEM\nS1\nS2\n-----END PRIVATE KEY-----\n'.replace('PEM', ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' '))],
]

test('passwords, tokens, keys and webhooks of settings files are replaced, line by line', () => {
  for (const [file, pattern] of cases) {
    const text = pattern.replaceAll('S1', 'hunter7secretvalue').replaceAll('S2', 'x9y8z7w6v5')
    const shown = hideSecrets(text, file)
    assert.doesNotMatch(shown, /hunter7|x9y8/, `${file}: ${shown}`)
    assert.match(shown, /ok/, file)
    assert.equal(shown.split('\n').length, text.split('\n').length, file)
    assert.equal(hideSecrets(shown, file), shown, file)
  }
  assert.equal(hideSecrets('password = "abc"\nurl = "https://discord.com/api/webhooks/1/abc"\n', 'a.toml'), `password = "${HIDDEN}"\nurl = "{DISCORD_WEBHOOK}"\n`)
})

test('secrets of letters only are found in addresses, after comments, in plural names, attributes and over several lines', () => {
  const texts: Array<[string, string]> = [
    ['a.yml', 'webhooks: [https://hooks.example.org/x/HIDE]\nname: ok1'],
    ['a.yml', 'webhook: {url: prefix:HIDE, name: ok}\nname: ok1'],
    ['a.yml', 'token: "first\nHIDE"\nname: ok1'],
    ['a.yml', 'credentials:\n  apiKeys: [HIDE]\nname: ok1'],
    ['a.cfg', 'webhook {\n    S:url=https://hooks.example.org/x/HIDE\n}\nother {\n    S:name=ok1\n}'],
    ['a.json5', '{ apiKey: /* a\n b */ // c\n  "HIDE", name: "ok1" }'],
    ['a.toml', '[webhook]\nurls = ["https://hooks.example.org/x/HIDE"]\n[x]\nname = "ok1"\nsecrets = ["HIDE"]'],
    ['a.xml', '<c><entry value="HIDE" key="apiKey"/><entry key="name" value="ok1"/></c>'],
    ['a.xml', '<c><password><![CDATA[a<b>HIDE]]></password><name>ok1</name></c>'],
    ['a.yml', "password: 'it''s HIDE'\nname: ok1"],
    ['a.yml', 'credentials:\n  discord:\n    bot: HIDE\nname: ok1'],
    ['a.hjson', '{\n  password:\n  "HIDE"\n  name: ok1\n}'],
    ['a.js', 'const apiKey =\n  "HIDE"\nclient.setPassword("HIDE")\nheaders.set("Authorization", "HIDE")\nconst name = "ok1"'],
    ['a.conf', 'mysqlpass = HIDE\ntokens += "HIDE"\n"rcon key" = HIDE\nname = ok1'],
    ['a.json', '{"password": "off", "url": "db://u:p@HIDE@host/x?password=HIDE&name=ok1"}'.replace('"off"', '"HIDE"')],
    ['forwarding-secret.txt', '# ok1\nHIDE'],
  ]
  for (const [file, text] of texts) {
    const shown = hideSecrets(text, file)
    assert.doesNotMatch(shown, /HIDE/, shown)
    assert.match(shown, /ok1/, shown)
    assert.equal(hideSecrets(shown, file), shown)
  }
})

test('normal settings stay readable', () => {
  const normal: Array<[string, string]> = [
    ['a.toml', 'keybind = "key.keyboard.r"\ntokenRadius = 5\npasswordless = true\ntokenItem = "mod:gold_token_2"\nmaxTokens = 4096\nsecretDoors = ["minecraft:stone", "minecraft:dirt"]\nshowPassword = false\ntoken = ""\n[passes]\nrenderPass = "translucent"\nmode = 1 # the token: see the wiki\n'],
    ['options.txt', 'key_key.attack:key.mouse.left\nkey_key.voice.secret:key.keyboard.p\nfov:0.5\n'],
    ['a.json', '{"monkey": "x1", "tokenizer": "bpe2", "secret": null, "keys": ["a1", "b2"], "tokenRadius": 5}'],
    ['a.yml', '# The password: it is asked for when a player joins\n# tokens:\n  name: r2\npassword-required: true\nkeyboard:\n  key: r2\n'],
    ['a.toml', '[tokens]\ndrop_chance = "15%"\nicon = "coin_1"\n[auth]\npassword_regex = "^[a-z0-9]{8,}$"\napi_key_header = "X-Custom-1"\nsecret_door_id = "door_1"\nbypass = "all1"\n'],
    ['a.js', 'function getToken() {\n  return player.name + "x1"\n}\nItems.token => { event.add("minecraft:stone") }\n'],
  ]
  for (const [file, text] of normal) assert.equal(hideSecrets(text, file), text)
})

test('passwords and tokens in a log are replaced, the rest of the line stays', () => {
  const log = 'Parsing error at line 4: password = "hunter7secretvalue"\nGET https://example.org/a?token=hunter7secretvalue&v=2\nX-Api-Key: hunter7secretvalue\nat demo.TokenManager.get(TokenManager.java:12)\nUnexpected token: \'}\' (using password: YES)'
  assert.equal(hideInLines(log), log.replaceAll('hunter7secretvalue', HIDDEN))
})

test('the line of a fault in deeply nested JSON is found without an overflow', () => {
  assert.equal(jsonError('{\n"a": [1, 2\n}'), 3)
  assert.equal(typeof jsonError('['.repeat(250_000)), 'number')
  assert.equal(jsonError(`${'['.repeat(300)}${']'.repeat(300)}`), null)
})

test('the line of a fault in TOML is found, and what mods write is accepted', () => {
  const fine = '#General\r\n[general]\r\n\tsize = 10 # px\r\n\t"a b".c = \'x\'\r\n\tlist = [\r\n\t\t"a:b", # one\r\n\t\t{x = 1.5e3},\r\n\t]\r\n\ttext = \"\"\"a "b"\n\"\"\"\r\n[[item]]\r\nid = 1\r\n[item.more]\r\nk = 1\r\n[[item]]\r\nid = 2\r\n[item.more]\r\nat = 2024-01-02T03:04:05Z'
  assert.equal(tomlError(fine), null)
  for (const [text, line] of [['a = 1\nb = [\n', 3], ['a = 1\nb = "x\nc = 2', 2], ['a = 1\n\na = 2', 3], ['[a]\nb = yes', 2], ['[a]\n[b\n', 2], ['[a]\n[b]\n[a]\n', 3], ['a = 1 b = 2', 1], ['a', 1]] as const) assert.equal(tomlError(text), line, text)
})

test('the address of a server the user joined is out of every line of the log', () => {
  const log = '[Render thread/INFO]: Connecting to play.example.net., 25565\nUnknownHostException: PLAY.example.net:25565 (example.network stays)\n[INFO]: Connecting to localhost, 1234'
  const code = 'Realms server: java.lang.RuntimeException: x\nMinecraftServer: org.demo.mixin.core.ServerMixin\nMain.java:1234 net.demo:lib:0.16.9'
  assert.equal(withoutServers(code, { hosts: joinedIn(code), isComplete: true }), code)
  assert.equal(withoutServers('host = "dev.demo.example"\nserver=smp.demo.rocks', { hosts: [], isComplete: true }), 'host = "{SERVER_ADDRESS}"\nserver={SERVER_ADDRESS}')
  assert.equal(withoutServers(log, { hosts: joinedIn(log), isComplete: true }), '[Render thread/INFO]: Connecting to {SERVER_ADDRESS}., 25565\nUnknownHostException: {SERVER_ADDRESS} (example.network stays)\n[INFO]: Connecting to localhost, 1234')
})
