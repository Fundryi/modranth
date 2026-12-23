import type { AutoUpdate } from '../auto-update.ts'
import { applyImport, copyText, exportMessage, exportSettings, importMessage, readImport } from '../backup.ts'
import { el } from './dom.ts'
import { setText } from './feature.ts'
import type { Mode, PanelActions, PanelModel } from './panel.ts'

const PROJECT = 'https://github.com/Fundryi/modranth'
export const NEWEST_VERSION = `${PROJECT}/releases/latest`

const MODES: Array<{ mode: Mode; title: string; text: string }> = [
  { mode: 'auto', title: 'Carry on by itself', text: 'Every feature checks the new app version and starts if it fits.' },
  { mode: 'ask', title: 'Ask me first', text: 'The app stays as Modrinth ships it until you agree.' },
]

export type OpenLink = (url: string) => boolean

export interface Setting {
  element: HTMLElement
  words: string
  update(model: PanelModel): void
}

export function linkButton(doc: Document, text: string, url: string, open: OpenLink): HTMLElement {
  const button = el(doc, 'button', {
    class: 'link small',
    text,
    attrs: { type: 'button', role: 'link' },
    onClick() {
      if (!open(url)) setText(button, `${text}: ${url}`)
    },
  })
  return button
}

export function createGeneral(win: Window, actions: PanelActions, autoUpdate: AutoUpdate | null, open: OpenLink, refresh: () => void): Setting[] {
  const doc = win.document
  const first = actions.model()

  const setting = (title: string, text: string, control: HTMLElement[], below: HTMLElement[] = [], update: Setting['update'] = () => {}, rowClass = 'row'): Setting => ({
    element: el(doc, 'section', { class: 'setting card' }, [
      el(doc, 'div', { class: rowClass }, [el(doc, 'div', {}, [el(doc, 'h3', { text: title }), el(doc, 'p', { text })]), ...control]),
      ...below,
    ]),
    words: `${title} ${text}`.toLowerCase(),
    update,
  })
  const button = (text: string, onClick: () => void) => el(doc, 'button', { class: 'btn', text, attrs: { type: 'button' }, onClick })
  const note = () => {
    const line = el(doc, 'p', { class: 'small', attrs: { role: 'status' } })
    line.hidden = true
    return {
      line,
      say(text: string) {
        line.hidden = text === ''
        line.textContent = text
      },
    }
  }

  const updates = (source: AutoUpdate): Setting => {
    let on = source.on
    const failed = note()
    const toggle = el(doc, 'button', { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-label': 'Update modranth automatically', 'aria-checked': String(on) } })
    toggle.addEventListener('click', async () => {
      const wanted = !on
      toggle.disabled = true
      try {
        on = await source.set(wanted)
      } catch {
        on = source.on
      }
      toggle.disabled = false
      toggle.setAttribute('aria-checked', String(on))
      toggle.focus()
      failed.say(on === wanted ? '' : 'This could not be changed.')
    })
    return setting('Update modranth automatically', 'Looks for a new modranth version once a day and uses it from the next start of the app.', [toggle], [failed.line], () => {}, 'row keep')
  }

  const afterAppUpdate = (): Setting => {
    const radios = MODES.map(({ mode, title, text }) => {
      const radio = el(doc, 'input', { attrs: { type: 'radio', name: 'mode', value: mode } })
      radio.addEventListener('change', () => {
        actions.setMode(mode)
        refresh()
      })
      return { mode, radio, row: el(doc, 'label', { class: 'option' }, [radio, el(doc, 'span', {}, [el(doc, 'b', { text: title }), text])]) }
    })
    const title = 'When the Modrinth App updates'
    return setting(title, 'An app update can change what a feature relies on.', [], [
      el(doc, 'div', { class: 'actions', attrs: { role: 'radiogroup', 'aria-label': title } }, radios.map((r) => r.row)),
    ], (model) => {
      for (const { mode, radio } of radios) radio.checked = mode === model.mode
    })
  }

  const startOnce = (): Setting => {
    const start = button('Start without modranth', () => actions.runStockOnce())
    return setting('See the app without modranth', 'Reloads the app once without any feature. Useful to find out where a problem comes from. The next start has everything back.', [start], [], (model) => {
      start.disabled = !model.canRunStock
    })
  }

  const backup = (): Setting => {
    const result = note()
    const copy = el(doc, 'textarea', { attrs: { readonly: '', 'aria-label': 'Your settings as text', spellcheck: 'false' } })
    copy.hidden = true
    const paste = el(doc, 'textarea', { attrs: { 'aria-label': 'Exported settings', placeholder: 'Paste your exported settings here', spellcheck: 'false' } })
    const apply = button('Import these settings', () => {
      const read = readImport(paste.value, actions.model())
      if ('changes' in read) {
        applyImport(read.changes, actions)
        paste.value = ''
        refresh()
      }
      result.say(importMessage(read))
    })
    const pasteBox = el(doc, 'div', { class: 'actions' }, [paste, apply])
    pasteBox.hidden = true
    const show = (part: HTMLElement | null) => {
      copy.hidden = part !== copy
      pasteBox.hidden = part !== pasteBox
      importButton.setAttribute('aria-expanded', String(part === pasteBox))
      result.say('')
    }
    const exportButton = button('Export', () => {
      const text = exportSettings(actions.model())
      copyText(win, text).then((ok) => {
        show(ok ? null : copy)
        result.say(exportMessage(ok))
        if (ok) return
        copy.value = text
        copy.focus()
        copy.select()
      })
    })
    const importButton = button('Import', () => {
      const opening = pasteBox.hidden
      show(opening ? pasteBox : null)
      if (opening) paste.focus()
    })
    importButton.setAttribute('aria-expanded', 'false')
    return setting('Export and import settings', 'Export copies your switches and options as text, to keep them or to use them on another computer.', [el(doc, 'div', { class: 'actions' }, [exportButton, importButton])], [result.line, copy, pasteBox])
  }

  const reset = (): Setting => {
    const ask = button('Reset', () => show(true))
    const confirm = button('Reset everything', () => actions.reset())
    const cancel = button('Cancel', () => show(false))
    const box = el(doc, 'div', { class: 'actions' }, [ask])
    const show = (asking: boolean) => {
      box.replaceChildren(...(asking ? [confirm, cancel] : [ask]))
      ;(asking ? cancel : ask).focus()
    }
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || ask.isConnected) return
      event.preventDefault()
      event.stopPropagation()
      show(false)
    })
    return setting('Reset all settings', 'Sets every switch and option of modranth back to how it came. Your instances, accounts and app settings are not touched.', [box])
  }

  const project = (): Setting => setting('About modranth', 'Free and open source. It is not made by Modrinth.', [], [
    el(doc, 'div', { class: 'actions links' }, [
      linkButton(doc, 'Project page', PROJECT, open),
      linkButton(doc, 'Newest version', NEWEST_VERSION, open),
      linkButton(doc, 'Report a problem', `${PROJECT}/issues/new/choose`, open),
    ]),
  ])

  return [...(autoUpdate ? [updates(autoUpdate)] : []), afterAppUpdate(), startOnce(), ...(first.readable ? [backup(), reset()] : []), project()]
}
