import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { isIn, readMod } from '../../modules/own/make-faster/inside.ts'

function jar(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(text)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(8, 8)
    head.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    parts.push(head, Buffer.from(name), data)
    list.push(entry, Buffer.from(name))
    at += 30 + name.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, ...list, end]))
}

test('a Fabric mod says which loader it needs and what it breaks', async () => {
  const mod = await readMod(jar({ 'a.class': 'x', 'fabric.mod.json': '{"id":"sodium","version":"0.9.4+mc26.4","provides":["indium"],"description":"two\nlines","depends":{"fabricloader":">=0.16.0","minecraft":"26.4","fabric-api":"*"},"breaks":{"optifabric":"*","iris":["<=1.12.0"]}}' }), 'fabric')
  assert.deepEqual(mod, { id: 'sodium', ids: ['sodium', 'indium'], version: '0.9.4+mc26.4', loader: ['>=0.16.0'], needs: ['fabric-api'], breaks: { optifabric: ['*'], iris: ['<=1.12.0'] } })
  assert.equal(await readMod(jar({ 'a.class': 'x' }), 'fabric'), null)
  await assert.rejects(readMod(new Uint8Array(), 'fabric'))
})

test('a NeoForge or Forge mod says the same in its own list', async () => {
  const toml = `[[mods]]\nmodId = "sodium"\nversion="\${file.jarVersion}"\n[[dependencies.sodium]]\nmodId="neoforge"\ntype="required"\nversionRange="[21.1.262,)"\n[[dependencies.sodium]]\n  modId='iris'\n  type="incompatible" # old\n  versionRange="(,1.8.13)"\n[[dependencies.sodium]]\nmodId="jei"\ntype="optional"\nversionRange="[19,)"\n[[dependencies.sodium]]\nmodId="indium"\n[modproperties.sodium]\nmodId="other"\n`
  const mod = await readMod(jar({ 'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0\r\nImplementation-Version: 0.8.15\r\n', 'META-INF/neoforge.mods.toml': toml }), 'neoforge')
  assert.deepEqual(mod, { id: 'sodium', ids: ['sodium'], version: '0.8.15', loader: ['[21.1.262,)'], needs: ['indium'], breaks: { iris: ['(,1.8.13)'] } })
  const old = await readMod(jar({ 'META-INF/mods.toml': '[[mods]]\nmodId="a"\nversion="1"\nprovides=["c", \'d\']\n[[mods]]\nmodId="e"\nversion="2"\n[mods.a]\nmodId="b"\n[[dependencies.a]]\nmodId="forge"\nmandatory=true\nversionRange="[47,)"\n[[dependencies.a]]\nmodId="b"\nmandatory=false\nversionRange="[1,)"\n' }), 'forge')
  assert.deepEqual(old, { id: 'a', ids: ['a', 'c', 'd', 'e'], version: '1', loader: ['[47,)'], needs: [], breaks: {} })
})

test('versions are compared as the loaders do it', () => {
  const inside: Array<[string, string]> = [['0.16.10', '>=0.16.10'], ['0.20.1', '>=0.16.10'], ['0.145.0+26.1', '<0.145.1'], ['1.7', '*'], ['1.3.2', '<=1.3.2'], ['1.20.1-3.7', '<1.20.1-3.8'], ['26.1.2', '~26.1-'], ['1.16.5', '1.16.x'], ['21.1.262', '[21.1.262,)'], ['1.8.12', '(,1.8.13)'], ['1.21.1', '[1.21, 1.21.1]'], ['47.4.28', '[46,)'], ['26.4.0.30', '[26.4.0.0-beta,26.5.0.0-beta)'], ['0.17.2', '>=0.16 <0.18'], ['0.17.0', '^0.16.10'], ['1.2.3b', '>=1.2.3']]
  const outside: Array<[string, string]> = [['0.9.9', '>=0.16.10'], ['0.14.21', '>=0.15.0'], ['0.145.1', '<0.145.1'], ['21.1.219', '[21.1.262,)'], ['1.8.13', '(,1.8.13)'], ['26.5.0.1', '[26.4.0.0-beta,26.5.0.0-beta)'], ['26.2', '~26.1-'], ['0.18.0', '>=0.16 <0.18'], ['0.16.0-beta.1', '>=0.16.0'], ['1.2.3b', '>=1.2.4'], ['1.2.3b', '<=1.2.2'], ['1.0.0', '^0.16.10']]
  for (const [version, range] of inside) assert.ok(isIn(version, [range]), `${version} in ${range}`)
  for (const [version, range] of outside) assert.ok(!isIn(version, [range]), `${version} not in ${range}`)
  assert.ok(isIn('2.0', ['1.0', '2.0']))
})
