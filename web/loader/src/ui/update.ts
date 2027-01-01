import { drawMarkdown } from '../../../modules/shared/markdown.ts'
import { words } from '../../../modules/shared/words.ts'
import { defineTexts, forIntl } from '../texts.ts'
import type { Updater, UpdateState } from '../updater.ts'
import { showCard, type Card } from './card.ts'
import { BASE_CSS, createHost, el, focused, icon } from './dom.ts'
import { button, setText, type OpenLink, type Trouble } from './parts.ts'

const RELEASES = 'https://github.com/Fundryi/modranth/releases'
const WHOLE_TIME_S = 10

export const updateStrings = defineTexts('updates', {
  here: 'Modranth {version} is here',
  ready: 'Modranth {version} is ready',
  updated: 'Modranth is updated to {version}',
  youHave: 'You have {version}.',
  nextStart: 'It starts with the next start of the app.',
  restartsIn: 'The app restarts in {seconds, plural, one {# second} other {# seconds}}.',
  seeNews: "See what's new",
  later: 'Later',
  restartNow: 'Restart now',
  restarting: 'The app restarts',
  news: "What's new in Modranth {version}",
  released: 'Released on {date}',
  noNews: 'The list of changes could not be loaded right now.',
  onGitHub: 'Read it on GitHub',
  update: 'Update and restart',
  tryAgain: 'Try again',
  loading: 'Downloading, {megabytes} MB',
  waitsForGame: 'A game is running. Close it first, or restart the app later.',
  waitsForInstall: 'The app is still installing something. Restart it when that is done.',
  waitsForAi: 'An AI is working in the app. Restart it when that is done.',
  waitsForOpened: 'The app was opened with a file or a link and would open it again. Close the app and start it normally.',
  waitsForHand: 'The app did not restart. Close it and open it again.',
  administrator: 'The Modrinth App runs as administrator. Start it normally, then Modranth can be updated.',
  notFound: 'Could not look for a new version',
  notUpdated: 'Modranth was not updated',
  look: 'Check for updates',
  lookTitle: 'New versions',
  lookText: 'Modranth looks for one when the app starts.',
  looking: 'Looking for a new version',
  newest: 'You have the newest version, {version}',
  checkedAt: 'Checked at {time}.',
  updatingTo: 'Updating to {version}',
})
const strings = updateStrings

const waiting = { game: 'waitsForGame', install: 'waitsForInstall', ai: 'waitsForAi', opened: 'waitsForOpened', hand: 'waitsForHand' } as const

const CSS = `${BASE_CSS}
dialog{margin:auto;padding:0;width:min(560px,calc(100vw - 32px));max-height:min(640px,calc(100vh - 96px));overflow:hidden;color:var(--m-text);background:var(--m-raised);border:1px solid var(--m-line);border-radius:var(--m-radius-l);box-shadow:0 12px 48px rgba(0,0,0,.45);outline:none}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:rgba(0,0,0,.55)}
.head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 16px 16px 24px;border-bottom:1px solid var(--m-line)}
.head h2{font-size:18px;line-height:24px;font-weight:700;color:var(--m-strong)}
.body{flex:0 1 auto;min-height:0;overflow-y:auto;padding:4px 24px 20px;overflow-wrap:break-word}
.body:focus-visible{outline:2px solid var(--m-brand);outline-offset:-2px}
.body h3{margin:20px 0 0;font-size:16px;font-weight:700;color:var(--m-strong)}
.body h5{margin:16px 0 6px;font-size:14px;font-weight:700;color:var(--m-good)}
.body p{margin:12px 0 0}
.body .date{margin-top:2px;font-size:12px;color:var(--m-quiet)}
.body ul{margin:0;padding-left:20px}
.body li{margin:6px 0}
.body strong{font-weight:600;color:var(--m-strong)}
.body code{padding:1px 5px;border-radius:5px;background:var(--m-control);font-family:var(--mono-font,ui-monospace,Consolas,monospace);font-size:.92em}
.body a{color:var(--m-good);text-decoration:underline;text-underline-offset:2px}
.foot{flex:none;display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 16px 14px 24px;border-top:1px solid var(--m-line)}
.foot p{flex:1;min-width:0}
.foot .btn{flex:none;padding:8px 14px}
.btn:disabled{opacity:.5;cursor:default;filter:none}
.run{flex:none;height:3px;overflow:hidden;background:var(--m-control)}
.run i{display:block;width:35%;height:100%;border-radius:2px;background:var(--m-brand);animation:run 1.1s ease-in-out infinite}
@keyframes run{from{transform:translateX(-100%)}to{transform:translateX(290%)}}
@media (prefers-reduced-motion:reduce){.run i{width:100%;animation:none;opacity:.6}}
`

