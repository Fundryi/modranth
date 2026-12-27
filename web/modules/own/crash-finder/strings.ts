import { defineTexts, listed } from '../../../loader/src/texts.ts'

export const strings = defineTexts('crash-finder', {
  tool: 'Find a crash',
  toolTip: 'Find a crash: find the mod that crashes the game',
  title: 'Find the mod that crashes',
  how: 'Half of your mods are turned off. Then you start the game, do what made it crash, and say here if it still crashes. After about {rounds, plural, one {# round} other {# rounds}} one mod is left. At the end everything is put back as it was.',
  world: 'Use a new or a copied world. Missing mods can damage a world.',
  unknown: '{count, plural, one {# mod is not from Modrinth. What it needs is not known, so the result can be wrong.} other {# mods are not from Modrinth. What they need is not known, so the result can be wrong.}}',
  start: 'Start',
  reading: 'Reading what your mods need...',
  offline: 'Modrinth did not answer, so it is not known what your mods need. Nothing was changed. Try again later.',
  notSaved: 'The list of your mods could not be saved. Nothing was changed.',
  allNeeded: 'Every mod that can be turned off is needed by one that has to stay on. Nothing was turned off.',
  changed: 'The list of mods has changed. Nothing was turned off. Try again.',
  round: 'Round {round} of about {about}',
  possible: '{left} of {all, plural, one {# mod} other {# mods}} can still be the one.',
  allOff: '{count, plural, one {It is off now.} other {They are off now.}}',
  halfOff: 'Half of them are off now.',
  someOff: '{count, plural, one {# of them is off now.} other {# of them are off now.}}',
  allOn: 'It did not crash once until now. All mods are on again, to see if it crashes at all.',
  noneOn: 'All these mods are off now, to see if one of them is the reason at all.',
  ask: 'Start the game and do what made it crash: does it still crash?',
  byAi: 'An AI is searching. You can stop it at any time.',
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
  gone: 'Everything is back. Not in the list any more: {mods}.',
  done: 'Done',
  likely: 'It is most likely {mods}.',
  or: '{before} or {last}',
  proofOne: 'With it the game crashed, without it the game worked.',
  proofTogether: 'They need each other. With them the game crashed, without them the game worked.',
  together: 'It can be that it only crashes together with another mod.',
  notModrinth: 'It is not from Modrinth. It can also be that it only missed a mod that was off.',
  neededByOne: '{mod} needs it and is turned off with it.',
  neededBy: '{count, plural, one {# mod needs it and is turned off with it: {mods}.} other {# mods need it and are turned off with it: {mods}.}}',
  putBackWithoutOne: 'Put everything back and turn off {mod}',
  putBackWithout: 'Put everything back and turn off these {count}',
  none: 'It also crashes with all of these mods off. So none of them is the reason.',
  never: 'It did not crash once, not even with all mods on. So no mod is named. Play until it crashes again, then you know what to do in each round.',
  allGone: 'The mods that could still be the one are not in the list any more.',
  moreNames: '{count} more',
})

export const few = (names: string[]): string => (names.length > 6 ? listed([...names.slice(0, 5), strings.moreNames({ count: names.length - 5 })]) : listed(names))

export function leftText(left: number, all: number, off: number): string {
  const now = left === off ? strings.allOff({ count: left }) : Math.abs(left - 2 * off) < 2 && left > 3 ? strings.halfOff : strings.someOff({ count: off })
  return `${strings.possible({ left, all })} ${now}`
}
