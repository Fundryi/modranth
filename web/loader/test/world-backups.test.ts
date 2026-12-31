import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownersOf, readBackupName } from '../../modules/shared/backups.ts'

const day = '2026-12-27_18-03-11'

test('names of backups, as Minecraft and the app write them', () => {
  assert.deepEqual(readBackupName(`${day}_New World.zip`), { world: 'New World', at: new Date(2026, 11, 27, 18, 3, 11).getTime() })
  assert.equal(readBackupName(`${day}_New World (1).zip`)?.world, 'New World (1)')
  assert.equal(readBackupName(`_${day}_Bacon_.zip`)?.world, 'Bacon')
  assert.equal(readBackupName(`_${day}_Bacon_ (1).zip`)?.world, 'Bacon')
  for (const other of ['New World.zip', `${day}_.zip`, '.tmpAb12Cd', `${day}_New World.zip.part`, '2026-99-99_99-99-99_World.zip', '2026-02-30_10-00-00_World.zip']) assert.equal(readBackupName(other), null, other)
})

test('the worlds a backup can belong to', () => {
  const owners = (folders: string[], file: string, ...others: string[]) => ownersOf([file, ...others], folders).get(file)
  const two = ['New World', 'New World (1)']
  assert.deepEqual(owners(two, `${day}_New World.zip`), ['New World'])
  assert.deepEqual(owners(two, `${day}_New World (1).zip`), ['New World (1)'])
  assert.deepEqual(owners(two, `${day}_New World (1).zip`, `${day}_New World.zip`), ['New World (1)', 'New World'])
  assert.deepEqual(owners(two, `${day}_New World (2).zip`, `${day}_New World (1).zip`), ['New World (1)'])
  assert.deepEqual(owners(['New World'], `${day}_New World (2).zip`, `${day}_New World (1).zip`, `${day}_New World.zip`), ['New World'])
  assert.deepEqual(owners(['New World'], `${day}_New World (1).zip`), [])
  assert.deepEqual(owners(['New World'], `${day}_New World (1).zip`, '2026-12-27_18-03-12_New World.zip'), [])
  assert.deepEqual(owners(['Bacon', 'Bacon (1)'], `_${day}_Bacon_ (1).zip`), ['Bacon'])
  assert.deepEqual(owners(['v1.5 . test'], `${day}_v1_5 _ test.zip`), ['v1.5 . test'])
  assert.deepEqual(owners(['my_world_'], `${day}_my_world_.zip`), ['my_world_'])
  assert.deepEqual(owners(['new world'], `${day}_New World.zip`), ['new world'])
  assert.deepEqual(owners(['World', 'world'], `${day}_world.zip`), ['world'])
  assert.deepEqual(owners(['My.World', 'My_World'], `${day}_My_World.zip`), ['My.World', 'My_World'])
  assert.deepEqual(owners(['Survival', 'Survival ()', 'Survival (99999999999)'], `${day}_Survival.zip`), ['Survival', 'Survival ()', 'Survival (99999999999)'])
})
