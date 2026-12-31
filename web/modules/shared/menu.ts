export function jumpByLetter(panel: HTMLElement, onUnmount: (fn: () => void) => void): void {
  const onKey = (event: KeyboardEvent) => {
    const { key, ctrlKey, metaKey, altKey } = event
    if (key.length !== 1 || key === ' ' || ctrlKey || metaKey || altKey) return
    event.stopImmediatePropagation()
    const items = [...panel.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const next = items.findIndex((item) => item === document.activeElement) + 1
    const letter = key.toLocaleLowerCase()
    ;[...items.slice(next), ...items.slice(0, next)].find((item) => item.textContent?.trim().toLocaleLowerCase().startsWith(letter))?.focus()
  }
  panel.addEventListener('keydown', onKey, true)
  onUnmount(() => panel.removeEventListener('keydown', onKey, true))
}