export interface UpdateUi {
  refresh(): void
  open(kind: 'next' | 'own'): void
}

interface Behavior {
  onShow?(): void
  onHide?(): void
}

export function updateTitle(state: UpdateState, own: string): string {
  switch (state.kind) {
    case 'looking': return strings.looking
    case 'newest': return strings.newest({ version: own })
    case 'found': return strings.here({ version: state.version })
    case 'loading': return strings.updatingTo({ version: state.version })
    case 'ready': return strings.ready({ version: state.version })
    case 'failed': return state.version === null ? strings.notFound : strings.notUpdated
    default: return strings.lookTitle
  }
}

export function updateText(state: UpdateState, own: string): string {
  switch (state.kind) {
    case 'newest': return strings.checkedAt({ time: new Intl.DateTimeFormat(forIntl(), { hour: '2-digit', minute: '2-digit' }).format(state.at) })
    case 'found': return strings.youHave({ version: own })
    case 'loading': return strings.loading({ megabytes: state.megabytes })
    case 'ready': return state.waits ? strings[waiting[state.waits]] : state.restarting ? strings.restarting : state.seconds !== null ? strings.restartsIn({ seconds: state.seconds }) : strings.nextStart
    case 'failed': return state.isAdministrator ? strings.administrator : state.about
    default: return strings.lookText
  }
}

const isCounting = (state: UpdateState) => state.kind === 'ready' && state.seconds !== null

function tell(node: HTMLElement, state: UpdateState, text: string): void {
  node.setAttribute('aria-live', state.kind === 'loading' || isCounting(state) ? 'off' : 'polite')
  setText(node, text)
}

export function updateNotice(doc: Document, updater: Updater, ui: UpdateUi): Trouble | null {
  const state = updater.state()
  if (state.kind !== 'found' && state.kind !== 'ready') return null
  return {
    key: `${state.kind} ${state.version} ${isCounting(state)}`,
    isTicking: isCounting(state),
    title: updateTitle(state, updater.own),
    text: updateText(state, updater.own),
    controls: () => [
      button(doc, strings.seeNews, () => ui.open('next'), state.kind === 'found' ? 'btn primary' : 'btn'),
      ...(state.kind === 'ready' ? [button(doc, strings.restartNow, () => void updater.restart(), 'btn primary')] : []),
      ...(isCounting(state) ? [button(doc, strings.later, () => updater.later())] : []),
    ],
  }
}

export function updateLine(doc: Document, updater: Updater, ui: UpdateUi): { title: HTMLElement; text: HTMLElement; control: HTMLButtonElement; update(): void } {
  const title = el(doc, 'b')
  const text = el(doc, 'p', { attrs: { role: 'status' } })
  const control = button(doc, '', () => {
    const { kind } = updater.state()
    if (kind === 'found') ui.open('next')
    else if (kind === 'ready') void updater.restart()
    else void updater.look()
  })
  return {
    title,
    text,
    control,
    update() {
      const state = updater.state()
      setText(title, updateTitle(state, updater.own))
      tell(text, state, updateText(state, updater.own))
      setText(control, state.kind === 'found' ? strings.seeNews : state.kind === 'ready' ? strings.restartNow : strings.look)
      control.disabled = state.kind === 'looking' || state.kind === 'loading' || (state.kind === 'ready' && state.restarting)
    },
  }
}

