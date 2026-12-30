import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage } from '../../shared/content.ts'
import { listFilters, tagFilter } from '../../shared/filters.ts'
import { cleanNote, LONGEST_NOTE, noteKey, NOTES, withNote, type Notes } from '../../shared/notes.ts'
import { button, cross, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { strings } from './strings.ts'

const PEN: Shape[] = [['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4' }]]

const report = { rows: 0, noted: 0 }

const fileOf = (path: string) => path.replace(/\.disabled$/, '')

const content: StrategyHooks = {
  ready(api) {
    useStyles(api)
    let notes = api.stored<Notes>(NOTES) ?? {}
    const drafts = new Map<string, string>()
    let shown = ''
    const page = contentPage(api, {
      arrive(manager) {
        shown = manager.persistKey ?? ''
      },
      leave() {
        drafts.clear()
        report.rows = report.noted = 0
      },
    })

    const filter = listFilters(api, page, tagFilter({ noted: () => strings.noted }, (item) => (notes[shown]?.[noteKey(item)] ? ['noted'] : [])))

    const keep = (instance: string, name: string, text: string) => {
      notes = withNote(api.stored<Notes>(NOTES) ?? {}, instance, name, cleanNote(text))
      api.store(NOTES, notes)
      filter.refresh()
    }
    const redraw = (file: string) => {
      rows.refresh()
      const element = [...document.querySelectorAll<HTMLElement>('.modranth-note')].find((e) => e.dataset.file === file)
      element?.querySelector<HTMLElement>('input,button')?.focus({ preventScroll: true })
    }

    const rows = api.islands({
      id: 'mod-notes-note',
      places() {
        const instance = page.manager()?.persistKey
        if (!instance) return []
        const places = [...(page.table()?.querySelectorAll<HTMLElement>('[data-content-card-item]') ?? [])].flatMap((row) => {
          const item = page.item(row.dataset.contentCardItem ?? '')
          const lines = row.querySelector('.flex-col.gap-0\\.5')
          const parent = lines?.children.length === 2 ? lines.children[1] : null
          const summary = lines?.parentElement
          if (!item || !parent || !summary) return []
          const file = fileOf(item.id)
          const name = noteKey(item)
          const note = String(notes[instance]?.[name] ?? '')
          const open = drafts.has(file)
          return [{ parent, before: null, key: `${file}\n${name}\n${open}\n${note}`, marks: { 'data-modranth-noted': summary, ...(open && { 'data-modranth-writing': summary }) }, instance, file, name, note, open, title: item.project?.title ?? name }]
        })
        report.rows = places.length
        report.noted = places.filter((place) => place.note).length
        return places
      },
      render(element, { instance, file, name, note, open, title }, onUnmount) {
        element.className = `modranth-note${open ? ' open' : note ? ' written' : ''}`
        element.dataset.file = file
        if (!open) {
          const pen = el(
            document,
            'button',
            {
              class: `modranth-note-pen${note ? '' : ' none'}`,
              attrs: { type: 'button', 'aria-label': note ? strings.edit({ note }) : strings.writeOn({ title }) },
              onClick() {
                drafts.set(file, note)
                redraw(file)
              },
            },
            [icon(document, 14, PEN), ...(note ? [el(document, 'span', { class: 'modranth-cut', text: note })] : [])],
          )
          element.append(pen)
          api.tooltip(pen, note || strings.write, onUnmount, 'modranth-tip')
          return
        }
        const input = el(document, 'input', { attrs: { type: 'text', maxlength: String(LONGEST_NOTE), placeholder: strings.example, 'aria-label': strings.noteOn({ title }), autocomplete: 'off' } })
        const close = () => {
          drafts.delete(file)
          redraw(file)
        }
        const save = () => {
          keep(instance, name, input.value)
          close()
        }
        const cancel = cross(words.cancel, close)
        input.value = drafts.get(file) ?? ''
        input.addEventListener('input', () => drafts.set(file, input.value))
        element.setAttribute('role', 'dialog')
        element.setAttribute('aria-label', strings.noteOn({ title }))
        element.addEventListener('focusin', () => element.setAttribute('aria-modal', 'true'))
        element.addEventListener('focusout', () => element.removeAttribute('aria-modal'))
        element.addEventListener('pointerdown', (event) => event.stopPropagation())
        element.addEventListener('keydown', (event) => {
          event.stopPropagation()
          if (event.isComposing) return
          if (event.key === 'Escape') close()
          else if (event.key === 'Enter' && event.target === input) save()
          else return
          event.preventDefault()
        })
        element.append(input, button(words.save, save, 'small'), cancel)
        api.tooltip(cancel, words.cancel, onUnmount)
      },
    })
    api.onStored(NOTES, () => {
      notes = api.stored<Notes>(NOTES) ?? {}
      filter.refresh()
      rows.refresh()
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
