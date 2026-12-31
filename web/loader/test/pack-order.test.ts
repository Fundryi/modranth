import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange, fromBinary, hasPackList, isUnclear, readPackList, toBinary, writePackList } from '../../modules/own/pack-order/options.ts'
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
  assert.throws(() => readShader(file.replace('BSL.zip', '(internal)'), OPTIFINE))
  assert.equal(writeShader(file, OPTIFINE, null), 'antialiasingLevel=0\nshaderPack=OFF\nshadowMap=1.0\n')
})
