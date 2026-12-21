import type { Settings } from './settings.ts'
import { showCard } from './ui/card.ts'

export interface UpdateState {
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

export function moduleCount(count: number): string {
  return count === 1 ? '1 module' : `${count} modules`
}

export function showUpdatePrompt(win: Window, update: UpdateState, modules: number, reapply: () => void): void {
  update.promptShown = true
  const notNow = () => {
    update.answer = 'not now'
  }
  const card = showCard(win, {
    name: 'prompt',
    lines: [`Modrinth App updated to ${update.current}.`, `Re-apply ${moduleCount(modules)}?`],
    strongFirstLine: true,
    meta: 'You can switch to automatic in modranth settings.',
    actions: [
      {
        label: 'Re-apply',
        style: 'primary',
        run() {
          update.answer = 'reapply'
          reapply()
        },
      },
      {
        label: 'Not now',
        style: 'quiet',
        run() {
          notNow()
          card.close()
        },
      },
    ],
    onClose: notNow,
  })
}
