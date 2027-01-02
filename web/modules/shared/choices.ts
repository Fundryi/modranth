import type { ReadyApi } from '../../loader/src/api.ts'
import { el, icon } from '../../loader/src/ui/dom.ts'
import { CHECK } from './icons.ts'
import { showMenu } from './menu.ts'

interface Choice {
  label: string
  lead?: Element
  chosen: boolean
  choose(): void
}

export function openChoices(api: ReadyApi, opener: HTMLElement, name: string, label: string, choices: Choice[]): () => void {
  const buttons = choices.map(({ label: text, lead, chosen, choose }) =>
    el(document, 'button', { class: 'custom-focus-indicator', attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(chosen), tabindex: '-1' }, onClick: () => (close(), choose()) }, [
      ...(lead ? [lead] : []),
      el(document, 'span', { class: 'grow modranth-cut', text, attrs: { title: text } }),
      ...(chosen ? [icon(document, 18, CHECK)] : []),
    ]),
  )
  const menu = el(document, 'div', { class: name, attrs: { role: 'menu', 'aria-label': label } }, buttons)

  const close = showMenu(api, opener, menu, buttons, { mayOpenAbove: true })
  ;(buttons[choices.findIndex(({ chosen }) => chosen)] ?? buttons[0])?.focus()
  return close
}
