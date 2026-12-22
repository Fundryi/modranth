import type { ModuleOption, OptionsView } from '../api.ts'
import { optionText, type OptionValue } from '../settings.ts'
import { idleText, type RunState, type StatusLine } from '../status.ts'
import { closeIcon, createHost, el, leave, titleBarBottom, type Host } from './dom.ts'

const CSS = `
.shade{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.6)}
.dialog{display:flex;flex-direction:column;width:560px;max-width:calc(100vw - 48px);max-height:min(640px,calc(100vh - 96px));
background:var(--m-raised);border:1px solid var(--m-line);border-radius:var(--m-radius-l);box-shadow:var(--m-shadow);outline:none;overflow:hidden}
header{display:flex;align-items:center;gap:10px;padding:16px 16px 0 20px}
header h2{font-size:16px;font-weight:600;color:var(--m-strong)}
header .versions{flex:1;color:var(--m-quiet);font-size:12px;padding-top:2px}
.status{padding:4px 20px 14px;color:var(--m-quiet);border-bottom:1px solid var(--m-line)}
.warn{color:var(--m-warn)!important}
.body{flex:1;min-height:0;overflow-y:auto;padding:16px 20px 20px;scrollbar-width:thin;scrollbar-color:var(--m-line) transparent}
.scroll{position:relative;display:flex;flex-direction:column;flex:1;min-height:0}
.edge{position:absolute;left:0;right:0;height:32px;z-index:1;pointer-events:none;opacity:0;background:linear-gradient(to bottom,transparent,var(--m-raised) 80%);transition:opacity 200ms}
.edge.top{top:0;transform:rotate(180deg)}
.edge.bottom{bottom:0}
.edge.more{opacity:1}
h3{font-size:16px;font-weight:600;color:var(--m-strong)}
h3:not(:first-child){margin-top:20px}
.module{padding:12px 0}
.module+.module{border-top:1px solid var(--m-line)}
.row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.name{font-weight:600;color:var(--m-strong)}
.quiet{color:var(--m-quiet)}
.meta{margin-top:4px;font-size:12px;color:var(--m-quiet)}
.switch{position:relative;flex:none;width:40px;height:20px;margin-top:1px;border-radius:10px;background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);transition:background-color 120ms}
.switch::after{content:"";position:absolute;top:4px;left:4px;width:12px;height:12px;border-radius:50%;background:var(--m-quiet);transition:transform 120ms}
.switch[aria-checked="true"]{background:var(--m-brand);box-shadow:none}
.switch[aria-checked="true"]::after{transform:translateX(20px);background:var(--m-on-brand)}
.switch.idle[aria-checked="true"]{background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-warn)}
.switch.idle[aria-checked="true"]::after{background:var(--m-strong)}
.details{padding:0;font-size:12px;color:var(--m-strong);text-decoration:underline;text-underline-offset:2px}
pre{margin:6px 0 0;padding:8px 10px;border-radius:var(--m-radius-s);background:var(--m-page);color:var(--m-text);font:12px/1.5 var(--mono-font,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
.options{display:flex;flex-direction:column;gap:6px;margin-top:8px;padding-left:16px}
.option{display:flex;align-items:flex-start;gap:8px;width:fit-content;cursor:pointer}
input{appearance:none;position:relative;flex:none;width:16px;height:16px;margin:2px 0 0;border-radius:4px;background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-quiet);cursor:inherit}
.option select,.option input[type="color"]{height:28px;margin:0;border:0;border-radius:var(--m-radius-s);background:var(--m-control);box-shadow:inset 0 0 0 1px var(--m-line);color:var(--m-strong);font:inherit;cursor:inherit}
.option select{padding:0 8px}
.option input[type="color"]{width:40px;padding:4px}
.option.field{align-items:center}
.view{margin-top:12px}
input:checked{background:var(--m-brand);box-shadow:none}
input:checked::after{content:"";position:absolute;left:5px;top:2px;width:4px;height:8px;border:solid var(--m-on-brand);border-width:0 2px 2px 0;transform:rotate(45deg)}
.segments{display:inline-flex;gap:2px;margin:10px 0 8px;padding:3px;border-radius:var(--m-radius-m);background:var(--m-page)}
.segments button{padding:5px 12px;border-radius:calc(var(--m-radius-m) - 3px);color:var(--m-quiet);font-weight:500}
.segments button:hover{color:var(--m-strong)}
.segments button[aria-checked="true"]{background:var(--m-control);color:var(--m-strong);font-weight:600}
.reset{display:flex;align-items:center;gap:8px;min-height:32px;margin-top:16px}
.reset>.btn.quiet:first-child{margin-left:-12px}
footer{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:57px;padding:12px 20px 12px 8px;border-top:1px solid var(--m-line)}
footer .primary{margin-left:auto}
@media (prefers-reduced-motion:reduce){.switch,.switch::after,.edge{transition:none}}
`

