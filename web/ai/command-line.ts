import { quoted, Refusal } from './api.ts'

export interface Word {
  raw: string
  value: string
  plain: string
  isQuoted: boolean
}

export interface Place {
  isWindows: boolean
  known: Record<string, string>
}

const VARIABLE = /\$(\w+)/g
const JAVA_ARGS = 'INST_JAVA_ARGS'
const NEEDS_QUOTES = /\$INST_(?!JAVA_ARGS\b)\w/
const NEEDS_QUOTES_ON_WINDOWS = /\\|\$(?!INST_JAVA_ARGS\b)\w/
const OF_A_SHELL = /^(?:&&?|\|\|?|;|\d?>>?\S*|<\S*)$/
const DRIVE = /^[a-z]:[\\/]/i
const STARTS_A_PATH = /^(?:[a-z]:|[\\/$.%-])/i
const WINDOWS_SHELL = /(?:^|[\\/])(?:cmd|powershell|pwsh)(?:\.exe)?$/i
const PART_OF_CMD = /^(?:copy|del|erase|dir|echo|md|mkdir|move|rd|rmdir|ren|rename|start|type|mklink|call|set|if|for|cd)$/i

export function splitLine(line: string, remarks: string[] = []): Word[] | null {
  const words: Word[] = []
  for (let at = 0; ;) {
    while (/[ \t\n]/.test(line[at] ?? '')) at++
    if (at >= line.length) return words
    if (line[at] === '#') {
      const end = line.indexOf('\n', at)
      remarks.push(line.slice(at, end < 0 ? undefined : end))
      at = end < 0 ? line.length : end
      continue
    }
    const from = at
    const word: Word = { raw: '', value: '', plain: '', isQuoted: false }
    for (; at < line.length && !/[ \t\n]/.test(line[at] ?? ''); at++) {
      const sign = line[at] ?? ''
      if (sign === "'") {
        const end = line.indexOf("'", at + 1)
        if (end < 0) return null
        word.value += line.slice(at + 1, end)
        word.isQuoted = true
        at = end
      } else if (sign === '"') {
        word.isQuoted = true
        for (at++; line[at] !== '"'; at++) {
          if (at >= line.length) return null
          if (line[at] !== '\\') word.value += line[at]
          else {
            const next = line[++at]
            if (next === undefined) return null
            if (next !== '\n') word.value += /[$`"\\]/.test(next) ? next : `\\${next}`
          }
        }
      } else if (sign === '\\') {
        const next = line[++at]
        if (next === undefined) return null
        word.plain += sign + next
        if (next !== '\n') word.value += next
      } else {
        word.value += sign
        word.plain += sign
      }
    }
    word.raw = line.slice(from, at)
    words.push(word)
  }
}

const fillIn = (line: string, known: Record<string, string>) => line.replace(VARIABLE, (all, name: string) => (Object.hasOwn(known, name) ? (known[name] ?? all) : all))
const refuse = (text: string) => new Refusal('REFUSED', text)

export function readCommand(line: string, { isWindows, known }: Place): string {
  if (/\p{Cc}/u.test(line)) throw new Refusal('BAD_REQUEST', 'A command is one line without control characters.')
  const remarks: string[] = []
  const words = splitLine(line, remarks)
  if (!words) throw refuse(`A quote in this command is not closed, or a backslash stands right before the end or before the closing quote, so the app could not read it.${isWindows ? " Put each path in single quotes, like 'C:\\My folder\\'." : ''}`)
  if (remarks.length) throw refuse('The app leaves out everything after a # in a command. Put the part with the # in single quotes.')
  const [program] = words
  if (!program?.value) throw refuse('There is no program in this command.')
  const isShell = isWindows && WINDOWS_SHELL.test(program.value)
  if (isWindows && PART_OF_CMD.test(program.value)) throw refuse(`${quoted(program.value)} is no program of its own on Windows, it is a part of cmd. Write cmd /c ${program.value} and the rest.`)
  for (const { raw, value, isQuoted } of isShell ? [] : words) {
    if (!isQuoted && OF_A_SHELL.test(raw)) throw refuse(`The app starts one program with its arguments, and no shell is there that knows ${quoted(raw)}. ${isWindows ? 'Start one with cmd /c, or let the user put the commands into a .cmd file and start that.' : "Start one with sh -c and the whole line in single quotes, or let the user put the commands into a script and start that."}`)
    if (isWindows && /%\w+%/.test(value)) throw refuse(`The app does not fill in ${quoted(/%\w+%/.exec(value)?.[0] ?? '')}. Write it like $USERPROFILE instead.`)
  }
  let isInPath = false
  const next = words.map(({ raw, plain, isQuoted }) => {
    if (!isWindows && /^~(?:\/|$)/.test(raw)) throw refuse('The app does not fill in ~ here. Write $HOME instead.')
    if (isWindows && isInPath && !isQuoted && raw.includes('\\') && !STARTS_A_PATH.test(raw)) throw refuse("A path in this command has a space, so it would be cut there. Put the whole path in single quotes, like 'C:\\My folder\\backup.cmd'.")
    isInPath = !isQuoted && (DRIVE.test(raw) || (isInPath && !STARTS_A_PATH.test(raw)))
    if (isWindows && /(?:^|[^\\])"\\\\[^\\]/.test(raw)) throw refuse('In double quotes the app takes away one of the two backslashes at the start of a network path. Put it in single quotes.')
    if (!(isWindows ? NEEDS_QUOTES_ON_WINDOWS : NEEDS_QUOTES).test(plain)) return raw
    if (isQuoted) throw refuse(`${quoted(raw)} is only partly in quotes${isWindows ? ', and outside of them the app swallows each backslash' : ''}. Put all of it in single quotes.`)
    return fillIn(raw, known).includes("'") ? `"${raw}"` : `'${raw}'`
  })
  const command = next.every((word, i) => word === words[i]?.raw) ? line.trim() : next.join(' ')
  const filled = splitLine(fillIn(command, known))
  if (!filled || (!command.includes(`$${JAVA_ARGS}`) && filled.length !== words.length)) throw refuse('With the name or the folder of this instance filled in, the app could not read this command, because there is a quote or a space in it. Write the path itself instead of $INST_NAME or $INST_DIR.')
  return command
}
