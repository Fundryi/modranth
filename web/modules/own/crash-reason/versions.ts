interface Version {
  numbers: number[]
  test: { stage: number; numbers: number[] } | null
  build: string
}

interface Range {
  from: { version: Version; isIn: boolean }
  to: { version: Version; isIn: boolean } | null
}

const STAGES = ['alpha', 'beta', 'pre', 'rc']
const LOADERS = ['fabric', 'forge', 'neoforge', 'quilt', 'mc', 'minecraft']
const NUMBERS = /^\d+(?:\.\d+)*$/
const TEST = /^(alpha|beta|pre|rc)\.?(\d+(?:\.\d+)*)?$/
const FROM = /^(?:version )?(\S+) or (?:later|above|newer)$/
const BETWEEN = /^any version between (\S+) \((in|ex)clusive\) and (\S+) \((in|ex)clusive\)$/
const MAVEN = /^([[(])\s*([^\s,]+)\s*,\s*([^\s,]*?)\s*([\])])$/

const numbersOf = (text: string) => text.split('.').map(Number)

function compareNumbers(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0)
  return 0
}

function compare(a: Version, b: Version): number {
  const byNumbers = compareNumbers(a.numbers, b.numbers)
  if (byNumbers || !(a.test || b.test)) return byNumbers
  if (!a.test || !b.test) return a.test ? -1 : 1
  return a.test.stage - b.test.stage || compareNumbers(a.test.numbers, b.test.numbers)
}

function read(text: string, minecraft: string): Version | null {
  const isGame = (part: string) => part === minecraft || part === minecraft.split('.').slice(0, 2).join('.')
  const partsOf = (one: string) => one.toLowerCase().split(/[-_ ]/).map((part) => part.replace(/^(?:v|mc)(?=\d)/, '')).filter((part) => part && !LOADERS.includes(part))
  const [main = '', ...build] = text.split('+')
  const own = partsOf(main)
  const parts = own.length > 1 || build.length ? own.filter((part) => !isGame(part)) : own
  const [first, second, ...more] = parts.length ? parts : partsOf(build.join('-')).filter((part) => !isGame(part))
  const test = second === undefined ? null : TEST.exec(second)
  if (!first || !NUMBERS.test(first) || !(parts.length || first.includes('.')) || more.length || (second !== undefined && !test)) return null
  return { numbers: numbersOf(first), build: build.join('+'), test: test && { stage: STAGES.indexOf(test[1] ?? ''), numbers: numbersOf(test[2] ?? '0') } }
}

function readRange(text: string, minecraft: string): Range | null {
  const limit = (version: string, isIn: boolean) => {
    const known = read(version, minecraft)
    return known && { version: known, isIn }
  }
  const after = FROM.exec(text)
  if (after) {
    const from = limit(after[1] ?? '', true)
    return from && { from, to: null }
  }
  const between = BETWEEN.exec(text)
  const maven = MAVEN.exec(text)
  const from = between ? limit(between[1] ?? '', between[2] === 'in') : maven ? limit(maven[2] ?? '', maven[1] === '[') : null
  if (!from) return null
  if (maven && !maven[3]) return { from, to: null }
  const to = between ? limit(between[3] ?? '', between[4] === 'in') : limit(maven?.[3] ?? '', maven?.[4] === ']')
  return to && { from, to }
}

function holds({ from, to }: Range, version: Version): boolean {
  const above = compare(version, from.version)
  const isSame = ({ build }: Version) => build === version.build
  if (above < 0 || (above === 0 && !(from.isIn && (!from.version.build || isSame(from.version))))) return false
  if (!to) return true
  return compareNumbers(version.numbers, to.version.numbers) < 0 || (to.isIn && compare(version, to.version) === 0 && isSame(to.version))
}

export interface Asked {
  wanted: string
  found: string
}

export function surelyFits(next: string, installed: string, asked: Asked[], minecraft: string): boolean {
  const [version, own] = [read(next, minecraft), read(installed, minecraft)]
  if (!version || !own || !asked.length) return false
  return asked.every(({ wanted, found }) => {
    const range = readRange(wanted, minecraft)
    const there = read(found, minecraft)
    return !!range && !!there && compare(there, own) === 0 && holds(range, version)
  })
}
