import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSwitchedOff } from '../../ai/datapacks.ts'

const short = (n: number) => [n >> 8, n & 255]
const int = (n: number) => [0, 0, ...short(n)]
const text = (value: string) => [...short(Buffer.byteLength(value)), ...Buffer.from(value)]
const tag = (type: number, name: string, value: number[]) => [type, ...text(name), ...value]
const listOf = (all: string[]) => [8, ...int(all.length), ...all.flatMap(text)]
const level = (inside: number[]) => new Uint8Array(tag(10, '', [...tag(10, 'Data', [...inside, 0]), 0]))

const OTHERS = [
  ...tag(1, 'hardcore', [0]),
  ...tag(4, 'Time', [0, 0, 0, 0, 0, 0, 0, 9]),
  ...tag(6, 'BorderSize', [0, 0, 0, 0, 0, 0, 0, 0]),
  ...tag(7, 'bytes', [...int(2), 1, 2]),
  ...tag(11, 'UUID', [...int(1), ...int(7)]),
  ...tag(12, 'longs', [...int(1), 0, 0, 0, 0, 0, 0, 0, 1]),
  ...tag(9, 'empty', [0, ...int(0)]),
  ...tag(9, 'Pos', [5, ...int(2), ...int(1), ...int(2)]),
]

test('the data packs a world has switched off are read from its level.dat', () => {
  const packs = tag(10, 'DataPacks', [...tag(9, 'Enabled', listOf(['vanilla'])), ...tag(9, 'Disabled', listOf(['file/Größe.zip', 'file/b'])), 0])
  assert.deepEqual(readSwitchedOff(level([...OTHERS, ...packs])), ['file/Größe.zip', 'file/b'])
  assert.deepEqual(readSwitchedOff(level(OTHERS)), [])
})

test('a damaged level.dat is refused', () => {
  assert.throws(() => readSwitchedOff(level([...OTHERS, 99, ...text('x')])))
  assert.throws(() => readSwitchedOff(new Uint8Array([10, 0, 0, 9, 0, 1, 97, 1, 127, 255, 255, 255])))
  assert.throws(() => readSwitchedOff(new Uint8Array()))
})
