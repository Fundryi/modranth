import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { changeMods, NotNow } from '../../shared/add.ts'
import { contentPage, withoutDisabled, type ContentManager, type Item } from '../../shared/content.ts'
import { hasModsOff } from '../../shared/crash-search.ts'
import { fileOf as pathOf, listFilters, tagFilter } from '../../shared/filters.ts'
import { allItems, loadNeeds, type Needs } from '../../shared/needs.ts'
import { markedLine, notice } from '../../shared/places.ts'
import { sizeText } from '../../shared/size.ts'
import { button, cross, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { names, strings, unclearText } from './strings.ts'
import { usageOf, type LibraryItem } from './usage.ts'

interface Manager extends ContentManager {
  permissions?(item: Item): { toggle: boolean; remove: boolean }
  findDependents?(items: Item[]): Promise<{ dependents: Array<{ item: Item }> } | null>
}

interface User {
  name: string
  on: boolean
}

const CLOSED = 'closed'

const report = { lastError: null as string | null, needed: 0, unused: 0 }

const nameOf = (item: Item) => item.project?.title ?? item.file_name
const fileOf = (item: Item) => withoutDisabled(item.file_name)

function neededBy(users: User[]): { why: string; spoken: string } {
  const count = users.length
  if (users.some((user) => user.on)) {
    const why = names(users.map(({ name, on }) => (on ? name : strings.nameOff({ name }))))
    return { why, spoken: strings.neededByNames({ count, names: why }) }
  }
  const why = strings.neededByOff({ count, names: names(users.map((user) => user.name)) })
  return { why, spoken: why }
}

const content: StrategyHooks = {
  ready(api) {
    const tags = new Map<string, User[]>()
    let known: Needs = { items: [], versions: new Map(), needs: new Map(), has: () => false }
    const asked = new Set<string>()
    let seen: Item[] | null = null
    let runs = 0
    let unused: LibraryItem[] = []
    let needed = new Set<string>()
    let leftOver = new Set<string>()
    let unclear: string[] = []
    let lineKey = ''
    let list: { draw(): void; close(): void } | null = null

    const forget = () => {
      tags.clear()
      unused = []
      unclear = []
      lineKey = ''
      report.needed = report.unused = 0
    }
    const page = contentPage(api, {
      leave() {
        runs++
        seen = null
        forget()
        needed = new Set()
        leftOver = new Set()
        list?.close()
      },
    })
    const manager = (): Manager | null => page.manager()
    const filter = listFilters(
      api,
      page,
      tagFilter({ needed: () => strings.neededByOthers, leftOver: () => strings.mayBeLeftOver }, (item) => {
        const path = pathOf(item)
        return [...(needed.has(path) ? ['needed'] : []), ...(leftOver.has(path) ? ['leftOver'] : [])]
      }),
    )

    const clear = () => {
      forget()
      needed = new Set()
      leftOver = new Set()
      filter.refresh()
    }
    const show = (needs: Needs) => {
      const current = manager()
      forget()
      if (!current) return
      const isSearched = hasModsOff(current.persistKey ?? '', needs.items)
      if (isSearched) leftOver = new Set()
      const usage = usageOf(needs)
      for (const [id, users] of usage.neededBy) tags.set(id, users.map((user) => ({ name: nameOf(user), on: user.enabled })).sort((a, b) => Number(b.on) - Number(a.on)))
      if (current.target.value.kind === 'instance' && !needs.items.some((item) => item.installing) && !isSearched) {
        const own = new Set(page.items())
        unused = usage.unused.filter((item) => {
          const allowed = own.has(item) && !item.synced_pack && current.permissions?.(item)
          return allowed && allowed.toggle && allowed.remove
        })
        leftOver = new Set(unused.map(pathOf))
      }
      needed = new Set(needs.items.filter((item) => tags.has(item.id)).map(pathOf))
      filter.refresh()
      unclear = usage.unclear.map(fileOf)
      const closed = (current.persistKey && api.stored<Record<string, string[]>>(CLOSED)?.[current.persistKey]) || []
      if (unused.some((item) => item.project && !closed.includes(item.project.id))) lineKey = JSON.stringify([unused.length, unclear])
      report.needed = tags.size
      report.unused = unused.length
      list?.draw()
    }
    const learn = () => {
      if (!page.manager()) return
      const items = allItems(api, page)
      if (items === seen) return
      seen = items
      const run = ++runs
      if (!items) return clear()
      const fresh = items.filter((item) => item.version && !asked.has(item.version.id))
      if (!fresh.length) return show({ ...known, items })
      loadNeeds(api, fresh)
        .then((more) => {
          known = { ...more, versions: new Map([...known.versions, ...more.versions]), needs: new Map([...known.needs, ...more.needs]) }
          for (const item of fresh) if (item.version) asked.add(item.version.id)
          if (run !== runs) return
          show({ ...known, items })
          marks.refresh()
          line.refresh()
        })
        .catch((e: unknown) => {
          if (run === runs) clear()
          report.lastError = message(e)
          api.loadFailed('what the mods need', e)
        })
    }
    api.onDomChange(learn)

    const openList = () => {
      const kept = new Set<string>()
      let question: { items: Item[]; dependents: string[] } | null = null
      let working = false
      let refused = ''
      const view = openWindow(api, {
        title: strings.title,
        onClose() {
          list = null
        },
      })
      const chosen = () => unused.filter((item) => !kept.has(fileOf(item))).flatMap((item) => page.item(item.id) ?? [])
      const work = async (job: () => Promise<unknown>) => {
        working = true
        refused = ''
        drawFooter()
        try {
          await job()
        } catch (e) {
          report.lastError = message(e)
          if (e instanceof NotNow) refused = e.message
          else api.report(`libraries not changed (${message(e)})`)
        }
        working = false
        if (!list) return
        draw()
        if (!view.element.contains(document.activeElement)) view.element.querySelector<HTMLElement>('[role=dialog]')?.focus()
      }
      const changing = async (change: (current: Manager) => Promise<void>) => {
        const current = manager()
        if (current?.persistKey) await changeMods(api, current.persistKey, () => change(current), '', true)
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
              button(words.cancel, () => {
                question = null
                drawFooter()
                view.footer.querySelector('button')?.focus()
              }),
              button(strings.delete, () => void work(async () => {
                const still = question?.items.flatMap((item) => page.item(item.id) ?? []) ?? []
                question = null
                await changing((current) => current.remove(still))
              }), 'danger'),
            ]
          : [
              button(strings.delete, () => void work(ask).then(() => view.footer.querySelector('button')?.focus())),
              ...(unused.some((item) => item.enabled) ? [button(words.turnOff, () => void work(() => changing((current) => current.setEnabled(turnedOn, false))), 'main')] : []),
            ]
        for (const entry of buttons) entry.disabled = working || !items.length
        if (!question && !turnedOn.length && buttons[1]) buttons[1].disabled = true
        const text = refused ? refused : question ? `${strings.ask({ count: question.items.length })} ${question.dependents.length ? strings.stillNeeded({ mods: names(question.dependents) }) : ''}`.trim() : unused.some((item) => item.enabled) ? strings.turnOffFirst : strings.allOff
        view.footer.replaceChildren(el(document, 'span', { class: 'grow modranth-libraries-hint', text, attrs: { role: 'status' } }), ...buttons)
      }
      const entryOf = (item: LibraryItem) => {
        const box = el(document, 'input', { class: 'modranth-check', attrs: { type: 'checkbox' } })
        box.checked = !kept.has(fileOf(item))
        box.addEventListener('change', () => {
          if (box.checked) kept.delete(fileOf(item))
          else kept.add(fileOf(item))
          question = null
          refused = ''
          drawFooter()
        })
        return el(document, 'label', { class: 'modranth-entry modranth-libraries-entry' }, [
          box,
          entryIcon(item.project?.icon_url),
          el(document, 'span', { class: 'grow' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: nameOf(item) }), el(document, 'span', { class: 'modranth-cut', text: fileOf(item) })]),
          ...(item.enabled ? [] : [el(document, 'span', { class: 'modranth-tag', text: words.disabled })]),
          ...(item.size ? [el(document, 'span', { text: sizeText(item.size) })] : []),
        ])
      }
      const draw = () => {
        if (!unused.length) {
          if (!working) view.close()
          return
        }
        const focused = [...view.body.querySelectorAll('input')].findIndex((box) => box === document.activeElement)
        view.body.replaceChildren(
          el(document, 'div', { class: 'modranth-libraries-intro' }, [strings.intro, ...(unclear.length ? [el(document, 'p', { text: unclearText(unclear) })] : [])]),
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
      places() {
        if (!tags.size) return []
        return page.rows().flatMap(({ item, title }) => {
          const users = tags.get(item.id)
          if (!users || !title.parentElement) return []
          const after = title.nextElementSibling
          const before = after?.getAttribute('data-modranth-island') === 'version-check-mark' ? after.nextSibling : title.nextSibling
          return [{ parent: title.parentElement, before, key: JSON.stringify(users), marks: markedLine(title.parentElement), users }]
        })
      },
      render(element, { users }, onUnmount) {
        const { why, spoken } = neededBy(users)
        element.className = 'modranth-tag modranth-libraries-tag'
        element.tabIndex = 0
        element.setAttribute('role', 'img')
        element.setAttribute('aria-label', spoken)
        element.append(el(document, 'span', { class: 'modranth-cut', text: strings.neededBy({ count: users.length }) }))
        api.tooltip(element, why, onUnmount)
      },
    })

    const line = notice(api, page, 'libraries', {
      shown: () => lineKey !== '',
      key: () => lineKey,
      render(element, onUnmount) {
        const open = button(strings.show, openList, 'small')
        const close = cross(words.close, () => {
          const instance = page.manager()?.persistKey
          lineKey = ''
          if (instance) api.store(CLOSED, { ...api.stored<Record<string, string[]>>(CLOSED), [instance]: unused.flatMap((item) => item.project?.id ?? []) })
          line.refresh()
        })
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: 'modranth-dot modranth-libraries-dot' }),
            el(document, 'span', { class: 'grow' }, strings.leftOver.parts({ count: unused.length, libraries: el(document, 'b', { text: strings.count({ count: unused.length }) }) })),
            open,
            close,
          ]),
        )
        if (unclear.length) api.tooltip(open, unclearText(unclear), onUnmount, 'modranth-tip')
      },
    })
    learn()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
