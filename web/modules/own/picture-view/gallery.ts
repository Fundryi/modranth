import type { KeyedPlace, ReadyApi } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { onCdn } from '../../shared/cdn.ts'
import { lessMotion } from '../../shared/motion.ts'
import { strings } from './strings.ts'

export interface Hit {
  project_id?: unknown
  featured_gallery?: unknown
  gallery?: unknown
}

interface Spot extends KeyedPlace {
  card: Element
  first: string | null
  more: string[]
}

type Pictures = Pick<Spot, 'first' | 'more'>

const CARDS = '.search.mt-2 .grid-project-list .project-card-container'
const FRAME = '.aspect-\\[2\\/1\\]'
const LEFT: Shape[] = [['path', { d: 'm15 18-6-6 6-6' }]]
const RIGHT: Shape[] = [['path', { d: 'm9 18 6-6-6-6' }]]
const SWIPE_PX = 36
const WHEEL_PX = 50
const WHEEL_REST_MS = 180
const NO_CLICK_MS = 400
const FADE_MS = 180
const SHIFT_PX = 12
const NEAR_PX = 400

function scroller(from: Element): Element | null {
  for (let up = from.parentElement; up; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up
  return null
}

function picturesOf(hit: Hit): Pictures | null {
  const first = hit.featured_gallery ?? null
  if (first !== null && !(typeof first === 'string' && onCdn(first))) return null
  const all = Array.isArray(hit.gallery) ? hit.gallery.filter((url): url is string => typeof url === 'string' && onCdn(url)) : []
  const more = [...new Set(all)].filter((url) => url !== first)
  return more.length ? { first, more } : null
}

function draw(element: HTMLElement, { card, parent, first, more }: Spot, onUnmount: (fn: () => void) => void): void {
  const doc = element.ownerDocument
  const win = doc.defaultView
  const link = card.querySelector(':scope>a')
  const own = first === null
  const base = own ? 0 : 1
  const list = own ? [...more] : [first, ...more]
  const loads = new Map<string, Promise<HTMLImageElement | null>>()
  let at = 0
  let turn = 0
  let gone = false
  let shown: HTMLImageElement | null = null

  const where = el(doc, 'div', { class: 'modranth-gallery-where', attrs: { 'aria-hidden': 'true' } })
  const said = el(doc, 'span', { class: 'modranth-gallery-said', attrs: { 'aria-live': 'polite' } })
  const arrow = (dir: -1 | 1) => {
    const button = el(doc, 'button', { class: `modranth-gallery-turn ${dir < 0 ? 'back' : 'on'}`, attrs: { type: 'button', tabindex: '-1', 'aria-label': dir < 0 ? strings.previous : strings.next } }, [icon(doc, 16, dir < 0 ? LEFT : RIGHT, 24, 2.5)])
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      void go(dir)
    })
    return button
  }
  const back = arrow(-1)
  const on = arrow(1)

  const mark = () => {
    if (where.childElementCount !== list.length) where.replaceChildren(...list.map(() => el(doc, 'span')))
    ;[...where.children].forEach((part, n) => part.classList.toggle('now', n === at))
    back.disabled = at === 0
    on.disabled = at === list.length - 1
    element.classList.toggle('moved', at > 0)
    element.classList.toggle('alone', list.length < 2 || (own && !shown))
  }

  const load = (url: string) => {
    let wait = loads.get(url)
    if (!wait) {
      const img = el(doc, 'img', { class: 'modranth-gallery-shot', attrs: { alt: '', draggable: 'false' } })
      img.src = url
      wait = img.decode().then(
        () => img,
        () => (img.complete && img.naturalWidth ? img : null),
      )
      loads.set(url, wait)
    }
    return wait
  }
  const drop = (url: string) => {
    const n = list.indexOf(url, base)
    if (n < 0 || n === at) return
    list.splice(n, 1)
    if (n < at) at--
    mark()
  }
  const warm = () => {
    for (const url of [list[at + 1], at > base ? list[at - 1] : undefined]) if (url) void load(url).then((img) => img || gone || drop(url))
  }

  const show = (img: HTMLImageElement | null, dir: number) => {
    const old = [...element.querySelectorAll('.modranth-gallery-shot')].filter((shot) => shot !== img)
    const clear = () => {
      if (shown === img) for (const shot of old) shot.remove()
    }
    const still = lessMotion()
    shown = img
    if (img) {
      for (const running of img.getAnimations()) running.cancel()
      element.insertBefore(img, back)
      if (still) clear()
      else img.animate([{ opacity: 0, transform: `translateX(${dir * SHIFT_PX}px)` }, { opacity: 1, transform: 'none' }], { duration: FADE_MS, easing: 'ease-out' }).onfinish = clear
    } else if (still) clear()
    else for (const shot of old) shot.animate({ opacity: [getComputedStyle(shot).opacity, '0'] }, { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' }).onfinish = () => shot.remove()
  }

  const begin = async () => {
    for (let url = list[0]; !gone && url !== undefined; url = list[0]) {
      const img = await load(url)
      if (gone) return
      if (img) {
        show(img, 0)
        break
      }
      list.shift()
    }
    mark()
  }

  const go = async (dir: number) => {
    if (own && !shown) return
    const mine = ++turn
    while (!gone) {
      const next = at + dir
      const url = list[next]
      if (next < 0 || url === undefined) return
      const img = next < base ? null : await load(url)
      if (gone || mine !== turn) return
      if (next >= base && !img) {
        drop(url)
        continue
      }
      at = next
      show(img, dir)
      mark()
      said.textContent = strings.position({ now: at + 1, all: list.length })
      warm()
      return
    }
  }

  const listen = (target: EventTarget, type: string, fn: (event: never) => void, options?: AddEventListenerOptions) => {
    target.addEventListener(type, fn as EventListener, options)
    onUnmount(() => target.removeEventListener(type, fn as EventListener, options))
  }
  const onPicture = (event: MouseEvent) => event.clientY <= parent.getBoundingClientRect().bottom

  let pushed = 0
  let wheeled = 0
  let spent = false
  let from: { id: number; x: number; y: number } | null = null
  let hush = 0

  listen(card, 'pointerenter', warm)
  listen(card, 'focusin', warm)
  listen(card, 'keydown', (event: KeyboardEvent) => {
    const dir = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!dir || event.target !== link || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    void go(dir)
  })
  listen(
    card,
    'wheel',
    (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || !onPicture(event)) return
      if (event.timeStamp - wheeled > WHEEL_REST_MS) {
        pushed = 0
        spent = false
      }
      wheeled = event.timeStamp
      pushed += event.deltaX
      if (spent || Math.abs(pushed) < WHEEL_PX) return
      spent = true
      void go(Math.sign(pushed))
    },
    { passive: true },
  )
  listen(card, 'pointerdown', (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' && onPicture(event)) from = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  const lift = (event: PointerEvent) => {
    const start = from
    if (!start || event.pointerId !== start.id) return
    from = null
    const across = event.clientX - start.x
    if (event.type !== 'pointerup' || Math.abs(across) < SWIPE_PX || Math.abs(across) < 1.5 * Math.abs(event.clientY - start.y)) return
    hush = event.timeStamp + NO_CLICK_MS
    void go(across < 0 ? 1 : -1)
  }
  if (win) {
    listen(win, 'pointerup', lift)
    listen(win, 'pointercancel', lift)
  }
  listen(
    card,
    'click',
    (event: MouseEvent) => {
      if (event.timeStamp > hush) return
      event.preventDefault()
      event.stopPropagation()
    },
    { capture: true },
  )
  onUnmount(() => {
    gone = true
  })
  if (own && win && 'IntersectionObserver' in win) {
    const near = new win.IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        near.disconnect()
        void begin()
      },
      { root: scroller(parent), rootMargin: `${NEAR_PX}px 0px` },
    )
    near.observe(parent)
    onUnmount(() => near.disconnect())
  } else if (own) void begin()

  element.className = 'modranth-gallery'
  element.append(back, on, where, said)
  mark()
}

