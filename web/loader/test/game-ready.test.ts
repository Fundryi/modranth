import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canTell, readLog } from '../../modules/own/game-ready/log.ts'

const picture = (name: string) => `Created: 1024x512x4 minecraft:textures/atlas/${name}.png-atlas`
const start = (...lines: string[]) => {
  const log = readLog(0)
  for (const line of lines) log.hear(line, 1000)
  return log
}
const drawn = [picture('blocks'), picture('particles')]

test('the menu counts as open once the pictures are made and the log is quiet, longer after a long start', () => {
  for (const names of [['blocks', 'signs', 'particles', 'mob_effects'], ['particles', 'paintings', 'blocks', 'gui']]) {
    const log = start('Reloading ResourceManager: vanilla, fabric', 'Sound engine started', ...names.map(picture))
    assert.equal(log.state(3000), 'loading')
    assert.deepEqual(log.state(4000), { readyAt: 1000 })
  }
  const long = readLog(0)
  for (const line of drawn) long.hear(line, 80_000)
  assert.equal(long.state(89_000), 'loading')
  assert.deepEqual(long.state(90_000), { readyAt: 80_000 })
})

test('a second loading starts over, a world, a crash or a log that never rests ends it', () => {
  assert.equal(start(...drawn, 'Reloading ResourceManager: vanilla').state(9000), 'loading')
  for (const line of ['Connecting to the update server', '[ModCrash] [14:26:51] [Render thread/INFO]: Connecting to play.example.org, 25565']) assert.deepEqual(start(...drawn, line).state(9000), { readyAt: 1000 }, line)
  for (const line of ['Connecting to play.example.org, 25565', 'Starting integrated minecraft server version 26.4.1', 'Cowardly refusing to send event net.example.Event to a broken mod state', 'Unreported exception thrown!', 'Reported exception thrown!', '---- Minecraft Crash Report ----']) assert.equal(start(...drawn, line).state(1000), 'over', line)
  const chatty = start(...drawn)
  for (let at = 2000; at <= 36_000; at += 1000) chatty.hear('chatty mod', at)
  assert.equal(chatty.state(36_000), 'over')
})

test('ModernFix and FancyMenu say themselves when the menu is there', () => {
  for (const [begins, done] of [
    ['Loaded configuration file for ModernFix 5.27.24+mc1.21.1: 89 options available, 2 override(s) found', 'Game took 149.698 seconds to start'],
    ['[FANCYMENU] Reloading AudioResourceHandler after Minecraft SoundEngine reload..', '[FANCYMENU] Minecraft resource reload: FINISHED'],
  ] as const) {
    const log = start(begins, ...drawn)
    assert.equal(log.state(20_000), 'loading')
    log.hear(done, 21_000)
    log.hear('chatty mod', 23_500)
    assert.deepEqual(log.state(24_000), { readyAt: 21_000 })
    const late = start(begins, ...drawn)
    late.hear(done, 30_000)
    assert.deepEqual(late.state(33_000), { readyAt: 30_000 })
    for (const line of ['Reloading ResourceManager: vanilla', ...drawn]) late.hear(line, 32_000)
    assert.equal(late.state(33_000), 'loading')
    assert.equal(start(begins, ...drawn).state(35_000), 'over')
  }
})

test('only versions with these lines are read', () => {
  for (const game of ['1.16.5', '1.21.11', '26.4.1', '26.3-snapshot-2', '24w14a']) assert.ok(canTell(game), game)
  for (const game of ['1.12.2', '1.15', '20w06a', 'b1.7.3']) assert.ok(!canTell(game), game)
})
