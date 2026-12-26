import { defineTexts } from '../../../loader/src/texts.ts'

export const cardNames = defineTexts('sidebar-layout.card', {
  'dependencies-card': 'Dependencies',
  'project-cards-modpacks': 'In modpacks',
  'project-cards-tools': 'Tools',
})

export const strings = defineTexts('sidebar-layout', {
  edit: 'Edit cards',
  hint: 'Once you move a card, these cards stay together at the end of the sidebar.',
  moveUp: 'Move up',
  moveDown: 'Move down',
  hide: 'Hide',
  show: 'Show',
  moveUpCard: 'Move up: {card}',
  moveDownCard: 'Move down: {card}',
  hideCard: 'Hide: {card}',
  showCard: 'Show: {card}',
  hidden: 'Hidden',
  hiddenElsewhere: 'Hidden, not on this page',
  reset: 'Reset',
  done: 'Done',
  moved: '{card} moved to position {position} of {count}',
  nowHidden: '{card} hidden',
  nowShown: '{card} shown',
  wasReset: 'Original order restored, all cards shown',
})
