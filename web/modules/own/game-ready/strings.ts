import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('game-ready', {
  loading: 'Loading',
  minutesLeft: 'Loading, about {count} min left',
  secondsLeft: 'Loading, about {count} s left',
  fewSecondsLeft: 'Loading, a few seconds left',
  ready: '{instance} is ready',
  menu: 'The main menu is open. It took {time}.',
  loaded: 'The game has loaded. It took {time}.',
  seconds: '{seconds} s',
  minutes: '{minutes} min {seconds} s',
})