export type Mode = 'auto' | 'ask'

const MODE_LABEL: Record<Mode, string> = { auto: 'Re-apply automatically', ask: 'Ask first' }
const MODE_TEXT: Record<Mode, string> = {
  auto: 'After an app update, modules check the new version and start again by themselves.',
  ask: 'After an app update, the app stays as Modrinth ships it until you agree.',
}

export interface PanelModule {
  id: string
  title: string
  description: string
  on: boolean
  run: RunState
  options: PanelOption[]
  extra: boolean
  view: OptionsView | null
  clientCalls: string[]
}

interface PanelOption {
  spec: ModuleOption
  value: OptionValue
}

export interface PanelModel {
  versions: string
  status: StatusLine
  checked: string | null
  readable: boolean
  modules: PanelModule[]
  mode: Mode
  primary: string | null
  canRunStock: boolean
}

export interface PanelActions {
  model(): PanelModel
  setModule(id: string, on: boolean): void
  setOption(module: string, option: string, value: OptionValue): void
  setMode(mode: Mode): void
  runStockOnce(): void
  reset(): void
  primary(): void
  opened(): void
  closed(): void
}

export interface Panel {
  open(): void
  close(): void
  refresh(): void
  isOpen(): boolean
}

const EDGE_TOLERANCE = 1

