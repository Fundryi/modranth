import type { Os, Shortcut } from './api.ts'

export type AddShortcut = (shortcut: Shortcut, onError: (e: unknown) => void) => () => void

const OWN_PANEL = '[data-modranth-panel]'

function isTyping(event: KeyboardEvent): boolean {
  const target = event.composedPath()[0]
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input,textarea,select'))
}

export function createShortcuts(win: Window, os: Os): AddShortcut {
  const taken = new Set<string>()
  return (shortcut, onError) => {
    const key = shortcut.key.toLowerCase()
    const command = !!shortcut.ctrlOrMeta
    const shift = !!shortcut.shift
    const name = `${command ? 'Ctrl+' : ''}${shift ? 'Shift+' : ''}${key}`
    if (taken.has(name)) throw new Error(`shortcut ${name} is already used by another module`)
    taken.add(name)
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey !== shift) return
      if (event.key.toLowerCase() !== key) return
      if (event.ctrlKey !== (command && os !== 'macos') || event.metaKey !== (command && os === 'macos')) return
      if (!shortcut.whileTyping && isTyping(event)) return
      if (win.document.querySelector(OWN_PANEL)) return
      try {
        if (shortcut.when && !shortcut.when(event)) return
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) shortcut.run(event)
      } catch (e) {
        onError(e)
      }
    }
    win.addEventListener('keydown', onKey, true)
    return () => {
      taken.delete(name)
      win.removeEventListener('keydown', onKey, true)
    }
  }
}
