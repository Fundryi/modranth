import { defineTexts } from '../../../loader/src/texts.ts'

export const cardNames = defineTexts('sidebar-layout.card', {
  'dependencies-card': 'Dependencies',
  'project-cards-modpacks': 'In modpacks',
  'project-cards-tools': 'Tools',
})

export const strings = defineTexts('sidebar-layout', {
  edit: 'Edit cards',
  hint: 'Applies to every project page.',
  moveUp: 'Move up',
  moveDown: 'Move down',
  hide: 'Hide',
  show: 'Show',
  moveUpCard: 'Move up: {card}',
  moveDownCard: 'Move down: {card}',
  hideCard: 'Hide: {card}',
  showCard: 'Show: {card}',
  hidden: 'Hidden',
  reset: 'Reset',
  done: 'Done',
  moved: '{card} moved to position {position} of {count}',
  nowHidden: '{card} hidden',
  nowShown: '{card} shown',
  wasReset: 'Original order restored, all cards shown',
})
