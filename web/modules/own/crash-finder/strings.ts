const mods = (count: number) => (count === 1 ? '1 mod' : `${count} mods`)
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''))
const few = (names: string[]) => (names.length > 6 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : list(names))

export const strings = {
  tool: 'Find a crash',
  toolWhy: 'Find the mod that crashes the game',
  title: 'Find the mod that crashes',
  how: (rounds: number) => `Half of your mods are turned off. Then you start the game and say here if it still crashes. After about ${rounds === 1 ? '1 round' : `${rounds} rounds`} one mod is left. At the end everything is put back as it was.`,
  world: 'Use a new or a copied world. Missing mods can damage a world.',
  unknown: (count: number) => (count === 1 ? '1 mod is not from Modrinth. What it needs is not known, so the result can be wrong.' : `${count} mods are not from Modrinth. What they need is not known, so the result can be wrong.`),
  start: 'Start',
  cancel: 'Cancel',
  reading: 'Reading what your mods need...',
  offline: 'Modrinth did not answer, so it is not known what your mods need. Nothing was changed. Try again later.',
  notSaved: 'The list of your mods could not be saved. Nothing was changed.',
  changed: 'The list of mods has changed. Nothing was turned off. Try again.',
  round: (round: number, about: number) => `Round ${round} of about ${about}`,
  left: (left: number, all: number, off: number) => {
    const possible = left === 1 ? `1 of ${mods(all)} can still be the one.` : `${left} of ${mods(all)} can still be the one.`
    if (left === off) return `${possible} ${left === 1 ? 'It is' : 'They are'} off now.`
    return `${possible} ${Math.abs(left - 2 * off) < 2 && left > 3 ? 'Half of them are' : off === 1 ? '1 of them is' : `${off} of them are`} off now.`
  },
  ask: 'Start the game: does it still crash?',
  crashes: 'It still crashes',
  works: 'It works now',
  stop: 'Stop and put everything back',
  switching: 'Your mods are being switched...',
  running: 'The game is running. Close it, then say what happened.',
  runningEnd: 'The game is running. Close it first.',
  notSwitched: 'Not every mod is switched as this round needs it. Close the game if it is running, then try again.',
  again: 'Switch again',
  notBack: 'Not every mod is back yet. Close the game if it is running, then try again.',
  putBack: 'Put everything back',
  gone: (names: string[]) => `Everything is back. Not in the list any more: ${few(names)}.`,
  done: 'Done',
  likely: 'It is most likely ',
  or: ' or ',
  proof: (count: number) => (count === 1 ? 'With it the game crashed, without it the game worked.' : 'They need each other. With them the game crashed, without them the game worked.'),
  together: 'It can be that it only crashes together with another mod.',
  notModrinth: 'It is not from Modrinth. It can also be that it only missed a mod that was off.',
  needIt: (names: string[]) => (names.length === 1 ? `${names[0]} needs it and is turned off with it.` : `${mods(names.length)} need it and are turned off with it: ${few(names)}.`),
  putBackWithout: (names: string[]) => `Put everything back and turn off ${names.length === 1 ? names[0] : `these ${names.length}`}`,
  none: 'It also crashes with all of these mods off. So none of them is the reason.',
  allGone: 'The mods that could still be the one are not in the list any more.',
}
