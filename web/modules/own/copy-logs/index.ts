import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { copyText } from '../../../loader/src/backup.ts'
import { message } from '../../../loader/src/message.ts'
import { forIntl } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, type Item } from '../../shared/content.ts'
import { CHECK, CROSS } from '../../shared/icons.ts'
import { allItems } from '../../shared/needs.ts'
import { tool } from '../../shared/places.ts'
import { redact } from '../../shared/redact.ts'
import { createMark, findLogView, plain, shownBy, type Line } from '../../shared/terminal.ts'
import { unfolds } from '../../shared/unfold.ts'
import { useStyles } from '../../shared/window.ts'
import { newScan, scanOn } from './errors.ts'
import { listText, type Format, type Listed } from './list.ts'
import { shownOfBuffer } from './live.ts'
import { openMenu } from './menu.ts'
import { strings } from './strings.ts'

interface LogManager {
  logLines: { value: Line[] }
  logSources?: { value?: Array<{ live?: boolean }> }
  activeLogSourceIndex?: { value?: number }
}

interface Instance {
  id: string
  name: string
  loader_version?: string | null
  link?: unknown
}

const COPY: Shape[] = [['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2' }], ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }]]
const LIST: Shape[] = [['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2' }], ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2M12 13h6M12 17h6' }]]
const UP: Shape[] = [['path', { d: 'M12 19V5M5 12l7-7 7 7' }]]
const DOWN: Shape[] = [['path', { d: 'M12 5v14M5 12l7 7 7-7' }]]
const COPIED_MS = 2000
const FAILED_MS = 6000
const LIVE_LOG = 'plugin:logs|logs_get_live_log_buffer'

const report = { errors: 0, copied: 0, lastError: null as string | null }

async function copyList(api: ReadyApi, make: () => string): Promise<boolean> {
  try {
    const copied = await copyText(window, make())
    if (copied) report.copied++
    return copied
  } catch (e) {
    api.report(`list not copied (${message(e)})`)
    return false
  }
}

async function copyWhenRead(reading: Promise<string>): Promise<boolean> {
  try {
    const item = new ClipboardItem({ 'text/plain': reading.then((text) => new Blob([text], { type: 'text/plain' })) })
    await navigator.clipboard.write([item])
    return true
  } catch {
    return copyText(window, await reading)
  }
}

function openLog(api: ReadyApi, screen: Element, changed: () => void) {
  const manager = api.componentProvide<LogManager>('modrinth:consoleManagerContext')
  const view = Array.isArray(manager?.logLines?.value) ? findLogView() : null
  if (!manager || !view) return null
  const { terminal } = view
  const mark = createMark(terminal)
  let scan = newScan()
  let known: { lines: Line[]; first: Line | undefined; levels: ReadonlySet<string>; search: string } | null = null
  let at: number | null = null

  const errors = () => {
    const lines = manager.logLines.value
    const levels = view.levels()
    const search = view.search()
    if (!known || lines !== known.lines || lines[0] !== known.first || lines.length < scan.upto || levels !== known.levels || search !== known.search) {
      scan = newScan()
      known = { lines, first: lines[0], levels, search }
      at = null
      mark.clear()
    }
    scanOn(scan, lines, shownBy(levels, search))
    return scan.starts
  }
  const written = terminal.onWriteParsed(changed)
  return {
    screen,
    errors,
    hasLines: () => manager.logLines.value.length > 0,
    jump(step: 1 | -1): number | null {
      const starts = errors()
      const next = at === null ? (step > 0 ? 0 : starts.length - 1) : (at + step + starts.length) % starts.length
      const start = starts[next]
      if (!start || !mark.show(start.row, start.line)) return null
      at = next
      screen.closest('.card-surface')?.scrollIntoView({ block: 'nearest' })
      return next
    },
    async text(): Promise<string> {
      const lines = manager.logLines.value
      const shown = shownBy(view.levels(), view.search())
      const live = manager.logSources?.value?.[manager.activeLogSourceIndex?.value ?? -1]?.live !== false
      const whole = live ? await api.appCommand<string>(LIVE_LOG, { instanceId: api.route().params.id }) : lines.map((line) => line.text).join('\n')
      const part = live ? shownOfBuffer(whole, lines, shown) : (shown ? lines.filter(shown) : lines).map((line) => line.text).join('\n')
      return redact(plain(part), plain(live ? [whole, ...lines.map((line) => line.text)].join('\n') : whole))
    },
    close() {
      written.dispose()
      mark.dispose()
    },
  }
}

