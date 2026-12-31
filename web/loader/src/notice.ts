import { KEY, type Store } from './settings.ts'
import { defineTexts, inEnglish } from './texts.ts'
import { showCard, type Card } from './ui/card.ts'

const strings = defineTexts('notice', {
  open: 'Open settings',
  moreAndOpen: 'And {count} more. {open}',
})

const MAX_LINES = 3

export interface NoticeContent {
  lines: string[]
  hint?: string
  actions?: Array<{ label: string; style: 'normal' | 'quiet'; run(): void }>
  alwaysShow?: boolean
  closed?(): void
}

interface Notice {
  show(make: () => NoticeContent): void
  shown(): string[]
  dismissed(): boolean
}

interface Dismissed {
  appVersion: string
  bundleVersion: string
  notices: string[]
}

function readDismissed(raw: string | null, appVersion: string, bundleVersion: string): Dismissed {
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

function visibleLines(lines: string[]): { lines: string[]; more: number } {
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
    show(make) {
      const content = inEnglish(make)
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
      lines = all
      card = showCard(win, 'notice', () => {
        const shown = make()
        const visible = visibleLines(shown.lines)
        return {
          lines: visible.lines,
          ...(shown.hint ? { meta: shown.hint } : {}),
          link: { label: strings.open, run: openPanel, ...(visible.more > 0 ? { sentence: (open: HTMLElement) => strings.moreAndOpen.parts({ count: visible.more, open }) } : {}) },
          actions: shown.actions ?? [],
          onClose() {
            card = null
            lines = []
            content.closed?.()
            if (content.alwaysShow) return
            dismissed.notices = [...new Set([...dismissed.notices, ...content.lines])]
            store.set(KEY.noticeDismissed, JSON.stringify(dismissed))
          },
        }
      })
    },
    shown: () => lines,
    dismissed: () => suppressed,
  }
}
