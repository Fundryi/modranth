import type { AiHelper } from '../../../ai/api.ts'
import { aiSection } from '../../../ai/ui/section.ts'
import type { AutoUpdate } from '../auto-update.ts'
import { words } from '../../../modules/shared/words.ts'
import { applyImport, exportMessage, exportSettings, importMessage, readImport } from '../backup.ts'
import { defineTexts } from '../texts.ts'
import { el } from './dom.ts'
import type { Mode, PanelActions, PanelModel } from './panel.ts'
import type { Updates } from './overview.ts'
import { updateLine } from './update.ts'
import { button, chooseWithArrows, copier, linkButton, pageStrings, setChosen, setSwitch, setText, switchButton, type OpenLink } from './parts.ts'

const PROJECT = 'https://github.com/Fundryi/modranth'
export const NEWEST_VERSION = `${PROJECT}/releases/latest`
const TRANSLATE = `${PROJECT}/blob/main/CONTRIBUTING.md#translate`

const strings = defineTexts('itself', {
  updates: 'Updates',
  autoUpdate: 'Install updates automatically',
  autoUpdateText: 'When the app starts. It tells you before it restarts.',
  notChanged: 'This could not be changed.',
  appUpdates: 'When the Modrinth App updates',
  appUpdatesText: 'An app update can change what a feature relies on.',
  carryOn: 'Carry on by itself',
  carryOnText: 'Every feature checks the new app version and starts if it fits.',
  askFirst: 'Ask me first',
  askFirstText: 'The app stays as Modrinth ships it until you agree.',
  settings: 'Your settings',
  language: 'Language',
  languageText: 'Follows the Modrinth App. What is not translated yet stays English.',
  translate: 'Help translate',
  backup: 'Export and import',
  backupText: 'Your switches and options as text, for example for another computer.',
  export: 'Export',
  exported: 'Your settings as text',
  import: 'Import',
  importField: 'Exported settings',
  importHint: 'Paste your exported settings here',
  importThese: 'Import these settings',
  resetAll: 'Reset all settings',
  resetAllText: 'Sets every switch and option of Modranth back. Your notes and your instances stay.',
  reset: 'Reset',
  resetConfirm: 'Reset everything',
  help: 'When something is wrong',
  without: 'See the app without Modranth',
  withoutText: 'Starts the app once without any feature. The next start has everything back.',
  startWithout: 'Start without Modranth',
  problem: 'Report a problem',
  problemText: 'The report holds the versions, your system and the state of every feature. No names, nothing about your instances.',
  openIssue: 'Open an issue',
  aboutTitle: 'About',
  version: 'Modranth {version} in Modrinth App {app}',
  versionWithLoader: 'Modranth {version}, loader {loader}, in Modrinth App {app}',
  openSource: 'Free and open source. It is not made by Modrinth.',
  projectPage: 'Project page',
  newestVersion: 'Newest version',
})

const MODES = [
  { mode: 'auto', title: 'carryOn', text: 'carryOnText' },
  { mode: 'ask', title: 'askFirst', text: 'askFirstText' },
] as const satisfies Array<{ mode: Mode; title: keyof typeof strings; text: keyof typeof strings }>

interface GeneralSpec {
  actions: PanelActions
  autoUpdate: AutoUpdate | null
  updates: Updates | null
  ai?: AiHelper | null
  openLink: OpenLink
  report(): string
  refresh(): void
}

interface General {
  server: HTMLElement | null
  sets: HTMLElement[]
  update(model: PanelModel): void
}

export function createGeneral(win: Window, { actions, autoUpdate, updates: seen, ai, openLink: open, report, refresh }: GeneralSpec): General {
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
    const failed = el(doc, 'p', { class: 'small', text: strings.notChanged, attrs: { role: 'status' } })
    failed.hidden = true
    const title = strings.autoUpdate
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
    return line(title, strings.autoUpdateText, toggle, [failed])
  }

  const versions = seen && updateLine(doc, seen.updater, seen.ui)
  const versionLine = versions ? [el(doc, 'div', { class: 'line' }, [el(doc, 'div', { class: 'words' }, [versions.title, versions.text]), row(versions.control)])] : []

  const modes = MODES.map(({ mode, title, text }) => ({
    mode,
    node: el(doc, 'button', {
      class: 'pick',
      attrs: { type: 'button', role: 'radio' },
      onClick() {
        actions.setMode(mode)
        refresh()
      },
    }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: strings[title] }), el(doc, 'span', { class: 'small', text: strings[text] })]),
  }))
  const afterAppUpdate = () => {
    const title = strings.appUpdates
    const box = el(doc, 'div', { class: 'radios', attrs: { role: 'radiogroup', 'aria-label': title } }, modes.map((m) => m.node))
    chooseWithArrows(box, modes.map((m) => m.node))
    return line(title, strings.appUpdatesText, box, [], 'line tall')
  }

  const backup = () => {
    const { line: result, field, say, copy } = copier(win, strings.exported, exportMessage(true))
    const paste = el(doc, 'textarea', { attrs: { 'aria-label': strings.importField, placeholder: strings.importHint, spellcheck: 'false' } })
    const apply = button(doc, strings.importThese, () => {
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
    const exportButton = button(doc, strings.export, () => {
      showPaste(false)
      copy(exportSettings(actions.model()))
    })
    const importButton = button(doc, strings.import, () => {
      showPaste(pasteBox.hidden === true)
      if (!pasteBox.hidden) paste.focus()
    })
    importButton.setAttribute('aria-expanded', 'false')
    return line(strings.backup, strings.backupText, row(exportButton, importButton), [result, field, pasteBox])
  }

  const reset = () => {
    const ask = button(doc, strings.reset, () => show(true))
    const confirm = button(doc, strings.resetConfirm, () => actions.reset())
    const cancel = button(doc, words.cancel, () => show(false))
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
    return line(strings.resetAll, strings.resetAllText, box)
  }

  const start = button(doc, strings.startWithout, () => actions.runStockOnce())
  const problem = () => {
    const { line: result, field, copy } = copier(win, pageStrings.report, pageStrings.reportCopied)
    return line(
      strings.problem,
      strings.problemText,
      row(button(doc, pageStrings.copyReport, () => copy(report())), linkButton(doc, strings.openIssue, `${PROJECT}/issues/new/choose`, open)),
      [result, field],
    )
  }
  const language = line(strings.language, strings.languageText, row(linkButton(doc, strings.translate, TRANSLATE, open)))
  const about = line('Modranth', strings.openSource, row(linkButton(doc, strings.projectPage, PROJECT, open), linkButton(doc, strings.newestVersion, NEWEST_VERSION, open)))
  const aboutTitle = about.querySelector('b')

  return {
    server: ai ? aiSection(win, ai, { line, row, set }) : null,
    sets: [
      set(strings.updates, [...versionLine, ...(autoUpdate ? [updates(autoUpdate)] : []), afterAppUpdate()]),
      set(strings.settings, [language, ...(first.readable ? [backup(), reset()] : [])]),
      set(strings.help, [
        line(strings.without, strings.withoutText, row(start)),
        problem(),
      ]),
      set(strings.aboutTitle, [about]),
    ],
    update(model) {
      versions?.update()
      setChosen(modes.map((m) => m.node), modes.find((m) => m.mode === model.mode)?.node)
      start.disabled = !model.canRunStock
      const { own: version, loader, app } = model.versions
      if (aboutTitle) setText(aboutTitle, loader === null ? strings.version({ version, app }) : strings.versionWithLoader({ version, loader, app }))
    },
  }
}