export function createUpdateUi(win: Window, updater: Updater, openLink: OpenLink, behavior: () => Behavior | undefined): UpdateUi {
  const doc = win.document
  let card: Card | null = null
  let cardKey = ''
  let redrawWindow: (() => void) | null = null

  const line = el(doc, 'p', { attrs: { 'aria-live': 'off' } })
  const left = el(doc, 'i')
  const time = el(doc, 'div', { class: 'time', attrs: { 'aria-hidden': 'true' } }, [left])

  const drawCard = () => {
    const asks = updater.asks()
    const state = updater.state()
    const isNext = asks === 'next' && (state.kind === 'found' || state.kind === 'ready')
    const key = redrawWindow || asks === null || (asks === 'next' && !isNext) ? '' : asks === 'own' ? 'own' : state.kind
    if (isNext) {
      setText(line, updateText(state, updater.own))
      const seconds = state.kind === 'ready' ? state.seconds : null
      time.hidden = seconds === null
      if (seconds !== null) left.style.width = `${((seconds - 1) / (WHOLE_TIME_S - 1)) * 100}%`
    }
    if (key === cardKey) return
    cardKey = key
    card?.close()
    card = null
    if (key === '') return
    const seeNews = (style: 'primary' | 'normal') => ({ label: strings.seeNews, style, run: () => open(key === 'own' ? 'own' : 'next') })
    const later = { label: strings.later, style: 'quiet' as const, run: () => updater.later() }
    card = showCard(win, 'update', () => ({
      title: key === 'own' ? strings.updated({ version: updater.own }) : updateTitle(updater.state(), updater.own),
      lines: [],
      ...(key === 'own' ? {} : { body: [line, time] }),
      actions: key === 'own' ? [seeNews('normal')] : key === 'found' ? [seeNews('primary'), later] : [{ label: strings.restartNow, style: 'primary', run: () => void updater.restart() }, later],
      ...(key === 'ready' ? { link: { label: strings.seeNews, run: () => open('next') } } : {}),
      onClose: () => (key === 'own' ? updater.answered() : updater.later()),
    }))
  }

  const open = (kind: 'next' | 'own') => {
    if (redrawWindow) return
    const before = focused(doc)
    const host = createHost(doc, 'news', CSS)
    const first = updater.state()
    const version = kind === 'own' || !('version' in first) || first.version === null ? updater.own : first.version
    const title = el(doc, 'h2', { text: strings.news({ version }), attrs: { id: 'title' } })
    const close = (): void => box.close()
    const cross = el(doc, 'button', { class: 'x', attrs: { type: 'button', 'aria-label': words.close }, onClick: close }, [icon(doc, 20, [['path', { d: 'M6 6l12 12M18 6L6 18' }]])])
    const news = updater.news(kind)
    const body = el(doc, 'div', { class: 'body', attrs: { tabindex: '0' } }, news.flatMap(({ version: of, text }) => {
      const [, date, rest = text] = /^Released: (\d{4}-\d{2}-\d{2})\s*([\s\S]*)$/.exec(text) ?? []
      const day = date ? new Intl.DateTimeFormat(forIntl(), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date)) : null
      return [
        ...(news.length > 1 ? [el(doc, 'h3', { text: of })] : []),
        ...(day ? [el(doc, 'p', { class: 'date', text: strings.released({ date: day }) })] : []),
        ...drawMarkdown({ openExternal: openLink }, rest),
      ]
    }))
    if (news.length === 0) body.append(el(doc, 'p', { text: strings.noNews }), el(doc, 'p', {}, [button(doc, strings.onGitHub, () => openLink(RELEASES))]))
    const run = el(doc, 'div', { class: 'run' }, [el(doc, 'i')])
    const text = el(doc, 'p', { attrs: { role: 'status' } })
    const away = button(doc, '', () => {
      if (kind === 'next' && updater.state().kind !== 'loading') updater.later()
      close()
    }, 'btn quiet')
    const go = button(doc, '', () => {
      const { kind: now } = updater.state()
      if (now === 'ready') return void updater.restart()
      void updater.install().then(() => redrawWindow && updater.restart())
    }, 'btn primary')
    const box: HTMLDialogElement = el(doc, 'dialog', { attrs: { 'aria-labelledby': 'title' } }, [el(doc, 'div', { class: 'head' }, [title, cross]), body, run, el(doc, 'div', { class: 'foot' }, [text, away, go])])
    redrawWindow = () => {
      const state = updater.state()
      const isNext = kind === 'next'
      const isBusy = isNext && (state.kind === 'loading' || (state.kind === 'ready' && state.restarting))
      run.hidden = !isBusy
      tell(text, state, isNext ? updateText(state, updater.own) : '')
      setText(away, isNext && !isBusy ? strings.later : words.close)
      go.hidden = !isNext
      go.disabled = isBusy
      setText(go, state.kind === 'ready' ? strings.restartNow : state.kind === 'failed' ? strings.tryAgain : strings.update)
    }
    box.addEventListener('click', (event) => {
      if (event.target === box) close()
    })
    box.addEventListener('keydown', (event) => event.stopPropagation())
    const showAds = () => behavior()?.onHide?.()
    win.addEventListener('beforeunload', showAds)
    box.addEventListener('close', () => {
      redrawWindow = null
      host.element.remove()
      win.removeEventListener('beforeunload', showAds)
      showAds()
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
      drawCard()
    })
    host.root.append(box)
    doc.body.append(host.element)
    behavior()?.onShow?.()
    updater.answered()
    redrawWindow()
    drawCard()
    box.showModal()
    ;(kind === 'next' ? go : body).focus({ preventScroll: true })
  }

  return {
    refresh() {
      drawCard()
      redrawWindow?.()
    },
    open,
  }
}
