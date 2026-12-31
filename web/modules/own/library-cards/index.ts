import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { language } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { daysAgo } from '../../shared/days.ts'
import { inLayers } from '../../shared/layers.ts'
import { playtime, strings } from './strings.ts'

interface Instance {
  id: string
  group_ids: string[]
  last_played: string | null
  submitted_time_played: number
  recent_time_played: number
}

interface Shown {
  key: string
  instance: Instance
  favorite: boolean
  selecting: boolean
  time: string | null
  when: string | null
}

interface Spot extends Shown {
  parent: Element
  before: null
}

const LIST = ['instances', 'list']
const EDIT = 'plugin:instance|instance_edit'
const FAVORITES = 'group:favorites'
const CARD = '[data-library-instance-card]'
const STAR: Shape[] = [['path', { d: 'm12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z' }]]

const report = { shown: 0 }

const content: StrategyHooks = {
  ready(api) {
    let list: Instance[] | undefined
    let instances = new Map<string, Instance>()
    let known = new Map<Instance, Shown>()
    let knownFor = ''
    const working = new Set<string>()

    const look = (instance: Instance, selecting: boolean, hours: boolean): Shown => {
      const favorite = instance.group_ids.includes(FAVORITES)
      const when = instance.last_played && daysAgo(instance.last_played, true)
      const time = when && hours ? playtime(instance.submitted_time_played + instance.recent_time_played) : null
      const shown = { key: JSON.stringify([instance.id, favorite, selecting, time, when]), instance, favorite, selecting, time, when }
      known.set(instance, shown)
      return shown
    }
    const places = (): Spot[] => {
      const cards = document.querySelectorAll<HTMLElement>(CARD)
      report.shown = 0
      if (!cards.length) return []
      const now = api.contentQuery<Instance[]>(LIST)
      const selecting = inLayers('.floating-action-bar').length > 0
      const hours = api.appSetting('show_play_time') === true
      const at = `${language()} ${selecting} ${hours} ${new Date().toDateString()}`
      if (now !== list || at !== knownFor) {
        list = now
        knownFor = at
        instances = new Map(now?.map((instance) => [instance.id, instance]))
        known = new Map()
      }
      const spots = [...cards].flatMap((card): Spot[] => {
        const instance = instances.get(card.dataset.instanceId ?? '')
        const parent = card.firstElementChild
        if (!instance || !parent?.classList.contains('aspect-square')) return []
        return [{ parent, before: null, ...(known.get(instance) ?? look(instance, selecting, hours)) }]
      })
      report.shown = spots.length
      return spots
    }

    const toggle = async ({ id }: Instance) => {
      const groups = instances.get(id)?.group_ids
      if (!groups || working.has(id)) return
      working.add(id)
      try {
        await api.appCommand(EDIT, { instanceId: id, editInstance: { group_ids: groups.includes(FAVORITES) ? groups.filter((group) => group !== FAVORITES) : [...groups, FAVORITES] } })
        api.refreshQuery(LIST)
      } catch (e) {
        api.report(`favorite not changed (${message(e)})`)
      } finally {
        working.delete(id)
      }
    }

    const cards = api.islands<Spot>({
      id: 'library-cards',
      pages: /^\/$/,
      places,
      render(element, { instance, favorite, selecting, time, when }, onUnmount) {
        element.className = 'modranth-library-cards'
        if (when) element.append(el(document, 'span', { class: 'modranth-library-cards-time', text: time ? strings.played({ time, when }) : when }))
        if (time) element.append(el(document, 'span', { class: 'modranth-library-cards-time short', text: time }))
        if (selecting) return
        const label = api.t(favorite ? 'app.library.instance.action.remove-from-favorites' : 'app.library.instance.action.add-to-favorites')
        const star = el(document, 'button', { class: `modranth-library-cards-star${favorite ? ' on' : ''}`, attrs: { type: 'button', 'aria-label': label } }, [icon(document, 18, STAR)])
        star.addEventListener('pointerdown', (event) => event.stopPropagation())
        star.addEventListener('click', (event) => {
          event.stopPropagation()
          void toggle(instance)
        })
        api.tooltip(star, label, onUnmount)
        element.append(star)
      },
    })
    api.onQueryChange(LIST, () => {
      const card = document.activeElement?.matches('.modranth-library-cards-star') ? document.activeElement.closest(CARD) : null
      cards.refresh()
      card?.querySelector<HTMLElement>('.modranth-library-cards-star')?.focus({ preventScroll: true })
    })
    api.onQueryChange(['app-settings'], () => cards.refresh())
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
