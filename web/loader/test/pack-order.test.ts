import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitByVersions, fitOf, gameFormat, knowsSecondList, readMeta } from '../../modules/own/pack-order/formats.ts'
import { arrange, fromBinary, hasPackList, isUnclear, markForeign, readPackList, toBinary, writePackList } from '../../modules/own/pack-order/options.ts'
import { readShader, writeShader } from '../../modules/own/pack-order/shader.ts'

const utf8 = (text: string) => toBinary(new TextEncoder().encode(text))
const IRIS = { file: 'config/iris.properties', switched: true, needsFile: false }
const OPTIFINE = { file: 'optionsshaders.txt', switched: false, needsFile: true }

test('only the line of the packs changes, with its line ends and the letters of old files', () => {
  const file = `version:3465\r\nresourcePacks:["vanilla","file/${utf8('Größe')}.zip","file/b.zip"]\r\nincompatibleResourcePacks:["file/b.zip"]\r\nlastServer:\xa7x`
  const list = readPackList(file)
  assert.deepEqual(list?.entries, ['vanilla', 'file/Größe.zip', 'file/b.zip'])
  assert.equal(writePackList(file, list!, ['vanilla', 'file/b.zip', 'file/Größe.zip']), 'version:3465\r\nresourcePacks:["vanilla","file/b.zip","file/Gr\\u00f6\\u00dfe.zip"]\r\nincompatibleResourcePacks:["file/b.zip"]\r\nlastServer:\xa7x')
  assert.equal(toBinary(fromBinary(file)), file)
})

test('the last line counts, and a list that cannot be read is an error', () => {
  assert.deepEqual(readPackList('resourcePacks:["a.zip"]\nresourcePacks:[]')?.entries, [])
  assert.equal(readPackList('version:1\nincompatibleResourcePacks:[]\n'), null)
  assert.throws(() => readPackList('resourcePacks:[vanilla\n'))
  assert.throws(() => readPackList('resourcePacks:{"a":1}'))
  assert.throws(() => readPackList('\xff\xfer\x00'))
})

test('a list in an old Windows encoding is only used when every name is a file', () => {
  const list = readPackList('resourcePacks:["\xa7bBlue.zip"]')!
  assert.deepEqual(list.entries, ['§bBlue.zip'])
  assert.equal(isUnclear(list, new Set(['§bBlue.zip'])), false)
  assert.equal(isUnclear(list, new Set()), true)
})

test('built-in entries stay where they belong', () => {
  const entries = ['vanilla', 'fabric', 'file/a.zip', 'high_contrast', 'file/b.zip', 'file/gone.zip']
  assert.deepEqual(arrange(entries, ['a.zip', 'b.zip'], '1.21.1'), ['vanilla', 'fabric', 'file/b.zip', 'high_contrast', 'file/a.zip', 'file/gone.zip'])
  assert.deepEqual(arrange(entries, ['b.zip', 'a.zip'], '1.21.1'), entries)
  assert.deepEqual(arrange(['file/a.zip', 'vanilla'], ['a.zip'], '1.21.1'), ['vanilla', 'file/a.zip'])
})

test('new packs land beside their neighbor, spelled as the version wants it', () => {
  assert.deepEqual(arrange(['vanilla', 'file/a.zip', 'mod_resources', 'file/b.zip'], ['new.zip', 'b.zip', 'mid.zip', 'a.zip', 'low.zip'], '26.4.1'), ['vanilla', 'file/low.zip', 'file/a.zip', 'file/mid.zip', 'mod_resources', 'file/b.zip', 'file/new.zip'])
  assert.deepEqual(arrange(['vanilla', 'fabric'], ['b.zip', 'a.zip'], '1.20'), ['vanilla', 'fabric', 'file/a.zip', 'file/b.zip'])
  assert.deepEqual(arrange([], ['b.zip', 'a.zip'], '1.8.9'), ['a.zip', 'b.zip'])
  assert.deepEqual(arrange(['a.zip', 'file/a.zip'], ['b.zip', 'a.zip'], '1.12.2'), ['a.zip', 'b.zip'])
  assert.deepEqual(['1.6.4', 'b1.7.3', '1.7.10', '1.20.1', '26.4.1', '24w14a'].map(hasPackList), [false, false, true, true, true, true])
})

