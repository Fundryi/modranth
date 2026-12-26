import assert from 'node:assert/strict'
import test from 'node:test'
import { misfit } from '../../modules/own/version-check/support.ts'

const label = (versions: string[], runs: string, loaders = ['fabric'], loader = 'fabric', type = 'mod') => misfit({ game_versions: versions, loaders }, { gameVersion: runs, loader }, type)?.label ?? null

test('a version that fits gets no mark', () => {
  assert.equal(label(['26.4', '26.4.1'], '26.4.1'), null)
  assert.equal(label(['26.4.1'], '26.4.1', ['fabric'], 'quilt'), null)
  assert.equal(label(['26.4.1'], '26.4.1', ['datapack'], 'fabric', 'datapack'), null)
})

test('the mark names the closest supported version, whatever order Modrinth sends', () => {
  assert.equal(label(['26.4'], '26.4.1'), 'Only for 26.4')
  assert.equal(label(['26.4', '26.3'], '26.4.1'), 'Up to 26.4')
  assert.equal(label(['1.9.4', '1.21.11', '1.21.2'], '26.1'), 'Up to 1.21.11')
  assert.equal(label(['26.10', '26.9'], '26.4'), 'From 26.9')
  assert.equal(label(['26.3', '26.5'], '26.4'), 'Not for 26.4')
  assert.equal(label(['26w14a'], '26.4'), 'Not for 26.4')
  assert.equal(label(['26.4'], '26w14a'), 'Not for 26w14a')
})

test('a mod for another loader is marked', () => {
  assert.equal(label(['26.4.1'], '26.4.1', ['neoforge']), 'Only for NeoForge')
})
