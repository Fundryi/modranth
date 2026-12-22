import { KEY, type Store } from './settings.ts'
import { showCard, type Card, type CardAction } from './ui/card.ts'

const MAX_LINES = 3

export interface NoticeContent {
  lines: string[]
  hint?: string
  action?: { label: string; run(): void }
  alwaysShow?: boolean
}

export interface Notice {
  show(content: NoticeContent): void
  hide(): void
  shown(): string[]
  dismissed(): boolean
}

interface Dismissed {
  appVersion: string
  bundleVersion: string
  notices: string[]
}

export function readDismissed(raw: string | null, appVersion: string, bundleVersion: string): Dismissed {
  const none: Dismissed = { appVersion, bundleVersion, notices: [] }
  if (!raw) return none
  try {
    const value = JSON.parse(raw) as Partial<Dismissed> | null
    if (!value || value.appVersion !== appVersion || value.bundleVersion !== bundleVersion || !Array.isArray(value.notices)) return none
    return { ...none, notices: value.notices.filter((n) => typeof n === 'string') }
  } catch {
    return none
  }
}

export function visibleLines(lines: string[]): { lines: string[]; more: number } {
  if (lines.length <= MAX_LINES) return { lines, more: 0 }
  return { lines: lines.slice(0, MAX_LINES - 1), more: lines.length - MAX_LINES + 1 }
}

export function createNotice(win: Window, store: Store, appVersion: string, bundleVersion: string, openPanel: () => void): Notice {
  let card: Card | null = null
  let lines: string[] = []
  let suppressed = false

  const hide = () => {
    if (card) card.close()
    card = null
    lines = []
  }

  return {
    show(content) {
      const all = [...content.lines, ...(content.hint ? [content.hint] : [])]
      if (card && all.join('\n') === lines.join('\n')) return
      hide()
      suppressed = false
      if (content.lines.length === 0) return
      const dismissed = readDismissed(store.get(KEY.noticeDismissed), appVersion, bundleVersion)
      if (!content.alwaysShow && content.lines.every((line) => dismissed.notices.includes(line))) {
        suppressed = true
        return
      }
      const visible = visibleLines(content.lines)
      const actions: CardAction[] = content.action ? [{ ...content.action, style: 'normal' }] : []
      lines = all
      card = showCard(win, {
        name: 'notice',
        lines: visible.lines,
        ...(content.hint ? { meta: content.hint } : {}),
        link: { before: visible.more > 0 ? `And ${visible.more} more. ` : '', label: 'Open settings', run: openPanel },
        actions,
        onClose() {
          card = null
          lines = []
          if (content.alwaysShow) return
          dismissed.notices = [...new Set([...dismissed.notices, ...content.lines])]
          store.set(KEY.noticeDismissed, JSON.stringify(dismissed))
        },
      })
    },
    hide,
    shown: () => lines,
    dismissed: () => suppressed,
  }
}
