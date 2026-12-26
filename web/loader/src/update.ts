import type { Settings } from './settings.ts'
import { defineTexts } from './texts.ts'
import { showCard } from './ui/card.ts'

const strings = defineTexts('update', {
  updated: 'Modrinth App updated to {version}.',
  reapplyModules: 'Re-apply {count, plural, one {# module} other {# modules}}?',
  switchToAutomatic: 'You can switch to automatic in Modranth settings.',
  reapply: 'Re-apply',
  notNow: 'Not now',
})

interface UpdateState {
  kind: 'first start' | 'same version' | 'changed, applied' | 'changed, asking'
  approved: string | null
  current: string
  promptShown: boolean
  answer: 'reapply' | 'not now' | null
}

export function readUpdate(settings: Settings, current: string): UpdateState {
  const approved = settings.approvedAppVersion
  const kind = approved === null ? 'first start' : approved === current ? 'same version' : settings.mode === 'ask' ? 'changed, asking' : 'changed, applied'
  return { kind, approved, current, promptShown: false, answer: null }
}

export function showUpdatePrompt(win: Window, update: UpdateState, modules: number, reapply: () => void): void {
  update.promptShown = true
  const notNow = () => {
    update.answer = 'not now'
  }
  const card = showCard(win, 'prompt', () => ({
    lines: [strings.updated({ version: update.current }), strings.reapplyModules({ count: modules })],
    strongFirstLine: true,
    meta: strings.switchToAutomatic,
    actions: [
      {
        label: strings.reapply,
        style: 'primary',
        run() {
          update.answer = 'reapply'
          reapply()
        },
      },
      {
        label: strings.notNow,
        style: 'quiet',
        run() {
          notNow()
          card.close()
        },
      },
    ],
    onClose: notNow,
  }))
}
