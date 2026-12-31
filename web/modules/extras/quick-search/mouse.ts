import type { ReadyApi } from '../../../loader/src/api.ts'

const BACK = 3
const FORWARD = 4

export function guardMouseButtons(api: ReadyApi, openWindow: string): void {
  const isOpen = () => !!document.querySelector(openWindow)
  let wasOpen = false
  const onPress = (event: MouseEvent) => {
    if (event.button === BACK || event.button === FORWARD) wasOpen = isOpen()
  }
  const onRelease = (event: MouseEvent) => {
    if (event.button !== BACK && event.button !== FORWARD) return
    const state = window.history.state as { back?: unknown; forward?: unknown; tabbedModalSheet?: unknown } | null
    const leadsOn = event.button === BACK ? state?.back : state?.forward
    if (state?.tabbedModalSheet || (leadsOn && !wasOpen && !isOpen())) return
    event.preventDefault()
  }
  window.addEventListener('mousedown', onPress, true)
  window.addEventListener('mouseup', onRelease, true)
  api.onDispose(() => {
    window.removeEventListener('mousedown', onPress, true)
    window.removeEventListener('mouseup', onRelease, true)
  })
}
