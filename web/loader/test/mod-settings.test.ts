import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settingsOf, type ConfigEntry, type Mod } from '../../modules/own/mod-settings/match.ts'

const mod = (file_name: string, slug?: string, title = slug ?? ''): Mod => ({ file_name, ...(slug && { project: { slug, title } }) })
const files = (...names: string[]): ConfigEntry[] => names.map((name) => (name.endsWith('/') ? { name: name.slice(0, -1), type: 'directory', count: 1 } : { name, type: 'file' }))
const find = (one: Mod, config: ConfigEntry[], others: Mod[] = []) => {
  return settingsOf(one, [one, ...others], config).map((found) => `${found.path}${found.file ? '' : '/'}`).join(' ') || null
}

test('names as real mods use them', () => {
  assert.equal(find(mod('appleskin-fabric-mc26.4-3.0.10.jar', 'appleskin', 'AppleSkin'), files('appleskin.json5')), 'config/appleskin.json5')
  assert.equal(find(mod('sodium-fabric-0.9.4+mc26.4.jar', 'sodium'), files('sodium-options.json', 'sodium-mixins.properties', 'sodium-extra-options.json', 'sodium-fingerprint.json')), 'config/sodium-options.json')
  assert.equal(find(mod('entity_texture_features-7.2.11-26.4-fabric.jar.disabled', 'entitytexturefeatures'), files('entity_texture_features.json', 'etf_warnings.json')), 'config/entity_texture_features.json')
  assert.equal(find(mod('voicechat-fabric-2.6.28+26.4.1.jar', 'simple-voice-chat'), files('voicechat/')), 'config/voicechat/')
  assert.equal(find(mod('ferritecore-9.0.0-fabric.jar', 'ferrite-core'), files('ferritecore.mixin.properties')), 'config/ferritecore.mixin.properties')
  assert.equal(find(mod('Xaeros_Minimap_25.2_Fabric_1.20.jar', 'xaeros-minimap', "Xaero's Minimap"), files('xaerominimap.txt')), 'config/xaerominimap.txt')
  assert.equal(find(mod('yet_another_config_lib_v3-3.6.6+1.20.1-fabric.jar', 'yacl', 'YetAnotherConfigLib (YACL)'), files('yacl.json5')), 'config/yacl.json5')
})

test('several files are listed by name, too many open the folder', () => {
  const carryOn = mod('carryon-fabric-26.4-2.13.1.jar', 'carry-on', 'Carry On')
  assert.equal(find(carryOn, files('carryon-common.json', 'carryon-client.json')), 'config/carryon-client.json config/carryon-common.json')
  assert.equal(find(carryOn, files('carryon.json', 'carryon-client.json', 'carryon-common.json', 'carryon-server.json', 'carryon/')), 'config/')
})

test('no entry rather than a wrong one', () => {
  assert.equal(find(mod('fabric-api-0.170.1+26.4.1.jar', 'fabric-api', 'Fabric API'), files('fabric/', 'fabric_loader_dependencies.json')), null)
  assert.equal(find(mod('jei-26.4-fabric-30.jar', 'jei', 'Just Enough Items (JEI)'), files('jeitrades-client.json', 'jei-old.json.bak', 'notes.dat')), null)
  assert.equal(find(mod('better-options-1.0.jar', 'better-options'), files('better.json'), [mod('better-1.0.jar', 'better')]), null)
  assert.equal(find(mod('better-1.0.jar', 'better'), files('better-options.json'), [mod('better-options-1.0.jar', 'better-options')]), null)
  assert.equal(find(mod('client-1.0.jar'), files('client.toml', 'forge-client.toml')), null)
  assert.deepEqual(settingsOf(mod('empty-1.0.jar', 'empty'), [], [{ name: 'empty', type: 'directory', count: 0 }]), [])
})
