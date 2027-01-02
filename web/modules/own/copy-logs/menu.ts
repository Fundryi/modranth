import type { ReadyApi } from '../../../loader/src/api.ts'
import { el, icon } from '../../../loader/src/ui/dom.ts'
import { CHECK } from '../../shared/icons.ts'
import { showMenu } from '../../shared/menu.ts'
import { strings } from './strings.ts'

const SHOWN_MS = 1000

export function openMenu(api: ReadyApi, opener: HTMLElement, label: string, entries: Array<{ label: string; copy(): Promise<boolean> }>): () => void {
  let stopTimer = () => {}
  const status = el(document, 'span', { class: 'sr-only', attrs: { role: 'status' } })
  const buttons = entries.map(({ label: text, copy }) => {
    const button: HTMLButtonElement = el(document, 'button', { text, attrs: { type: 'button', role: 'menuitem', tabindex: '-1' }, onClick: () => void choose() })
    const choose = async () => {
      const copied = await copy()
      const answer = copied ? strings.copied : strings.notCopied
      status.textContent = answer
      button.replaceChildren(...(copied ? [icon(document, 16, CHECK)] : []), answer)
      stopTimer()
      stopTimer = api.after(SHOWN_MS, close)
    }
    return button
  })
  const menu = el(document, 'div', { class: 'modranth-copy-menu', attrs: { role: 'menu', 'aria-label': label } }, buttons)
  const root = el(document, 'div', {}, [menu, status])

  const close = showMenu(api, opener, menu, buttons, { root, onClose: () => stopTimer() })
  buttons[0]?.focus({ preventScroll: true })
  return close
}
