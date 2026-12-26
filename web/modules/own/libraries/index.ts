import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentManager, type Item } from '../../shared/content.ts'
import { allItems, loadNeeds, type Needs } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, openWindow, useStyles } from '../../shared/window.ts'
import { strings } from './strings.ts'
import { usageOf, type LibraryItem } from './usage.ts'

interface Manager extends ContentManager {
  permissions?(item: Item): { toggle: boolean; remove: boolean }
  findDependents?(items: Item[]): Promise<{ dependents: Array<{ item: Item }> } | null>
}

const CLOSED = 'closed'
const CROSS: Shape[] = [['path', { d: 'M18 6 6 18M6 6l12 12' }]]

const report = { lastError: null as string | null, needed: 0, unused: 0 }

const nameOf = (item: Item) => item.project?.title ?? item.file_name
const fileOf = (item: Item) => item.file_name.replace(/\.disabled$/, '')

const content: StrategyHooks = {
  ready(api) {
    const tags = new Map<string, { label: string; why: string }>()
    let known: Needs | null = null
    let asked = new Set<string>()
    let seen: unknown[] = []
    let runs = 0
    let unused: LibraryItem[] = []
    let unclear: string[] = []
    let closed: string[] = []
    let list: { draw(): void; close(): void } | null = null

    useStyles(api)
    const forget = () => {
      tags.clear()
      unused = []
      unclear = []
      report.needed = report.unused = 0
    }
    const page = contentPage(api, {
      leave() {
        runs++
        known = null
        asked = new Set()
        seen = []
        forget()
        list?.close()
      },
    })
    const manager = (): Manager | null => page.manager()

    const show = (needs: Needs) => {
      const current = manager()
      forget()
      if (!current) return
      const usage = usageOf(needs)
      for (const [id, users] of usage.neededBy) tags.set(id, { label: strings.neededBy(users.length), why: strings.neededByWhy(users.map((user) => ({ name: nameOf(user), on: user.enabled })).sort((a, b) => Number(b.on) - Number(a.on))) })
      if (current.target.value.kind === 'instance' && !needs.items.some((item) => item.installing)) {
        const own = new Set(page.items())
        unused = usage.unused.filter((item) => {
          const allowed = own.has(item) && !item.synced_pack && current.permissions?.(item)
          return allowed && allowed.toggle && allowed.remove
        })
      }
      unclear = usage.unclear.map(fileOf)
      closed = (current.persistKey && api.stored<Record<string, string[]>>(CLOSED)?.[current.persistKey]) || []
      report.needed = tags.size
      report.unused = unused.length
      list?.draw()
    }
    const learn = () => {
      const current = page.manager()
      if (!current) return
      const pack = current.managed?.value ? api.contentQuery(['linkedModpackContent', current.persistKey]) : null
      const now = [page.items(), pack]
      if (now.every((part, i) => part === seen[i])) return
      seen = now
      const run = ++runs
      const items = allItems(api, page)
      if (!items) return forget()
      if (known && items.every((item) => !item.version || asked.has(item.version.id))) return show({ ...known, items })
      loadNeeds(api, items)
        .then((needs) => {
          if (run !== runs) return
          known = needs
          asked = new Set(items.flatMap((item) => item.version?.id ?? []))
          show(needs)
          marks.refresh()
          line.refresh()
        })
        .catch((e: unknown) => {
          if (run === runs) forget()
          report.lastError = message(e)
          api.loadFailed('what the mods need', e)
        })
    }
    api.onDomChange(learn)

    const openList = () => {
      const kept = new Set<string>()
      let question: { items: Item[]; dependents: string[] } | null = null
      let working = false
      const view = openWindow(api, {
        title: strings.title,
        onClose() {
          list = null
        },
      })
      const chosen = () => unused.filter((item) => !kept.has(fileOf(item))).flatMap((item) => page.item(item.id) ?? [])
      const work = async (job: () => Promise<unknown>) => {
        working = true
        drawFooter()
        try {
          await job()
        } catch (e) {
          report.lastError = message(e)
          api.report(`libraries not changed (${message(e)})`)
        }
        working = false
        if (!list) return
        draw()
        if (!view.element.contains(document.activeElement)) view.element.querySelector<HTMLElement>('[role=dialog]')?.focus()
      }
      const ask = async () => {
        const items = chosen()
        const found = await manager()?.findDependents?.(items).catch(() => null)
        question = { items, dependents: found?.dependents.map(({ item }) => nameOf(item)) ?? [] }
      }
      const drawFooter = () => {
        const items = chosen()
        const turnedOn = items.filter((item) => item.enabled)
        const buttons = question
          ? [
              button(strings.cancel, () => {
                question = null
                drawFooter()
                view.footer.querySelector('button')?.focus()
              }),
              button(strings.delete, () => void work(async () => {
                const still = question?.items.flatMap((item) => page.item(item.id) ?? []) ?? []
                question = null
                await manager()?.remove(still)
              }), 'main'),
            ]
          : [
              button(strings.delete, () => void work(ask).then(() => view.footer.querySelector('button')?.focus())),
              ...(unused.some((item) => item.enabled) ? [button(strings.turnOff, () => void work(async () => manager()?.setEnabled(turnedOn, false)), 'main')] : []),
            ]
        for (const entry of buttons) entry.disabled = working || !items.length
        if (!question && !turnedOn.length && buttons[1]) buttons[1].disabled = true
        const text = question ? strings.ask(question.items.length, question.dependents) : unused.some((item) => item.enabled) ? strings.turnOffFirst : strings.allOff
        view.footer.replaceChildren(el(document, 'span', { class: 'grow modranth-libraries-hint', text, attrs: { role: 'status' } }), ...buttons)
      }
      const entryOf = (item: LibraryItem) => {
        const box = el(document, 'input', { attrs: { type: 'checkbox' } })
        box.checked = !kept.has(fileOf(item))
        box.addEventListener('change', () => {
          if (box.checked) kept.delete(fileOf(item))
          else kept.add(fileOf(item))
          question = null
          drawFooter()
        })
        const url = item.project?.icon_url
        return el(document, 'label', { class: 'modranth-entry modranth-libraries-entry' }, [
          box,
          url ? el(document, 'img', { class: 'modranth-entry-icon', attrs: { src: url, alt: '' } }) : el(document, 'span', { class: 'modranth-entry-icon' }),
          el(document, 'span', { class: 'grow' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: nameOf(item) }), el(document, 'span', { class: 'modranth-cut', text: fileOf(item) })]),
          ...(item.enabled ? [] : [el(document, 'span', { class: 'modranth-tag', text: strings.off })]),
          ...(item.size ? [el(document, 'span', { text: strings.size(item.size) })] : []),
        ])
      }
      const draw = () => {
        if (!unused.length) {
          if (!working) view.close()
          return
        }
        const focused = [...view.body.querySelectorAll('input')].findIndex((box) => box === document.activeElement)
        view.body.replaceChildren(
          el(document, 'div', { class: 'modranth-libraries-intro' }, [strings.intro, ...(unclear.length ? [el(document, 'p', { text: strings.unclear(unclear) })] : [])]),
          ...unused.map(entryOf),
        )
        view.body.querySelectorAll('input')[focused]?.focus()
        if (question && question.items.some((item) => !page.item(item.id))) question = null
        drawFooter()
      }
      list = { draw, close: view.close }
      draw()
    }

    const marks = api.islands({
      id: 'libraries-mark',
      places: () =>
        page.rows().flatMap(({ item, title }) => {
          const tag = tags.get(item.id)
          if (!tag || !title.parentElement) return []
          const after = title.nextElementSibling
          const before = after?.getAttribute('data-modranth-island') === 'version-check-mark' ? after.nextSibling : title.nextSibling
          return [{ parent: title.parentElement, before, key: tag.label + tag.why, tag }]
        }),
      render(element, { tag }, onUnmount) {
        element.className = 'modranth-tag modranth-libraries-tag'
        element.tabIndex = 0
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', tag.why.startsWith(tag.label) ? tag.why : `${tag.label}: ${tag.why}`)
        element.append(el(document, 'span', { class: 'modranth-cut', text: tag.label }))
        api.tooltip(element, tag.why, onUnmount)
      },
    })

    const line = notice(api, page, 'libraries', {
      shown: () => unused.some((item) => item.project && !closed.includes(item.project.id)),
      key: () => JSON.stringify([unused.length, unclear]),
      render(element, onUnmount) {
        const open = button(strings.show(unused.length), openList, 'small')
        const close = el(
          document,
          'button',
          {
            class: 'modranth-button small modranth-libraries-close',
            attrs: { type: 'button', 'aria-label': strings.close },
            onClick() {
              const instance = page.manager()?.persistKey
              closed = unused.flatMap((item) => item.project?.id ?? [])
              if (instance) api.store(CLOSED, { ...api.stored<Record<string, string[]>>(CLOSED), [instance]: closed })
              line.refresh()
            },
          },
          [icon(document, 16, CROSS)],
        )
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: 'modranth-dot modranth-libraries-dot' }),
            el(document, 'span', { class: 'grow' }, [el(document, 'b', { text: strings.libraries(unused.length) }), strings.leftOver(unused.length)]),
            open,
            close,
          ]),
        )
        if (unclear.length) api.tooltip(open, strings.unclear(unclear), onUnmount, 'modranth-libraries-tip')
      },
    })
    learn()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