export function createPanel(win: Window, actions: PanelActions): Panel {
  const doc = win.document
  let current: { host: Host; shade: HTMLElement; resize: ResizeObserver; refresh(): void } | null = null

  const close = () => {
    if (!current) return
    const { host, shade, resize } = current
    current = null
    resize.disconnect()
    leave(win, host, shade)
    actions.closed()
  }

  const optionRow = (spec: ModuleOption, set: (value: OptionValue) => void) => {
    const title = el(doc, 'span', { text: spec.title })
    if (spec.kind === 'choice') {
      const select = el(doc, 'select', {}, spec.choices.map((c) => el(doc, 'option', { text: c.label, attrs: { value: c.value } })))
      select.addEventListener('change', () => set(select.value))
      const update = (value: OptionValue, on: boolean) => {
        select.value = String(value)
        select.disabled = !on
      }
      return { id: spec.id, update, row: el(doc, 'label', { class: 'option field' }, [title, select]) }
    }
    if (spec.kind === 'colour') {
      const picker = el(doc, 'input', { attrs: { type: 'color', 'aria-label': spec.title } })
      const clear = el(doc, 'button', { class: 'details', text: 'Clear', attrs: { type: 'button', 'aria-label': `Clear ${spec.title}` }, onClick: () => set('') })
      picker.addEventListener('input', () => set(picker.value))
      const update = (value: OptionValue, on: boolean) => {
        picker.value = String(value) || '#000000'
        picker.disabled = !on
        clear.disabled = !on
        clear.hidden = value === ''
      }
      return { id: spec.id, update, row: el(doc, 'div', { class: 'option field' }, [title, picker, clear]) }
    }
    const box = el(doc, 'input', { attrs: { type: 'checkbox' } })
    box.addEventListener('change', () => set(box.checked))
    const update = (value: OptionValue, on: boolean) => {
      box.checked = value === true
      box.disabled = !on
    }
    return { id: spec.id, update, row: el(doc, 'label', { class: 'option' }, [box, title]) }
  }

  const moduleRow = (module: PanelModule) => {
    const nameId = `name-${module.id}`
    const aboutId = `about-${module.id}`
    const idleId = `idle-${module.id}`
    const idleNote = el(doc, 'span', { attrs: { id: idleId } })
    idleNote.hidden = true
    const toggle = el(doc, 'button', { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-labelledby': nameId, 'aria-describedby': `${idleId} ${aboutId}` } })
    const metaText = el(doc, 'span')
    const details = el(doc, 'button', { class: 'details', text: 'Details', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': `details-${module.id}` } })
    const raw = el(doc, 'pre', { attrs: { id: `details-${module.id}` } })
    raw.hidden = true
    details.addEventListener('click', () => {
      raw.hidden = !raw.hidden
      details.setAttribute('aria-expanded', String(!raw.hidden))
    })
    const meta = el(doc, 'p', { class: 'meta' }, [metaText, ' ', details])
    const set = (option: string, value: OptionValue) => {
      actions.setOption(module.id, option, value)
      refresh()
    }
    const options = module.view ? [] : module.options.map(({ spec }) => optionRow(spec, (value) => set(spec.id, value)))
    const optionBox = el(doc, 'div', { class: 'options' }, options.map((o) => o.row))
    const texts = (list: PanelOption[]) => Object.fromEntries(list.map((o) => [o.spec.id, optionText(o.value)]))
    const view = module.view?.render(doc, texts(module.options), set)
    view?.element.classList.add('view')
    let on = module.on
    toggle.addEventListener('click', () => {
      actions.setModule(module.id, !on)
      refresh()
    })
    const update = (next: PanelModule) => {
      on = next.on
      toggle.setAttribute('aria-checked', String(on))
      const run = next.run
      const idle = on ? idleText(run) : null
      toggle.classList.toggle('idle', idle !== null)
      idleNote.textContent = idle ?? ''
      const problem = run.kind === 'active' && run.details.length > 0
      const text = problem ? 'Active, reported a problem' : run.kind === 'active' ? (run.fallback ? 'Active (fallback)' : 'Active') : run.kind === 'skipped' ? run.text : run.kind === 'unavailable' ? `Not available here: ${run.reason}` : run.kind === 'checking' ? 'Checking' : run.kind === 'stopped' ? 'Not running' : 'Off'
      metaText.textContent = text
      metaText.className = run.kind === 'skipped' || problem ? 'warn' : ''
      const lines = [
        ...(run.kind === 'skipped' || run.kind === 'active' ? run.details : []),
        ...(next.clientCalls.length > 0 ? [`Requests with your Modrinth login: ${next.clientCalls.join(', ')}`] : []),
      ]
      details.hidden = lines.length === 0
      if (lines.length === 0) raw.hidden = true
      raw.textContent = lines.join('\n')
      for (const option of options) {
        const value = next.options.find((o) => o.spec.id === option.id)?.value
        if (value !== undefined) option.update(value, on)
      }
      optionBox.hidden = !on
      if (view) {
        view.element.hidden = !on
        view.update(texts(next.options))
      }
    }
    const row = el(doc, 'div', { class: 'module' }, [
      el(doc, 'div', { class: 'row' }, [
        el(doc, 'div', {}, [
          el(doc, 'p', { class: 'name', text: module.title, attrs: { id: nameId } }),
          el(doc, 'p', { class: 'quiet', text: module.description, attrs: { id: aboutId } }),
        ]),
        toggle,
        idleNote,
      ]),
      meta,
      raw,
      ...(options.length > 0 ? [optionBox] : []),
      ...(view ? [view.element] : []),
    ])
    return { id: module.id, extra: module.extra, row, update }
  }

  const refresh = () => {
    if (current) current.refresh()
  }

  const open = () => {
    if (current || !doc.body) return
    const first = actions.model()
    const host = createHost(doc, 'panel', [CSS, ...first.modules.flatMap((m) => m.view?.css ?? [])].join('\n'))
    const status = el(doc, 'p', { class: 'status', attrs: { role: 'status' } })
    const checked = el(doc, 'p', { class: 'quiet checked' })
    const rows = first.modules.map(moduleRow)
    const group = (title: string, extra: boolean) => {
      const own = rows.filter((r) => r.extra === extra).map((r) => r.row)
      return own.length > 0 ? [el(doc, 'h3', { text: title }), ...own] : []
    }
    const modeText = el(doc, 'p', { class: 'quiet' })
    const modes = (['auto', 'ask'] as const).map((mode) => ({
      mode,
      button: el(doc, 'button', {
        text: MODE_LABEL[mode],
        attrs: { type: 'button', role: 'radio' },
        onClick() {
          actions.setMode(mode)
          refresh()
        },
      }),
    }))
    const segments = el(doc, 'div', { class: 'segments', attrs: { role: 'radiogroup', 'aria-labelledby': 'after-update' } }, modes.map((m) => m.button))
    segments.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const other = modes.find((m) => m.button.getAttribute('aria-checked') !== 'true')
      other?.button.click()
      other?.button.focus()
    })
    const askReset = el(doc, 'button', { class: 'btn quiet', text: 'Reset all settings', attrs: { type: 'button' }, onClick: () => showReset(true) })
    const keepSettings = el(doc, 'button', { class: 'btn quiet', text: 'Cancel', attrs: { type: 'button' }, onClick: () => showReset(false) })
    const resetQuestion = [
      el(doc, 'span', { class: 'name', text: 'Reset everything?', attrs: { id: 'reset-question' } }),
      el(doc, 'button', { class: 'btn', text: 'Reset', attrs: { type: 'button', 'aria-describedby': 'reset-question' }, onClick: () => actions.reset() }),
      keepSettings,
    ]
    const resetRow = el(doc, 'div', { class: 'reset' }, [askReset])
    const showReset = (asking: boolean) => {
      resetRow.replaceChildren(...(asking ? resetQuestion : [askReset]))
      const next = asking ? keepSettings : askReset
      next.focus()
    }
    const primary = el(doc, 'button', { class: 'btn primary', attrs: { type: 'button' }, onClick: () => actions.primary() })
    const body = el(doc, 'div', { class: 'body' }, [
      ...(first.readable ? [] : [el(doc, 'p', { class: 'warn', text: 'Settings cannot be read or saved right now. These are the defaults.' })]),
      ...(first.checked === null ? [] : [checked]),
      ...group('Hide from the app', false),
      ...group('Add to the app', true),
      el(doc, 'h3', { text: 'After the app updates', attrs: { id: 'after-update' } }),
      segments,
      modeText,
      ...(first.readable ? [resetRow] : []),
    ])
    const topEdge = el(doc, 'div', { class: 'edge top', attrs: { 'aria-hidden': 'true' } })
    const bottomEdge = el(doc, 'div', { class: 'edge bottom', attrs: { 'aria-hidden': 'true' } })
    const showEdges = () => {
      topEdge.classList.toggle('more', body.scrollTop > EDGE_TOLERANCE)
      bottomEdge.classList.toggle('more', body.scrollTop < body.scrollHeight - body.clientHeight - EDGE_TOLERANCE)
    }
    body.addEventListener('scroll', showEdges, { passive: true })
    const resize = new ResizeObserver(showEdges)
    for (const part of [body, ...body.children]) resize.observe(part)
    const dialog = el(doc, 'div', { class: 'dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'title', tabindex: '-1' } }, [
      el(doc, 'header', {}, [
        el(doc, 'h2', { text: 'modranth', attrs: { id: 'title' } }),
        el(doc, 'span', { class: 'versions', text: first.versions }),
        el(doc, 'button', { class: 'x', attrs: { type: 'button', 'aria-label': 'Close' }, onClick: close }, [closeIcon(doc)]),
      ]),
      status,
      el(doc, 'div', { class: 'scroll' }, [body, topEdge, bottomEdge]),
      el(doc, 'footer', {}, [
        ...(first.canRunStock ? [el(doc, 'button', { class: 'btn quiet', text: 'Run without modranth once', attrs: { type: 'button' }, onClick: () => actions.runStockOnce() })] : []),
        primary,
      ]),
    ])
    const shade = el(doc, 'div', { class: 'shade fade' }, [dialog])
    shade.style.top = `${titleBarBottom(doc) ?? 0}px`
    shade.addEventListener('mousedown', (event) => {
      if (event.target !== shade) return
      event.preventDefault()
      close()
    })

    const update = () => {
      const model = actions.model()
      status.textContent = model.status.text
      status.classList.toggle('warn', model.status.warn)
      checked.textContent = model.checked
      for (const row of rows) {
        const next = model.modules.find((m) => m.id === row.id)
        if (next) row.update(next)
      }
      for (const { mode, button } of modes) {
        button.setAttribute('aria-checked', String(mode === model.mode))
        button.tabIndex = mode === model.mode ? 0 : -1
      }
      modeText.textContent = MODE_TEXT[model.mode]
      primary.hidden = model.primary === null
      primary.textContent = model.primary ?? ''
    }

    host.element.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
      if (event.key !== 'Tab') return
      const stops = Array.from(dialog.querySelectorAll<HTMLElement>('button,input,select')).filter((e) => e.tabIndex >= 0 && !e.matches(':disabled') && e.getClientRects().length > 0)
      const at = stops.indexOf(host.root.activeElement as HTMLElement)
      const next = event.shiftKey ? (at <= 0 ? stops.length - 1 : null) : at === stops.length - 1 ? 0 : null
      if (next === null) return
      event.preventDefault()
      stops[next]?.focus()
    })

    host.root.append(shade)
    doc.body.append(host.element)
    current = { host, shade, resize, refresh: update }
    update()
    actions.opened()
    dialog.focus()
  }

  return { open, close, refresh, isOpen: () => current !== null }
}
