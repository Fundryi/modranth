import { lessMotion } from '../../shared/motion.ts'

const EDGE = 48
const FASTEST = 40
const SLIDE_MS = 120

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

export function moveTo(list: Element, rows: HTMLElement[], row: HTMLElement, index: number): void {
  const at = rows.indexOf(row)
  const to = clamp(index, 0, rows.length - 1)
  if (at < 0 || to === at) return
  const target = rows[to]
  list.insertBefore(row, to > at ? (target?.nextSibling ?? null) : (target ?? null))
  if (lessMotion()) return
  const from = row.offsetHeight * (to > at ? 1 : -1)
  for (const other of rows.slice(Math.min(at, to), Math.max(at, to) + 1)) {
    if (other !== row) other.animate({ transform: [`translateY(${from}px)`, 'none'] }, { duration: SLIDE_MS, easing: 'ease' })
  }
}

export function sortable(scroller: HTMLElement, list: HTMLElement, rowsOf: () => HTMLElement[], moved: () => void): void {
  list.addEventListener('pointerdown', (down) => {
    const target = down.target instanceof Element ? down.target : null
    const row = target?.closest<HTMLElement>('[data-pack]')
    if (down.button !== 0 || !down.isPrimary || !row || target?.closest('button:not(.modranth-order-grip)')) return
    const grab = down.clientY - row.getBoundingClientRect().top
    let y = down.clientY
    let dragging = false
    let frame = 0

    const follow = () => {
      const rows = rowsOf()
      row.style.transform = ''
      const top = rows[0]?.getBoundingClientRect().top ?? 0
      const height = row.offsetHeight
      const wanted = clamp(y - grab, top, top + height * (rows.length - 1))
      moveTo(list, rows, row, Math.round((wanted - top) / height))
      row.style.transform = `translateY(${wanted - row.getBoundingClientRect().top}px)`
    }
    const step = () => {
      if (!row.isConnected) return stop()
      const { top, bottom } = scroller.getBoundingClientRect()
      const past = y < top + EDGE ? y - top - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0
      const before = scroller.scrollTop
      if (past) scroller.scrollTop += clamp(past / 2, -FASTEST, FASTEST)
      if (scroller.scrollTop !== before) follow()
      frame = requestAnimationFrame(step)
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      if (!event.buttons) return stop()
      y = event.clientY
      if (!dragging) {
        if (Math.abs(y - down.clientY) < 4) return
        dragging = true
        list.setPointerCapture(down.pointerId)
        row.classList.add('dragging')
        frame = requestAnimationFrame(step)
      }
      follow()
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      list.removeEventListener('pointermove', onMove)
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) list.removeEventListener(name, stop)
      if (!dragging) return
      dragging = false
      const { transform } = row.style
      row.style.transform = ''
      row.classList.remove('dragging')
      if (transform && !lessMotion()) row.animate({ transform: [transform, 'none'] }, { duration: SLIDE_MS, easing: 'ease' })
      moved()
    }
    list.addEventListener('pointermove', onMove)
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) list.addEventListener(name, stop)
  })
}
