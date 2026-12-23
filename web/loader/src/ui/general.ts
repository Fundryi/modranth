import type { Os } from '../api.ts'
import type { AutoUpdate } from '../auto-update.ts'
import { applyImport, exportMessage, exportSettings, importMessage, readImport } from '../backup.ts'
import { el } from './dom.ts'
import type { Mode, PanelActions } from './panel.ts'
import { button, chooseWithArrows, copier, linkButton, setChosen, setSwitch, setText, switchButton, type OpenLink, type View } from './parts.ts'
import { REPORT_COPIED } from './report.ts'

const PROJECT = 'https://github.com/Fundryi/modranth'
export const NEWEST_VERSION = `${PROJECT}/releases/latest`

const MODES: Array<{ mode: Mode; title: string; text: string }> = [
  { mode: 'auto', title: 'Carry on by itself', text: 'Every feature checks the new app version and starts if it fits.' },
  { mode: 'ask', title: 'Ask me first', text: 'The app stays as Modrinth ships it until you agree.' },
]

export interface GeneralSpec {
  actions: PanelActions
  autoUpdate: AutoUpdate | null
  openLink: OpenLink
  os: Os
  report(): string
  refresh(): void
}

export function createGeneral(win: Window, { actions, autoUpdate, openLink: open, report, refresh }: GeneralSpec): View {
  const doc = win.document
  const first = actions.model()

  const line = (title: string, text: string, control: HTMLElement, below: HTMLElement[] = [], kind = 'line') => el(doc, 'div', {}, [
    el(doc, 'div', { class: kind }, [el(doc, 'div', { class: 'words' }, [el(doc, 'b', { text: title }), el(doc, 'p', { text })]), control]),
    ...(below.length > 0 ? [el(doc, 'div', { class: 'below' }, below)] : []),
  ])
  const row = (...controls: HTMLElement[]) => el(doc, 'div', { class: 'row' }, controls)
  const set = (title: string, lines: HTMLElement[]) => el(doc, 'section', { class: 'set' }, [el(doc, 'h2', { text: title }), ...lines])

  const updates = (source: AutoUpdate) => {
    let on = source.on
    const failed = el(doc, 'p', { class: 'small', text: 'This could not be changed.', attrs: { role: 'status' } })
    failed.hidden = true
    const title = 'Update modranth automatically'
    const toggle = switchButton(doc, title, async (wanted) => {
      toggle.disabled = true
      try {
        on = await source.set(wanted)
      } catch {
        on = source.on
      }
      toggle.disabled = false
      setSwitch(toggle, on)
      toggle.focus()
      failed.hidden = on === wanted
    })
    setSwitch(toggle, on)
    return line(title, 'Looks for a new modranth version once a day and uses it from the next start of the app.', toggle, [failed])
  }

  const modes = MODES.map(({ mode, title, text }) => ({
    mode,
    node: el(doc, 'button', {
      class: 'pick',
      attrs: { type: 'button', role: 'radio' },
      onClick() {
        actions.setMode(mode)
        refresh()
      },
    }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: title }), el(doc, 'span', { class: 'small', text })]),
  }))
  const afterAppUpdate = () => {
    const title = 'When the Modrinth App updates'
    const box = el(doc, 'div', { class: 'radios', attrs: { role: 'radiogroup', 'aria-label': title } }, modes.map((m) => m.node))
    chooseWithArrows(box, modes.map((m) => m.node))
    return line(title, 'An app update can change what a feature relies on.', box, [], 'line tall')
  }

  const backup = () => {
    const { line: result, field, say, copy } = copier(win, 'Your settings as text', exportMessage(true))
    const paste = el(doc, 'textarea', { attrs: { 'aria-label': 'Exported settings', placeholder: 'Paste your exported settings here', spellcheck: 'false' } })
    const apply = button(doc, 'Import these settings', () => {
      const read = readImport(paste.value, actions.model())
      if ('changes' in read) {
        applyImport(read.changes, actions)
        paste.value = ''
        refresh()
      }
      say(importMessage(read))
    })
    const pasteBox = el(doc, 'div', { class: 'paste' }, [paste, apply])
    pasteBox.hidden = true
    const showPaste = (on: boolean) => {
      field.hidden = true
      pasteBox.hidden = !on
      importButton.setAttribute('aria-expanded', String(on))
      say('')
    }
    const exportButton = button(doc, 'Export', () => {
      showPaste(false)
      copy(exportSettings(actions.model()))
    })
    const importButton = button(doc, 'Import', () => {
      showPaste(pasteBox.hidden === true)
      if (!pasteBox.hidden) paste.focus()
    })
    importButton.setAttribute('aria-expanded', 'false')
    return line('Export and import', 'Export copies your switches and options as text, to keep them or to use them on another computer.', row(exportButton, importButton), [result, field, pasteBox])
  }

  const reset = () => {
    const ask = button(doc, 'Reset', () => show(true))
    const confirm = button(doc, 'Reset everything', () => actions.reset())
    const cancel = button(doc, 'Cancel', () => show(false))
    const box = row(ask)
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
    return line('Reset all settings', 'Sets every switch and option of modranth back to how it came. Your instances, accounts and app settings are not touched.', box)
  }

  const start = button(doc, 'Start without modranth', () => actions.runStockOnce())
  const problem = () => {
    const { line: result, field, copy } = copier(win, 'Report', REPORT_COPIED)
    return line(
      'Report a problem',
      'The report lists the versions, your system and the state of every feature. It holds no file paths, no account name and nothing about your instances.',
      row(button(doc, 'Copy report', () => copy(report())), linkButton(doc, 'Open an issue', `${PROJECT}/issues/new/choose`, open)),
      [result, field],
    )
  }
  const about = line('modranth', 'Free and open source. It is not made by Modrinth.', row(linkButton(doc, 'Project page', PROJECT, open), linkButton(doc, 'Newest version', NEWEST_VERSION, open)))
  const aboutTitle = about.querySelector('b')

  const heading = el(doc, 'h1', { text: 'modranth itself', attrs: { tabindex: '-1' } })
  return {
    element: el(doc, 'div', { class: 'inner' }, [
      el(doc, 'header', { class: 'head' }, [el(doc, 'div', { class: 'titles' }, [heading, el(doc, 'p', { class: 'quiet', text: 'Updates, moving your settings, and help when something is wrong.' })])]),
      set('Updates', [...(autoUpdate ? [updates(autoUpdate)] : []), afterAppUpdate()]),
      ...(first.readable ? [set('Your settings', [backup(), reset()])] : []),
      set('When something is wrong', [
        line('See the app without modranth', 'Reloads the app once without any feature, to find out where a problem comes from. The next start has everything back.', row(start)),
        problem(),
      ]),
      set('About', [about]),
    ]),
    heading,
    update(model) {
      setChosen(modes.map((m) => m.node), modes.find((m) => m.mode === model.mode)?.node)
      start.disabled = !model.canRunStock
      if (aboutTitle) setText(aboutTitle, `modranth ${model.versions}`)
    },
  }
}
