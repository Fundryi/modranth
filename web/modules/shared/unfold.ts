const COLD_MS = 120
const WARM_MS = 50
const LEAVE_MS = 120
const CHECK_MS = 400
const GAP = 8
const OPEN = 'modranth-unfolded'
const WIDE = '--modranth-wide'

interface Unfolding {
  edge: number
  label(): HTMLElement | null
  mates(): HTMLElement[]
}

const besides = (a: HTMLElement, b: HTMLElement) => a.offsetTop < b.offsetTop + b.offsetHeight && b.offsetTop < a.offsetTop + a.offsetHeight

export function unfolds(slot: HTMLElement, button: HTMLElement, { edge, label, mates }: Unfolding, onUnmount: (fn: () => void) => void): () => void {
  let timer = 0
  let check = 0
  let moved: HTMLElement[] = []
  const later = (ms: number, fn: () => void) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(fn, ms)
  }
  const isOpen = () => slot.classList.contains(OPEN)
  const openMate = () => mates().find((mate) => mate !== slot && mate.classList.contains(OPEN))
  const isWanted = () => button.matches(':hover,:focus-visible,[aria-expanded=true]') || mates().some((mate) => mate.matches('.modranth-slot:hover'))

  const unfold = () => {
    const name = label()
    const row = slot.parentElement
    if (!name || !row) return
    const { borderRightWidth, paddingLeft } = getComputedStyle(button)
    const text = name.getBoundingClientRect()
    const inner = text.right - button.getBoundingClientRect().left - parseFloat(paddingLeft) + parseFloat(borderRightWidth)
    const wide = Math.max(Math.ceil(inner + 2 * edge), parseFloat(openMate()?.style.getPropertyValue(WIDE) || '0'))
    const more = wide - slot.offsetWidth
    if (more <= GAP) return
    const line = mates().filter((mate) => besides(mate, slot))
    const at = line.indexOf(slot)
    const first = line[0] ?? slot
    const last = line.at(-1) ?? slot
    const start = row === slot.offsetParent ? 0 : row.offsetLeft
    const before = first.previousElementSibling
    const end = before instanceof HTMLElement && besides(before, first) ? before.offsetLeft + before.offsetWidth + GAP : start
    const toLeft = slot.offsetLeft + slot.offsetWidth - wide >= start
    const room = toLeft ? first.offsetLeft - end : start + row.clientWidth - last.offsetLeft - last.offsetWidth
    const push = Math.min(more, Math.max(0, room)) * (toLeft ? -1 : 1)
    slot.style.setProperty(WIDE, `${wide}px`)
    slot.style.setProperty(`${WIDE}-edge`, `${(wide - inner) / 2}px`)
    slot.style.justifyContent = toLeft ? '' : 'flex-start'
    for (const [i, mate] of line.entries()) {
      mate.classList.toggle(OPEN, mate === slot)
      mate.style.translate = (toLeft ? i < at : i > at) ? `${push}px` : ''
    }
    moved = line
    window.clearInterval(check)
    check = window.setInterval(foldUnlessWanted, CHECK_MS)
    window.addEventListener('resize', fold)
  }
  const fold = () => {
    window.clearInterval(check)
    window.removeEventListener('resize', fold)
    if (!isOpen()) return
    slot.classList.remove(OPEN)
    for (const mate of moved) mate.style.translate = ''
  }
  const foldUnlessWanted = () => {
    if (!isOpen() || !isWanted()) fold()
  }
  const open = () => {
    if (!isOpen()) unfold()
  }
  const closeSoon = () => later(LEAVE_MS, foldUnlessWanted)

  slot.classList.add('modranth-slot')
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return
    later(openMate() ? WARM_MS : COLD_MS, open)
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
    fold()
  })
  return () => {
    if (isOpen()) unfold()
  }
}
