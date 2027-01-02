import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { listed } from '../../../loader/src/texts.ts'
import { contentPage, withoutDisabled, type ContentManager, type Item } from '../../shared/content.ts'
import { fileOf } from '../../shared/filters.ts'
import { whyHeld } from '../../shared/gate.ts'
import { allItems, keepNeeds, type Needs } from '../../shared/needs.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { brokenBy, type Broken } from './broken.ts'
import { strings } from './strings.ts'

interface Manager extends ContentManager {
  confirm?(action: string, items: Item[]): Promise<string>
}

const LONGEST_WAIT_MS = 500
const PACK_ROW = '[data-modal-root] [data-content-card-item]'

const report = { asked: 0, answer: null as string | null }

const nameOf = (item: Item) => item.project?.title ?? withoutDisabled(item.file_name)

const content: StrategyHooks = {
  ready(api) {
    const keeper = keepNeeds(api)
    let current: Manager | null = null
    let seen: Item[] | null = null
    let isOpen = false
    let isPassing = false
    let undo = () => {}

    const neededSoon = (items: Item[]) =>
      new Promise<Needs | null>((resolve) => {
        const cancel = api.after(LONGEST_WAIT_MS, () => resolve(null))
        keeper
          .load(items)
          .catch(() => null)
          .then((needs) => {
            cancel()
            resolve(needs)
          })
      })

    const ask = (broken: Broken[], goingOff: Item[]) =>
      new Promise<'all' | 'only' | 'cancel'>((resolve) => {
        const causes = goingOff.filter((item) => broken.some(({ needs }) => needs.includes(item)))
        const [cause] = causes
        const count = broken.length
        let answer: 'all' | 'only' | 'cancel' = 'cancel'
        isOpen = true
        report.asked++
        const view = openWindow(api, {
          title: causes.length === 1 && cause ? strings.title({ count, name: nameOf(cause) }) : strings.titleSeveral({ count }),
          onClose() {
            isOpen = false
            report.answer = answer
            resolve(answer)
          },
        })
        const choose = (chosen: typeof answer) => () => {
          answer = chosen
          view.close()
        }
        view.element.querySelector('h2')?.classList.add('modranth-needed-title')
        view.body.append(
          el(document, 'div', { class: 'modranth-needed-intro', text: strings.intro({ count }) }),
          ...broken.map(({ item, needs }) =>
            el(document, 'div', { class: 'modranth-entry modranth-needed-entry' }, [
              entryIcon(item.project?.icon_url),
              el(document, 'span', { class: 'grow' }, [
                el(document, 'span', { class: 'modranth-strong modranth-cut', text: nameOf(item) }),
                ...(causes.length === 1 && needs.length === 1 && needs[0] === cause ? [] : [el(document, 'span', { class: 'modranth-cut', text: strings.needs({ mods: listed(needs.map(nameOf)) }) })]),
              ]),
            ]),
          ),
        )
        const [first] = goingOff
        const only = button('', choose('only'))
        only.classList.add('modranth-needed-only')
        only.append(el(document, 'span', { class: 'modranth-cut', text: goingOff.length === 1 && first ? strings.only({ name: nameOf(first) }) : strings.onlySeveral({ count }) }))
        view.footer.classList.add('modranth-needed-footer')
        view.footer.append(button(words.cancel, view.close), only, button(strings.all({ count: count + goingOff.length }), choose('all'), 'main'))
      })

    const stillOn = (broken: Broken[]) => {
      const files = new Set(broken.map(({ item }) => fileOf(item)))
      return (allItems(api, page) ?? []).filter((item) => item.enabled && files.has(fileOf(item)))
    }

    const others = async (manager: Manager, goingOff: Item[]): Promise<Item[] | null> => {
      const items = allItems(api, page)
      if (!items || !goingOff.some((item) => item.project_type === 'mod') || whyHeld(manager.persistKey ?? '')) return []
      const needs = keeper.now(items) ?? (await neededSoon(items))
      if (!needs || current !== manager) return []
      const broken = brokenBy(needs, goingOff)
      if (!broken.length) return []
      const answer = isOpen ? 'cancel' : await ask(broken, goingOff)
      return answer === 'cancel' ? null : answer === 'all' ? stillOn(broken) : []
    }

    const page = contentPage(api, {
      arrive(manager: Manager) {
        if (manager.target.value.kind !== 'instance') return
        const { confirm } = manager
        if (typeof confirm !== 'function') return api.report('the question of the app before a mod goes off was not found')
        const asked: typeof confirm = async (action, items) => {
          const answer = await confirm(action, items)
          if (action !== 'disable' || answer === 'cancelled') return answer
          const more = await others(manager, items).catch((e: unknown) => {
            api.report(`needed mods not found (${message(e)})`)
            return []
          })
          if (!more) return 'cancelled'
          items.push(...more)
          return answer
        }
        current = manager
        manager.confirm = asked
        undo = () => {
          if (manager.confirm === asked) manager.confirm = confirm
        }
      },
      leave() {
        undo()
        undo = () => {}
        current = seen = null
      },
    })

    const chosenInPack = (pressed: Element): Item[] => {
      if (pressed.matches(`${PACK_ROW} [role=switch][aria-checked=true]`)) {
        const id = pressed.closest<HTMLElement>(PACK_ROW)?.dataset.contentCardItem
        return allItems(api, page)?.filter((item) => item.id === id) ?? []
      }
      if (!pressed.closest('.floating-action-bar') || !pressed.querySelector('.lucide-power-off') || !document.querySelector(PACK_ROW)) return []
      const bar = api.componentProps<{ toggleItems: Item[] }>(({ toggleItems, hideWhenModalOpen }) => hideWhenModalOpen === false && Array.isArray(toggleItems) && toggleItems.length > 0)
      return bar?.toggleItems.filter((item) => item.enabled) ?? []
    }
    const onClick = (event: MouseEvent) => {
      const pressed = event.target instanceof Element ? event.target.closest('button') : null
      const manager = current
      if (isPassing || !manager || !pressed) return
      const goingOff = chosenInPack(pressed)
      const items = goingOff.length ? allItems(api, page) : null
      const needs = items && !whyHeld(manager.persistKey ?? '') ? keeper.now(items) : null
      const broken = needs ? brokenBy(needs, goingOff) : []
      if (!broken.length) return
      event.preventDefault()
      event.stopImmediatePropagation()
      void ask(broken, goingOff).then((answer) => {
        if (answer === 'cancel' || current !== manager) return
        const more = answer === 'all' ? stillOn(broken) : []
        isPassing = true
        pressed.click()
        isPassing = false
        if (more.length) void manager.setEnabled(more, false)
      })
    }
    document.addEventListener('click', onClick, true)
    api.onDispose(() => document.removeEventListener('click', onClick, true))

    api.onDomChange(() => {
      page.manager()
      const items = current && allItems(api, page)
      if (!items || items === seen) return
      seen = items
      if (!keeper.now(items)) keeper.load(items).catch((e: unknown) => api.loadFailed('what the mods need', e))
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