test('the shader of Iris', () => {
  const file = '#Iris\r\n#shaderPack=no\r\nenableShaders=false\r\nshaderPack=A\\ b\\u00a7.zip\r\nmaxShadowRenderDistance=32\r\n'
  assert.equal(readShader(file, IRIS), null)
  assert.equal(readShader(file.replace('false', 'true'), IRIS), 'A b§.zip')
  assert.equal(writeShader(file, IRIS, 'C: d=§.zip'), '#Iris\r\n#shaderPack=no\r\nenableShaders=true\r\nshaderPack=C\\: d\\=\\u00a7.zip\r\nmaxShadowRenderDistance=32\r\n')
  assert.equal(readShader(writeShader(file, IRIS, 'C: d=§.zip'), IRIS), 'C: d=§.zip')
  assert.equal(writeShader('shaderPack=a.zip', IRIS, null), 'shaderPack=a.zip\nenableShaders=false\n')
  assert.equal(writeShader('', IRIS, 'a.zip'), 'shaderPack=a.zip\n')
  assert.throws(() => readShader('shaderPack=a\\\n  b.zip\n', IRIS))
})

test('the shader of OptiFine', () => {
  const file = 'antialiasingLevel=0\nshaderPack=BSL.zip\nshadowMap=1.0\n'
  assert.equal(readShader(file, OPTIFINE), 'BSL.zip')
  assert.equal(readShader(file.replace('BSL.zip', 'OFF'), OPTIFINE), null)
  assert.deepEqual([utf8('Café.zip'), 'Caf\xe9.zip'].map((name) => readShader(file.replace('BSL.zip', name), OPTIFINE)), ['Café.zip', 'Café.zip'])
  assert.throws(() => readShader(file.replace('BSL.zip', '(internal)'), OPTIFINE))
  assert.equal(writeShader(file, OPTIFINE, null), 'antialiasingLevel=0\nshaderPack=OFF\nshadowMap=1.0\n')
})

test('the list of packs for another Minecraft keeps every other byte', () => {
  const file = `version:1\r\nresourcePacks:["vanilla","file/a.zip"]\r\nincompatibleResourcePacks:["file/${utf8('Größe')}.zip", "file/it\\u0027s.zip"]\r\nlastServer:\xa7`
  const more = markForeign(file, new Map([['file/§n.zip', true], ['file/fits.zip', false], ['file/Größe.zip', true]]))
  assert.equal(more, file.replace('0027s.zip"]', '0027s.zip","file/\\u00a7n.zip"]'))
  assert.equal(markForeign(file, new Map([['file/fits.zip', false]])), file)
  assert.equal(markForeign('incompatibleResourcePacks:["file/old.zip","file/fits.zip"]\nx:1', new Map([['file/fits.zip', false]])), 'incompatibleResourcePacks:["file/old.zip"]\nx:1')
  assert.equal(markForeign('incompatibleResourcePacks:[]\n', new Map([['a.zip', true]])), 'incompatibleResourcePacks:["a.zip"]\n')
  assert.equal(markForeign('incompatibleResourcePacks:["file/caf\xe9.zip","file/fits.zip", "file/it\\u0027s.zip"]', new Map([['file/fits.zip', false]])), 'incompatibleResourcePacks:["file/caf\xe9.zip","file/it\\u0027s.zip"]')
  assert.throws(() => markForeign('incompatibleResourcePacks:[oops\n', new Map([['a.zip', true]])))
})

test('a missing second line is only added when there is something to say', () => {
  const file = 'version:1\r\nresourcePacks:["file/a.zip"]\r\nlastServer:\r\n'
  assert.equal(markForeign(file, new Map([['file/a.zip', false]])), file)
  assert.equal(markForeign(file, new Map([['file/a.zip', true]])), 'version:1\r\nresourcePacks:["file/a.zip"]\r\nincompatibleResourcePacks:["file/a.zip"]\r\nlastServer:\r\n')
  assert.deepEqual(['1.7.10', '1.8', '1.8.7', '1.8.8', '1.8.9', '1.12.2', '26.4.1', '15w40a'].map(knowsSecondList), [false, false, false, true, true, true, true, true])
})

