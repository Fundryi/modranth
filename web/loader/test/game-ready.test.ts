import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canTell, readLog } from '../../modules/own/game-ready/log.ts'

const picture = (name: string) => `Created: 1024x512x4 minecraft:textures/atlas/${name}.png-atlas`

test('the menu counts as open once the last pictures are made and the log is quiet', () => {
  const orders = [
    ['blocks', 'signs', 'particles', 'mob_effects'],
    ['particles', 'paintings', 'blocks', 'gui'],
  ]
  for (const names of orders) {
    const log = readLog()
    log.hear('Reloading ResourceManager: vanilla, fabric', 1000)
    log.hear('Sound engine started', 2000)
    names.forEach((name, i) => log.hear(picture(name), 3000 + i))
    assert.equal(log.readyAt(4000), null)
    assert.equal(log.readyAt(5003), 3003)
  }
})

test('a second loading starts over, a chatty mod does not hold it up for ever, a world or a crash ends it', () => {
  const log = readLog()
  for (const name of ['blocks', 'particles']) log.hear(picture(name), 1000)
  assert.equal(log.hear('Reloading ResourceManager: vanilla', 1500), 'loading')
  assert.equal(log.readyAt(9000), null)
  for (const name of ['blocks', 'particles']) log.hear(picture(name), 10_000)
  for (const line of ['Connecting to the update server', '[ModCrash] [14:26:51] [Render thread/INFO]: Connecting to play.example.org, 25565']) assert.equal(log.hear(line, 17_000), 'nearly', line)
  assert.equal(log.readyAt(17_900), null)
  assert.equal(log.readyAt(18_000), 18_000)
  for (const line of ['Connecting to play.example.org, 25565', 'Starting integrated minecraft server version 26.4.1']) assert.equal(log.hear(line, 18_000), 'playing', line)
  for (const line of ['Cowardly refusing to send event net.example.Event to a broken mod state', 'Unreported exception thrown!', '---- Minecraft Crash Report ----']) assert.equal(log.hear(line, 18_000), 'broke', line)
})

test('ModernFix and FancyMenu say themselves when the menu is there', () => {
  const start = (line: string) => {
    const log = readLog()
    for (const one of [line, picture('blocks'), picture('particles')]) log.hear(one, 1000)
    return log
  }
  const modernFix = start('Loaded configuration file for ModernFix 5.27.24+mc1.21.1: 89 options available, 2 override(s) found')
  assert.equal(modernFix.readyAt(20_000), null)
  modernFix.hear('Game took 149.698 seconds to start', 21_000)
  assert.equal(modernFix.readyAt(21_100), 21_000)
  assert.equal(start('Loaded configuration file for ModernFix 5.27.24+mc1.21.1: 89 options available, 2 override(s) found').readyAt(61_000), 1000)
  const fancyMenu = start('[FANCYMENU] Reloading AudioResourceHandler after Minecraft SoundEngine reload..')
  assert.equal(fancyMenu.readyAt(20_000), null)
  fancyMenu.hear('[FANCYMENU] Minecraft resource reload: FINISHED', 21_000)
  assert.equal(fancyMenu.readyAt(23_000), 21_000)
})

test('only versions with these lines are read', () => {
  for (const game of ['1.16.5', '1.21.11', '26.4.1', '26.3-snapshot-2', '24w14a']) assert.ok(canTell(game), game)
  for (const game of ['1.12.2', '1.15', '20w06a', 'b1.7.3']) assert.ok(!canTell(game), game)
})