function logTools(api: ReadyApi): void {
  useStyles(api)
  let log: ReturnType<typeof openLog> = null
  let draw = () => {}
  let look = ''

  const leave = () => {
    log?.close()
    log = null
  }
  const current = () => {
    const screen = /^\/instance\/[^/]+\/logs/.test(api.route().path) ? document.querySelector('.app-viewport .xterm') : null
    if (log && log.screen !== screen) leave()
    if (screen && !log) log = openLog(api, screen, () => draw())
    return log
  }
  api.onDispose(leave)
  api.island({
    id: 'copy-logs-log',
    place() {
      const row = current()?.screen.closest('.card-surface')?.previousElementSibling?.lastElementChild?.lastElementChild
      const expand = row?.lastElementChild
      if (!row || expand?.tagName !== 'BUTTON' || !log?.hasLines()) return null
      look = expand.className
      draw()
      return { parent: row, before: expand }
    },
    render(element, onUnmount) {
      element.className = 'modranth-log-tools'
      const count = el(document, 'span', { attrs: { role: 'img' } })
      const status = el(document, 'span', { class: 'sr-only', attrs: { role: 'status' } })
      const arrow = (label: string, shapes: Shape[], step: 1 | -1) => {
        const button = el(document, 'button', { class: 'modranth-cross', attrs: { type: 'button', 'aria-label': label }, onClick: () => {
          const number = log?.jump(step)
          if (typeof number === 'number') status.textContent = strings.position({ number: number + 1, count: log?.errors().length ?? 0 })
        } }, [icon(document, 16, shapes)])
        api.tooltip(button, label, onUnmount)
        return button
      }
      const errors = el(document, 'span', { class: 'modranth-log-errors' }, [count, arrow(strings.previous, UP, -1), arrow(strings.next, DOWN, 1)])

      const copy = el(document, 'button', { class: look, attrs: { type: 'button', 'aria-label': strings.copyLog }, onClick: () => void press() })
      const slot = el(document, 'span', { class: 'modranth-log-copy' }, [copy])
      const fit = unfolds(slot, copy, { edge: 16, label: () => copy.querySelector('span'), mates: () => [errors, slot] }, onUnmount)
      const say = (text: string, shapes: Shape[]) => {
        copy.replaceChildren(icon(document, 20, shapes), el(document, 'span', { text }))
        fit()
      }
      let stopTimer = () => {}
      const copyLog = async (reading: Promise<string>) => {
        try {
          return await copyWhenRead(reading.then((text) => text || Promise.reject(new Error('no text'))))
        } catch (e) {
          report.lastError = message(e)
          return false
        }
      }
      const press = async () => {
        if (!log) return
        const copied = await copyLog(log.text())
        if (copied) report.copied++
        say(copied ? strings.copied : strings.notCopied, copied ? CHECK : CROSS)
        status.textContent = copied ? strings.copied : strings.logNotCopied
        status.className = copied ? 'sr-only' : 'modranth-log-trouble'
        stopTimer()
        stopTimer = api.after(copied ? COPIED_MS : FAILED_MS, () => {
          say(strings.copy, COPY)
          status.className = 'sr-only'
        })
      }
      say(strings.copy, COPY)
      element.append(errors, slot, status)

      let drawn = -1
      draw = () => {
        const amount = log?.errors().length ?? 0
        if (amount === drawn) return
        drawn = report.errors = amount
        errors.hidden = amount === 0
        const words = strings.errors({ count: amount })
        count.replaceChildren(el(document, 'span', { class: 'wide', text: words }), el(document, 'span', { class: 'narrow', text: amount.toLocaleString(forIntl()) }))
        count.setAttribute('aria-label', words)
      }
      draw()
      onUnmount(() => {
        stopTimer()
        draw = () => {}
      })
    },
  })
}

function listTool(api: ReadyApi): void {
  const page = contentPage(api, { leave: () => close() })
  let close = () => {}

  const instance = () => {
    const id = page.manager()?.persistKey
    return api.contentQuery<Instance[]>(['instances', 'list'])?.find((entry) => entry.id === id)
  }
  const text = (format: Format): string => {
    const target = page.manager()?.target.value
    const own = instance()
    const items = allItems(api, page)
    if (!target || !own || !items) throw new Error('list not reachable')
    const missing = own.link && !Array.isArray(api.contentQuery<Item[]>(['linkedModpackContent', own.id]))
    const list = listText({ name: own.name, minecraft: target.gameVersion, loader: target.loader, loaderVersion: own.loader_version ?? null }, items.filter((item) => !item.installing) as Listed[], format)
    return missing ? `${list}\n\n${strings.withoutPack}` : list
  }
  tool(api, page, 'copy-logs', {
    label: () => strings.tool,
    tip: () => strings.toolTip,
    shapes: LIST,
    shown: () => page.manager()?.target.value.kind === 'instance' && page.items().length > 0 && !!instance() && allItems(api, page) !== null,
    onClick() {
      const button = document.querySelector<HTMLElement>('[data-modranth-island=copy-logs-tool]>button')
      if (!button) return
      if (button.getAttribute('aria-expanded') === 'true') return close()
      button.setAttribute('aria-haspopup', 'menu')
      const entry = (label: string, format: Format) => ({ label, copy: () => copyList(api, () => text(format)) })
      close = openMenu(api, button, strings.tool, [entry(strings.versions, 'versions'), entry(strings.links, 'links'), entry(strings.files, 'files')])
    },
  })
}

const content: StrategyHooks = {
  ready(api) {
    logTools(api)
    listTool(api)
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