export function gallery(api: ReadyApi, hits: () => Hit[] | null): void {
  let read: Hit[] | null = null
  let known = new Map<string, Pictures>()

  api.islands<Spot>({
    id: 'picture-view',
    places() {
      const found = hits()
      if (!found) return []
      if (found !== read) {
        read = found
        known = new Map(
          found.flatMap((hit): Array<[string, Pictures]> => {
            const pictures = typeof hit.project_id === 'string' ? picturesOf(hit) : null
            return pictures ? [[hit.project_id as string, pictures]] : []
          }),
        )
      }
      if (!known.size) return []
      return [...document.querySelectorAll(CARDS)].flatMap((contents): Spot[] => {
        const card = contents.parentElement
        const id = card?.querySelector(':scope>a[href*="/project/"]')?.getAttribute('href')?.match(/\/project\/([^/?#]+)/)?.[1]
        const pictures = id ? known.get(id) : undefined
        const parent = contents.querySelector(FRAME)
        const stock = parent?.querySelector(':scope>img')
        if (!card || !id || !pictures || !parent || !stock) return []
        if (pictures.first ? stock.getAttribute('src') !== pictures.first : !stock.classList.contains('placeholder-banner')) return []
        return [{ parent, before: null, key: [id, pictures.first, ...pictures.more].join('\n'), marks: { 'data-modranth-pictures': card }, card, ...pictures }]
      })
    },
    render: draw,
  })
}
