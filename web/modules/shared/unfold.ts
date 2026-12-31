const COLD_MS = 120
const WARM_MS = 50
const LEAVE_MS = 120
const GAP = 8
const OPEN = 'modranth-unfolded'

interface Unfolding {
  edge: number
  least?: number
  label(): HTMLElement | null
  mates(): HTMLElement[]
}

const besides = (a: HTMLElement, b: HTMLElement) => a.offsetTop < b.offsetTop + b.offsetHeight && b.offsetTop < a.offsetTop + a.offsetHeight

export function unfolds(slot: HTMLElement, button: HTMLElement, { edge, least = 0, label, mates }: Unfolding, onUnmount: (fn: () => void) => void): () => void {
  let timer = 0
  const later = (ms: number, fn: () => void) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(fn, ms)
  }
  const isOpen = () => slot.classList.contains(OPEN)
  const isWanted = () => button.matches(':hover,:focus-visible,[aria-expanded=true]')

  const lay = (open: boolean) => {
    const name = label()
    const row = slot.parentElement
    if (!name || !row) return
    const { borderRightWidth, paddingLeft } = getComputedStyle(button)
    const text = name.getBoundingClientRect()
    const inner = text.right - button.getBoundingClientRect().left - parseFloat(paddingLeft) + parseFloat(borderRightWidth)
    const side = Math.max(edge, (least - inner) / 2)
    const wide = Math.ceil(inner + 2 * side)
    const more = wide - slot.offsetWidth
    if (open && more <= GAP) return
    const line = mates().filter((mate) => besides(mate, slot))
    const at = line.indexOf(slot)
    const first = line[0] ?? slot
    const start = row === slot.offsetParent ? 0 : row.offsetLeft
    const before = first.previousElementSibling
    const end = before instanceof HTMLElement && besides(before, first) ? before.offsetLeft + before.offsetWidth + GAP : start
    const toLeft = slot.offsetLeft + slot.offsetWidth - wide >= start
    const push = toLeft ? -Math.min(more, Math.max(0, first.offsetLeft - end)) : more
    slot.style.setProperty('--modranth-wide', `${wide}px`)
    slot.style.setProperty('--modranth-wide-edge', `${side}px`)
    slot.style.justifyContent = toLeft ? '' : 'flex-start'
    for (const [i, mate] of line.entries()) {
      mate.classList.toggle(OPEN, open && mate === slot)
      mate.style.translate = open && (toLeft ? i < at : i > at) ? `${push}px` : ''
    }
  }
  const open = () => {
    if (!isOpen()) lay(true)
  }
  const closeSoon = () =>
    later(LEAVE_MS, () => {
      if (isOpen() && !isWanted()) lay(false)
    })

  slot.classList.add('modranth-slot')
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    later(mates().some((mate) => mate.classList.contains(OPEN)) ? WARM_MS : COLD_MS, open)
  })
  button.addEventListener('pointerleave', closeSoon)
  button.addEventListener('focus', () => {
    if (button.matches(':focus-visible')) later(0, open)
    else if (isOpen()) closeSoon()
  })
  button.addEventListener('blur', () => {
    if (isOpen()) closeSoon()
  })
  onUnmount(() => {
    window.clearTimeout(timer)
    if (isOpen()) lay(false)
  })
  return () => {
    if (isOpen()) lay(true)
  }
}
