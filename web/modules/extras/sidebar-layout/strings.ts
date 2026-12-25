import type { CardId } from './layout.ts'

export const cardNames: Record<CardId, string> = {
  'dependencies-card': 'Dependencies',
  'project-cards-modpacks': 'In modpacks',
  'project-cards-tools': 'Tools',
}

export const strings = {
  edit: 'Edit cards',
  hint: 'Once you move a card, these cards stay together at the end of the sidebar.',
  moveUp: 'Move up',
  moveDown: 'Move down',
  hide: 'Hide',
  show: 'Show',
  named: (action: string, card: string) => `${action}: ${card}`,
  hidden: 'Hidden',
  hiddenElsewhere: 'Hidden, not on this page',
  reset: 'Reset',
  done: 'Done',
  moved: (card: string, position: number, count: number) => `${card} moved to position ${position} of ${count}`,
  nowHidden: (card: string) => `${card} hidden`,
  nowShown: (card: string) => `${card} shown`,
  wasReset: 'Original order restored, all cards shown',
}
