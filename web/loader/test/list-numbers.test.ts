import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bySize, type SizedItem } from '../../modules/own/list-numbers/sort.ts'

const item = (file_name: string, size?: number): SizedItem => ({ id: file_name, project_type: 'mod', file_name, enabled: true, size })

test('sorts by size, files of the same size by name and files without a size last', () => {
  const items = [item('b.jar', 5), item('new.jar'), item('a.jar', 5), item('big.jar', 90)]
  assert.deepEqual(bySize(items, 'desc').map((entry) => entry.id), ['big.jar', 'a.jar', 'b.jar', 'new.jar'])
  assert.deepEqual(bySize(items, 'asc').map((entry) => entry.id), ['a.jar', 'b.jar', 'big.jar', 'new.jar'])
})