test('what a pack is made for, judged as Minecraft does', () => {
  const fit = (version: string, pack: Record<string, unknown>) => fitOf({ pack }, gameFormat(version)!)
  assert.equal(fit('1.20.1', { pack_format: 15 }), 'fits')
  assert.equal(fit('1.20.1', { pack_format: 9, supported_formats: [9, 34] }), 'older')
  assert.equal(fit('1.21.1', { pack_format: 15, supported_formats: { min_inclusive: 15, max_inclusive: 46 } }), 'fits')
  assert.equal(fit('1.21.1', { pack_format: 34, supported_formats: [18, 22] }), 'fits')
  assert.equal(fit('1.21.1', { pack_format: 46 }), 'newer')
  assert.equal(fit('26.4.1', { pack_format: 34 }), 'older')
  assert.equal(fit('26.4.1', { min_format: 84, max_format: 999 }), 'fits')
  assert.equal(fit('26.4.1', { min_format: [104, 1], max_format: 105 }), 'newer')
  assert.equal(fit('26.3', { min_format: 84, max_format: [97, 0] }), 'older')
  assert.equal(fit('26.3', { min_format: 84, max_format: 97 }), 'fits')
  assert.equal(fit('26.4.1', { pack_format: 15, supported_formats: [15, 999], min_format: 15, max_format: 999 }), 'fits')
  assert.equal(fit('26.4.1', { pack_format: 15, supported_formats: [15, 999] }), 'other')
  assert.equal(fit('26.3', { min_format: 84, max_format: 97.1 }), 'fits')
  assert.equal(fit('26.4.1', { pack_format: 15, supported_formats: [15, 18, 22] }), 'other')
  assert.equal(fit('26.4.1', { min_format: 84 }), 'other')
  assert.deepEqual([gameFormat('1.21.10'), gameFormat('26.3')?.minor, gameFormat('26.5'), gameFormat('26.5-snapshot-1')], [{ major: 69, minor: 0 }, 1, null, null])
  const order = ['26.5', '26.4', '26.3', '1.21']
  assert.deepEqual([['26.4', '26.5'], ['26.3', '1.21'], ['26.5'], ['26.5', '1.21'], []].map((listed) => fitByVersions(listed, '26.4', order)), ['fits', 'older', 'newer', null, null])
})

test('pack.mcmeta is read from a zip without the rest of it', async () => {
  const text = new TextEncoder().encode('{"pack":{"pack_format":34,"description":"two\nlines"}}')
  const name = new TextEncoder().encode('pack.mcmeta')
  const header = (signature: number, length: number, fields: Array<[at: number, value: number, wide?: boolean]>) => {
    const view = new DataView(new ArrayBuffer(length))
    view.setUint32(0, signature, true)
    for (const [at, value, wide] of fields) wide ? view.setUint32(at, value, true) : view.setUint16(at, value, true)
    return new Uint8Array(view.buffer)
  }
  const filler = new Uint8Array(200_000)
  const local = [header(0x04034b50, 30, [[26, name.length], [28, 4]]), name, new Uint8Array(4), text]
  const at = filler.length
  const list = [header(0x02014b50, 46, [[20, text.length, true], [28, name.length], [42, at, true]]), name]
  const sum = (parts: Uint8Array[]) => parts.reduce((all, part) => all + part.length, 0)
  const zip = Buffer.concat([filler, ...local, ...list, header(0x06054b50, 22, [[12, sum(list), true], [16, at + sum(local), true]])])
  let read = 0
  const meta = await readMeta(zip.length, async (from, to) => {
    read += to - from
    return Uint8Array.from(zip.subarray(from, to))
  })
  assert.deepEqual(meta, { pack: { pack_format: 34, description: 'two lines' } })
  assert.ok(read < 70_000)
  await assert.rejects(readMeta(filler.length, async (from, to) => filler.slice(from, to)))
})
