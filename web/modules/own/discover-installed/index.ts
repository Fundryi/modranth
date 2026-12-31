import type { Marks, ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { changeMods, NotNow } from '../../shared/add.ts'
import type { Item } from '../../shared/content.ts'
import { loadNeeds, type Needs } from '../../shared/needs.ts'
import { projectTitle } from '../../shared/project-title.ts'
import { button, useStyles } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { idle, readInstalled, type ContentFile, type Installed, type Instance } from './installed.ts'
import { strings } from './strings.ts'

interface Page {
  instance: string
  path: string
  project: string | null
}

interface Spot {
  parent: Element
  before: Node | null
  key: string
  hide: Element | null
  name: string
  large: boolean
  marks?: Marks
}

interface Content {
  contentItems: Item[] | null
  modpack: unknown
}

const READ = 'plugin:instance|instance_get_projects'
const TOGGLE = 'plugin:instance|instance_toggle_disable_project'
const REMOVE = 'plugin:instance|instance_remove_project'
const INSTALLED = '.project-card-container .button-group>button[aria-hidden="true"]'
const SURE_MS = 5000

const report = { shown: 0, reads: 0 }

function readPage(api: ReadyApi): Page | null {
  const { path, params, query } = api.route()
  const project = path.startsWith('/project/') ? (params.id ?? null) : null
  if (!project && !path.startsWith('/browse/')) return null
  return typeof query.i === 'string' && query.i && !query.sid && query.from !== 'worlds' ? { instance: query.i, path, project } : null
}

const content: StrategyHooks = {
  ready(api) {
    let page: Page | null = null
    let project: { id: string; name: string } | null = null
    let installed: Map<string, Installed> | null = null
    let turn = 0
    let needs: { of: Item[]; loaded: Promise<Needs> } | null = null
    const gone = new Set<string>()
    const asked = new Set<string>()
    const working = new Set<string>()
    const failed = new Map<string, string>()
    const draws = new Set<() => void>()

    const instanceOf = (id: string) => {
      const all = api.contentQuery<Instance[]>(['instances', 'list'])
      return Array.isArray(all) ? all.find((instance) => instance.id === id) : undefined
    }
    const contentOf = (id: string) => api.contentQuery<Content>(['instances', 'content', id])

    const draw = () => {
      for (const fn of draws) fn()
      buttons.refresh()
    }
    const read = async (id: string): Promise<Map<string, Installed> | null> => {
      const mine = ++turn
      report.reads++
      const files = await api.appCommand<Record<string, ContentFile>>(READ, { instanceId: id })
      const instance = instanceOf(id)
      const found = instance ? readInstalled(files, instance, contentOf(id)?.contentItems ?? null) : null
      if (mine === turn && page?.instance === id) {
        installed = found
        for (const back of gone) if (found?.has(back)) gone.delete(back)
        draw()
      }
      return found
    }

    const cards = (): Spot[] => {
      const found = [...document.querySelectorAll(INSTALLED)].flatMap((part): Spot[] => {
        const group = part.parentElement
        const card = part.closest('.project-card-container')
        const id = card?.parentElement?.querySelector(':scope>a[href*="/project/"]')?.getAttribute('href')?.match(/\/project\/([^/?#]+)/)?.[1]
        const name = card?.querySelector('.project-card-title')?.textContent?.trim()
        return id && name && group?.parentElement ? [{ parent: group.parentElement, before: group.nextSibling, key: id, hide: group, name, large: false }] : []
      })
      for (const set of [gone, asked]) for (const id of set) if (!found.some(({ key }) => key === id)) set.delete(id)
      return found
    }
    const header = (): Spot[] => {
      if (!project || !projectTitle(project.name)) return []
      const label = api.t('app.project.install-button.switch-version')
      const change = [...document.querySelectorAll('.app-viewport .flex-wrap.items-center.gap-2>button')].find((found) => found.textContent?.trim() === label)
      const beside = change?.parentElement?.previousElementSibling
      return change?.parentElement ? [{ ...(beside && { marks: { 'data-modranth-beside-installed': beside } }), parent: change.parentElement, before: change.nextSibling, key: project.id, hide: gone.has(project.id) ? change : null, name: project.name, large: true }] : []
    }
    const spots = (): Spot[] => {
      const instance = page && installed ? instanceOf(page.instance) : undefined
      if (!page || !instance || !idle(instance)) return []
      const found = page.project ? header() : cards()
      const unknown = found.filter(({ key }) => !installed?.has(key) && !gone.has(key) && !asked.has(key))
      for (const { key } of unknown) asked.add(key)
      if (unknown.length) read(page.instance).catch((e: unknown) => api.loadFailed('installed projects', e))
      return found.filter(({ key }) => installed?.get(key)?.free || gone.has(key))
    }

    const change = async (id: string, act: 'on' | 'off' | 'remove') => {
      const instance = page?.instance
      if (!instance || working.has(id)) return
      working.add(id)
      failed.delete(id)
      draw()
      try {
        const now = (await read(instance))?.get(id)
        if (!now?.free) return
        const file = { instanceId: instance, projectPath: now.path }
        let path = now.path
        if (act === 'remove') await changeMods(api, instance, () => api.appCommand(REMOVE, file), id, true)
        else if (now.enabled !== (act === 'on')) path = await changeMods(api, instance, () => api.appCommand<string>(TOGGLE, { ...file, desiredEnabled: act === 'on' }), id, true)
        turn++
        if (page?.instance !== instance) return
        if (act === 'remove') {
          installed?.delete(id)
          gone.add(id)
        } else installed?.set(id, { ...now, path, enabled: act === 'on' })
      } catch (e) {
        if (e instanceof NotNow) return void failed.set(id, e.message)
        failed.set(id, strings.failed)
        const state = instanceOf(instance)
        if (!state || idle(state)) api.report(`project not ${act === 'remove' ? 'removed' : `turned ${act}`} (${message(e)})`)
      } finally {
        working.delete(id)
        api.refreshQuery(['instances', 'content', instance])
        api.refreshQuery(['instances', 'summary', instance, 'installed-project-ids', 'content'])
        draw()
      }
    }

    const countNeeds = async (id: string): Promise<number> => {
      const known = page && contentOf(page.instance)
      const pack = page && known?.modpack ? api.contentQuery<Item[]>(['linkedModpackContent', page.instance]) : []
      if (!known?.contentItems || !Array.isArray(pack)) return 0
      if (needs?.of !== known.contentItems) needs = { of: known.contentItems, loaded: loadNeeds(api, [...new Map([...pack, ...known.contentItems].map((item) => [item.file_path ?? item.file_name, item])).values()]) }
      try {
        const { items, needs: wanted, has } = await needs.loaded
        const running = items.filter((item) => item.project && item.project.id !== id && installed?.get(item.project.id)?.enabled)
        const self = items.find((item) => item.project?.id === id)
        const onlyHere = (other: string) => (self ? has(self, other) : other === id) && !running.some((item) => has(item, other))
        return running.filter((item) => wanted.get(item.version?.id ?? '')?.some((need) => need.type === 'required' && onlyHere(need.project))).length
      } catch (e) {
        needs = null
        api.loadFailed('what the mods need', e)
        return 0
      }
    }

    useStyles(api)
    let current: Spot[] = []
    const buttons = api.islands<Spot>({
      id: 'discover-installed',
      places() {
        current = []
        current = spots()
        report.shown = current.length
        return current
      },
      render(element, { key: id, name, large }, onUnmount) {
        let sure = false
        let needed = 0
        let cancel = () => {}
        const note = el(document, 'span', { class: 'modranth-discover-installed-note', attrs: { role: 'status' } })
        const toggle = button('', () => void change(id, installed?.get(id)?.enabled ? 'off' : 'on'))
        const remove = button('', () => {})
        const show = () => {
          const removed = gone.has(id)
          const on = !!installed?.get(id)?.enabled
          const why = sure && needed ? strings.needed({ count: needed }) : ''
          const text = removed ? strings.removed : (failed.get(id) ?? why)
          if (note.textContent !== text) note.textContent = text
          note.hidden = !text
          note.classList.toggle('warn', !removed)
          toggle.hidden = removed || sure
          toggle.textContent = on ? words.turnOff : words.turnOn
          toggle.setAttribute('aria-label', (on ? strings.turnOffProject : strings.turnOnProject)({ project: name }))
          remove.hidden = removed
          remove.textContent = sure ? strings.sure : strings.remove
          remove.setAttribute('aria-label', sure ? `${strings.sureProject({ project: name })} ${why}`.trim() : strings.removeProject({ project: name }))
          remove.classList.toggle('sure', sure)
          for (const part of [toggle, remove]) part.setAttribute('aria-disabled', String(working.has(id)))
        }
        const ask = (on: boolean) => {
          cancel()
          sure = on
          cancel = on ? api.after(SURE_MS, () => ask(false)) : () => {}
          show()
        }
        remove.addEventListener('click', (event) => {
          if (working.has(id) || (sure && event.detail > 1)) return
          failed.delete(id)
          if (sure) {
            ask(false)
            void change(id, 'remove')
            return
          }
          needed = 0
          ask(true)
          void countNeeds(id).then((count) => {
            needed = count
            if (sure && count) ask(true)
          })
        })
        element.className = `modranth-discover-installed${large ? ' large' : ''}`
        element.addEventListener('click', (event) => event.stopPropagation())
        element.append(note, toggle, remove)
        draws.add(show)
        onUnmount(() => {
          draws.delete(show)
          cancel()
        })
        show()
      },
    })
    api.markHidden(() => current.flatMap(({ hide }) => hide ?? []), 'discover-installed')

    const findProject = async (at: Page) => {
      if (!at.project || project) return
      const { id, name } = await api.publicApi.get<{ id: string; name: string }>(`/v3/project/${encodeURIComponent(at.project)}`)
      if (page !== at) return
      project = { id, name }
      draw()
    }
    const arrive = () => {
      const next = readPage(api)
      const before = page
      const sameInstance = !!next && next.instance === before?.instance
      if (sameInstance && next.path === before?.path) return
      page = next
      if (!sameInstance) {
        installed = null
        needs = null
        failed.clear()
      }
      if (!sameInstance || next.project !== before?.project) {
        project = null
        gone.clear()
        asked.clear()
      }
      if (!next) return
      Promise.all([read(next.instance), findProject(next)])
        .catch((e: unknown) => api.loadFailed('installed projects', e))
    }
    api.onRoute(arrive)
    arrive()
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
