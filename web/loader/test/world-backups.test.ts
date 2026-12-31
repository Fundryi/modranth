import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nameInBackups, readBackupName } from '../../modules/shared/backups.ts'

const at = (...parts: [number, number, number, number, number, number]) => new Date(...parts).getTime()

test('names of backups, as Minecraft and the app write them', () => {
  const found = (file: string, folder: string) => {
    const name = readBackupName(file)
    return name && { ...name, isOf: name.world.toLowerCase() === nameInBackups(folder) }
  }
  assert.deepEqual(found('2026-12-27_18-03-11_New World.zip', 'New World'), { world: 'New World', at: at(2026, 11, 27, 18, 3, 11), isOf: true })
  assert.equal(found('2026-12-27_18-03-11_New World (1).zip', 'New World')?.isOf, false)
  assert.equal(found('2026-12-27_18-03-11_New World (1).zip', 'New World (1)')?.isOf, true)
  assert.equal(found('2026-12-27_18-03-11_v1_5 _ test.zip', 'v1.5 . test')?.isOf, true)
  assert.equal(found('_2026-12-27_18-03-11_Bacon_.zip', 'Bacon')?.isOf, true)
  assert.equal(found('2026-12-27_18-03-11_my_world_.zip', 'my_world_')?.isOf, true)
  for (const other of ['New World.zip', '2026-12-27_18-03-11_.zip', '.tmpAb12Cd', '2026-12-27_18-03-11_New World.zip.part']) assert.equal(readBackupName(other), null, other)
})
