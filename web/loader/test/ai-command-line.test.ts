import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCommand, splitLine } from '../../ai/command-line.ts'

const FOLDER = "C:\\Users\\Alex\\My pack's"
const windows = { isWindows: true, known: { INST_NAME: "My pack's", INST_DIR: FOLDER } }
const linux = { isWindows: false, known: { INST_NAME: 'My pack', INST_DIR: '/home/alex/My pack' } }
const values = (line: string) => splitLine(line)?.map(({ value }) => value) ?? null

test('a command is split like the shlex crate of the app does it', () => {
  assert.deepEqual(values(`a 'b c' "d \\"e\\" \\x" f\\ g ""`), ['a', 'b c', 'd "e" \\x', 'f g', ''])
  assert.deepEqual(values('C:\\Tools\\a.exe'), ['C:Toolsa.exe'])
  assert.deepEqual(values('a # b'), ['a'])
  assert.deepEqual(values('a b#c'), ['a', 'b#c'])
  for (const broken of [`a 'b`, 'a "b', 'a\\', '"C:\\a\\"']) assert.equal(values(broken), null, broken)
})

test('paths of Windows are put in quotes, and arrive as they were written', () => {
  assert.deepEqual(values(readCommand('C:\\Tools\\a.exe /to:D:\\b x', windows)), ['C:\\Tools\\a.exe', '/to:D:\\b', 'x'])
  assert.equal(readCommand('$INST_DIR\\a.cmd', windows), '"$INST_DIR\\a.cmd"')
  assert.equal(readCommand("'C:\\My tools\\a.exe' x", windows), "'C:\\My tools\\a.exe' x")
  assert.equal(readCommand('mangohud', linux), 'mangohud')
  assert.equal(readCommand('$INST_DIR/a.sh a\\ b', linux), "'$INST_DIR/a.sh' a\\ b")
})

test('what the app could not run is refused with the way out', () => {
  for (const [line, why] of [['C:\\My tools\\a.exe', /has a space/], ['C:\\Program Files (x86)\\a.exe', /has a space/], ['a.exe && b.exe', /no shell/], ['a.exe > b.txt', /no shell/], ['a.exe %APPDATA%', /does not fill in/], ['copy a b', /cmd \/c copy/], ['a.exe "x', /not closed/], ['a.exe # x', /after a #/], ['a.exe "b"\\c', /partly in quotes/], ['a.exe "\\\\server\\x"', /network path/], ['""', /no program/]] as const) {
    assert.throws(() => readCommand(line, windows), why, line)
  }
  assert.throws(() => readCommand('~/a.sh', linux), /\$HOME/)
  assert.throws(() => readCommand('sh -c a && b', linux), /sh -c/)
  assert.equal(readCommand('cmd /c copy a b && c', windows), 'cmd /c copy a b && c')
})
