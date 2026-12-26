export type Part = string | { name: string }

const name = (text: string): Part => ({ name: text })
const list = (parts: string[]) => `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`

export const strings = {
  title: (count: number) => (count === 1 ? '1 thing to fix before you play' : `${count} things to fix before you play`),
  window: 'Check before you play',
  nothing: 'Nothing left to fix.',
  missing: (mod: string, needed: string): Part[] => [name(mod), ' needs ', name(needed), '. It is not installed.'],
  missingFor: (needed: string, count: number, packs: boolean): Part[] => [name(needed), ` is missing. ${count} of your ${packs ? 'mods and packs' : 'mods'} need it.`],
  off: (mod: string, needed: string): Part[] => [name(mod), ' needs ', name(needed), ', which is turned off.'],
  offFor: (needed: string, count: number, packs: boolean): Part[] => [name(needed), ` is turned off. ${count} of your ${packs ? 'mods and packs' : 'mods'} need it.`],
  double(mod: string, versions: string[]): Part[] {
    const two = versions.length === 2
    const which = new Set(versions).size === 1 ? `${two ? 'both' : 'all'} ${versions[0]}` : list(versions)
    return [name(mod), ` is installed ${two ? 'twice' : `${versions.length} times`}, ${which}.`]
  },
  conflict: (mod: string, other: string): Part[] => [name(mod), ' does not work with ', name(other), '.'],
  show: 'Show it',
  turnOn: 'Turn it on',
  turnOffOlder: (count: number) => (count === 1 ? 'Turn off the older one' : 'Turn off the older ones'),
  turnOff: (what: string) => `Turn off ${what}`,
  keepOne: 'Keep only one',
  keep: (version: string) => `Keep only ${version}`,
  ignore: 'Ignore',
  ignoreWhat: (what: string) => `Ignore: ${what}`,
  showAll: 'Show all',
  ignored: (count: number) => `Ignored: ${count}`,
  showAgain: 'Show again',
}
