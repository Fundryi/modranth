import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { RequestError } from '../../../loader/src/public-api.ts'
import { listed } from '../../../loader/src/texts.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { aboveMessages, addingNow, addProjects, emptyButton, fittingVersions, kindsOf, likeButton } from '../../shared/add.ts'
import { contentPage, loadersFor, toolbarOf, type ContentManager, type Version } from '../../shared/content.ts'
import { isCollection, type Collection } from '../../shared/collections.ts'
import { whyHeld } from '../../shared/gate.ts'
import { CHEVRON_DOWN } from '../../shared/icons.ts'
import { allItems, clashText, loadClashes, type Clash } from '../../shared/needs.ts'
import { button, entryIcon, openWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { collectionId, isProject } from './collection.ts'
import { strings } from './strings.ts'

type Manager = ContentManager & { canAdd?: { value: boolean } }
type State = 'here' | 'ready' | 'notYet' | 'otherLoader' | 'adding' | 'added' | 'notAdded'

interface Line {
  id: string
  name: string
  fit: { type: string; version: Version } | null
  otherLoader: boolean
  run: 'adding' | 'notAdded' | null
  clash: Clash | undefined
  ticked: boolean
  row: HTMLElement
  box: HTMLInputElement
  tag: HTMLElement
}

const SHELVES: Shape[] = [['path', { d: 'm16 6 4 14M12 6v14M8 8v12M4 4v16' }]]
const KIND: Record<State, string> = { here: '', ready: 'good', notYet: 'warn', otherLoader: 'warn', adding: '', added: 'good', notAdded: 'bad' }
const ORDER: State[] = ['here', 'ready']

const report = { lastError: null as string | null }

const place = (state: State): number => (ORDER.includes(state) ? ORDER.indexOf(state) : ORDER.length)

const content: StrategyHooks = {
  ready(api) {
    const page = contentPage(api)

    const show = () => {
      const manager = page.manager() as Manager | null
      const instance = manager?.persistKey
      if (!manager || !instance) return
      const target = manager.target.value
      const types = kindsOf(manager)
      const game = api.componentProvide<Partial<Record<'playing' | 'loading', { value: boolean }>>>('modrinth:InstancePageContext')
      const user = api.user()

      let open = true
      let turn = 0
      let lines: Line[] = []
      let leftOut = 0
      let text = strings.looking
      let retry: (() => void) | null = null
      let step: { name: string; now: number; all: number } | null = null
      let result = ''
      let lastHindrance: string | null = null
      const added = new Set<string>()

      const hindrance = (): string | null => {
        if (manager.canAdd?.value === false) return strings.locked
        if (manager.busy?.value) return strings.installing
        if (game?.playing?.value || game?.loading?.value) return strings.running
        return whyHeld(instance) || (allItems(api, page) ? null : strings.packUnknown)
      }
      const stateOf = (line: Line, here: Set<string | undefined>): State => (added.has(line.id) ? 'added' : (line.run ?? (here.has(line.id) ? 'here' : addingNow(instance)?.project === line.id ? 'adding' : line.fit ? 'ready' : line.otherLoader ? 'otherLoader' : 'notYet')))
      const items = () => allItems(api, page) ?? manager.items.value
      const inInstance = () => new Set(items().map((item) => item.project?.id))
      const canAdd = (state: State) => state === 'ready' || state === 'notAdded'
      const findClashes = async (all: Line[]) => {
        const found = await loadClashes(api, items(), all.flatMap(({ fit }) => (fit?.type === 'mod' ? [fit.version] : [])))
        for (const line of all) {
          line.clash = found.get(line.id)
          if (line.clash?.here.length) line.ticked = false
        }
      }

      const select = el(document, 'select', { class: 'modranth-collection-field', attrs: { 'aria-label': strings.choose } })
      const pick = el(document, 'span', { class: 'modranth-collection-pick' }, [select, icon(document, 16, CHEVRON_DOWN)])
      const input = el(document, 'input', { class: 'modranth-collection-field', attrs: { type: 'text', placeholder: strings.link, 'aria-label': strings.link, spellcheck: 'false', autocomplete: 'off' } })
      const find = el(document, 'button', { class: 'modranth-button', text: strings.show, attrs: { type: 'submit' } })
      const form = el(document, 'form', { class: 'modranth-collection-form' }, [input, find])
      const counts = el(document, 'span', { class: 'modranth-collection-counts', attrs: { role: 'status' } })
      const hint = el(document, 'div')
      const rest = el(document, 'div')
      const empty = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })
      const again = button(strings.again, () => retry?.(), 'small')
      const blank = el(document, 'div', { class: 'modranth-line modranth-collection-blank' }, [empty, again])
      const list = el(document, 'ul', { class: 'modranth-collection-list', attrs: { tabindex: '0', 'aria-label': strings.list } })
      const note = el(document, 'span', { class: 'grow', attrs: { role: 'status' } })

      const draw = () => {
        if (!open) return
        const hindered = (lastHindrance = hindrance())
        const here = inInstance()
        const labels: Record<State, string> = { here: strings.here, ready: strings.ready, notYet: strings.notYet({ version: target.gameVersion }), otherLoader: strings.otherLoader, adding: strings.adding, added: strings.added, notAdded: strings.notAdded }
        const isPicked = (line: Line) => line.ticked && canAdd(stateOf(line, here))
        let possible = 0
        let ticked = 0
        let together = 0
        let withHere = 0
        for (const line of lines) {
          const state = stateOf(line, here)
          const free = canAdd(state)
          const against = lines.filter(({ id }) => line.clash?.coming.includes(id))
          const there = [...(line.clash?.here ?? []), ...against.filter(({ id }) => added.has(id)).map(({ name }) => name)]
          const picked = against.filter(isPicked).map(({ name }) => name)
          const warning = state === 'ready' ? clashText(there, picked) : ''
          if (free) possible++
          if (free && line.ticked) {
            ticked++
            if (picked.length) together++
            if (there.length) withHere++
          }
          line.box.checked = state === 'adding' || (free && line.ticked)
          line.box.disabled = !free || !!step || !!hindered
          line.tag.textContent = warning || labels[state]
          line.tag.className = `modranth-tag ${warning ? 'warn modranth-clash' : KIND[state]}`
        }
        counts.textContent = lines.length ? strings.counts({ all: lines.length, count: possible }) : ''
        rest.textContent = leftOut ? strings.leftOut({ count: leftOut }) : ''
        list.hidden = !lines.length
        blank.hidden = !!lines.length
        empty.textContent = lines.length ? '' : text
        again.hidden = !retry
        select.disabled = input.disabled = find.disabled = !!step
        main.hidden = !possible && !step
        main.disabled = !ticked || !!step || !!hindered
        main.textContent = strings.add({ count: step?.all ?? ticked })
        cancel.textContent = main.hidden ? words.close : words.cancel
        note.textContent = step ? strings.progress(step) : (hindered ?? ([result, together ? strings.clashes({ count: together }) : '', withHere ? strings.clashesHere({ count: withHere }) : ''].filter(Boolean).join(' ') || (possible ? strings.needs : '')))
      }

      const lineFor = (id: string, name: string, url: string | null | undefined, fit: Line['fit'], otherLoader: boolean): Line => {
        const box = el(document, 'input', { class: 'modranth-check', attrs: { type: 'checkbox', id: `modranth-collection-${id}`, 'aria-describedby': `modranth-collection-state-${id}` } })
        const tag = el(document, 'span', { attrs: { id: `modranth-collection-state-${id}` } })
        const row = el(document, 'li', { class: 'modranth-entry' }, [box, entryIcon(url), el(document, 'label', { class: 'grow modranth-strong modranth-cut', text: name, attrs: { for: box.id, title: name } }), tag])
        const line: Line = { id, name, fit, otherLoader, run: null, clash: undefined, ticked: true, row, box, tag }
        box.addEventListener('change', () => {
          line.ticked = box.checked
          draw()
        })
        return line
      }

      const say = (next: string, repeat: (() => void) | null = null) => {
        turn++
        lines = []
        leftOut = 0
        result = ''
        text = next
        retry = repeat
        list.replaceChildren()
        draw()
      }

      const look = async (load: () => unknown) => {
        say(strings.looking)
        const now = turn
        try {
          const collection = await load()
          if (!isCollection(collection)) throw new TypeError('unexpected collection')
          const ids = new Set(collection.projects)
          const projects = (await api.publicApi.getMany<unknown>('/v3/projects', [...ids])).filter(isProject).filter((project) => project.project_types.some((type) => types.includes(type)) && !project.project_types.includes('modpack'))
          const already = inInstance()
          const fits = new Map<string, NonNullable<Line['fit']>>()
          for (const type of types) {
            const wanted = projects.filter((project) => !already.has(project.id) && !fits.has(project.id) && project.project_types.includes(type) && project.game_versions.includes(target.gameVersion)).map((project) => ({ project: project.id, type }))
            for (const [id, version] of await fittingVersions(api, wanted, target)) fits.set(id, { type, version })
          }
          if (!open || now !== turn) return
          const loaders = loadersFor(target.loader)
          const here = inInstance()
          const found = projects
            .map((project) => lineFor(project.id, project.name, project.icon_url, fits.get(project.id) ?? null, project.project_types.every((type) => type === 'mod' || !types.includes(type)) && !project.loaders.some((loader) => loaders.includes(loader))))
            .sort((a, b) => place(stateOf(a, here)) - place(stateOf(b, here)) || a.name.localeCompare(b.name))
          await findClashes(found)
          if (!open || now !== turn) return
          lines = found
          leftOut = ids.size - lines.length
          text = ids.size ? strings.nothing : strings.empty
          list.replaceChildren(...lines.map((line) => line.row))
          list.scrollTop = 0
          draw()
        } catch (e) {
          if (!open || now !== turn) return
          if (e instanceof RequestError && e.status === 404) return say(strings.notFound)
          report.lastError = message(e)
          api.loadFailed('a collection', e)
          say(strings.failed, () => void look(load))
        }
      }

      const add = async () => {
        const here = inInstance()
        const wanted = lines.filter((line) => line.ticked && canAdd(stateOf(line, here)))
        const [first] = wanted
        if (step || hindrance() || !first) return
        const jobs = wanted.flatMap(({ id, fit }) => (fit ? [{ project: id, ...fit }] : []))
        step = { name: first.name, now: 1, all: wanted.length }
        draw()
        const reason = await addProjects(api, instance, jobs, added, {
          stopped: () => !open || !!hindrance(),
          changed(project, state, e) {
            const line = wanted.find(({ id }) => id === project)
            if (!line) return
            line.run = state === 'adding' ? 'adding' : state === 'failed' ? 'notAdded' : null
            line.tag.title = state === 'failed' ? message(e) : ''
            if (state === 'failed') report.lastError = message(e)
            if (state === 'adding') step = { name: line.name, now: wanted.indexOf(line) + 1, all: wanted.length }
            draw()
            if (state === 'adding') line.row.scrollIntoView({ block: 'nearest' })
          },
        })
        step = null
        if (!open) return
        const count = wanted.filter((line) => added.has(line.id)).length
        const names = wanted.filter((line) => line.run === 'notAdded').map((line) => line.name)
        const done = names.length ? strings.doneExcept({ count, names: listed(names) }) : strings.done({ count })
        result = reason && !count ? reason : `${done} ${reason}`.trim()
        draw()
        if (!app.element.contains(document.activeElement)) (main.hidden || main.disabled ? cancel : main).focus({ preventScroll: true })
      }

      const app = aboveMessages(
        openWindow(api, {
          title: strings.title,
          onClose() {
            open = false
            stop()
          },
        }),
      )
      const cancel = button(words.cancel, app.close)
      const main = button('', () => void add(), 'main')
      const stop = api.onDomChange(() => {
        if (hindrance() === lastHindrance) return
        const isPackNew = lastHindrance === strings.packUnknown
        draw()
        if (isPackNew) void findClashes(lines).then(draw)
      })

      const paste = () => {
        form.hidden = false
        say(strings.pasteFirst)
        input.focus()
      }
      form.addEventListener('submit', (event) => {
        event.preventDefault()
        const id = collectionId(input.value)
        if (id) void look(() => api.publicApi.get(`/v3/collection/${id}`))
        else say(strings.notALink)
      })

      const offer = (own: Collection[]) => {
        select.replaceChildren(...own.map(({ id, name }) => el(document, 'option', { text: name, attrs: { value: id } })), el(document, 'option', { text: strings.pasteLink, attrs: { value: '' } }))
        const choose = () => {
          const collection = own.find(({ id }) => id === select.value)
          if (!collection) return paste()
          form.hidden = true
          void look(() => collection)
        }
        select.addEventListener('change', choose)
        pick.hidden = false
        choose()
      }
      const start = async (id: string) => {
        try {
          const answer = await api.callClient<unknown>('users_v2', 'getCollections', id)
          if (!Array.isArray(answer) || !answer.every(isCollection)) throw new TypeError('unexpected collections')
          if (!open) return
          if (answer.length) return offer(answer)
          hint.textContent = strings.noneYet
        } catch (e) {
          if (!open) return
          report.lastError = message(e)
          api.loadFailed('your collections', e)
          hint.textContent = strings.ownFailed
        }
        paste()
      }

      app.body.classList.add('modranth-collection-body')
      app.body.append(el(document, 'div', { class: 'modranth-collection-head' }, [el(document, 'div', { class: 'modranth-line' }, [pick, form, counts]), hint, rest]), blank, list)
      app.footer.append(note, cancel, main)
      void addingNow(instance)?.done.then((ids) => {
        for (const id of ids) added.add(id)
        draw()
      })
      pick.hidden = true
      form.hidden = true
      if (user) {
        draw()
        void start(user.id)
      } else {
        hint.textContent = strings.signIn
        paste()
      }
    }

    const menuEntry = () => {
      const table = page.manager()?.target.value.kind === 'instance' ? page.table() : null
      const trigger = table && toolbarOf(table)?.querySelector('button[aria-haspopup=menu][aria-expanded=true]')
      const panel = trigger && document.getElementById(trigger.getAttribute('aria-controls') ?? '')
      const model = panel?.querySelector<HTMLElement>('[data-anchored-scroll-region] [role=menuitem]')
      return model?.parentElement?.parentElement ? { panel, model, around: model.parentElement, parent: model.parentElement.parentElement } : null
    }
    api.island({
      id: 'add-collection-menu',
      place() {
        const found = menuEntry()
        return found ? { parent: found.parent } : null
      },
      render(element) {
        const found = menuEntry()
        if (!found) return
        element.className = found.around.className
        element.append(
          likeButton(found.model, SHELVES, strings.title, () => {
            found.panel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
            api.after(0, show)
          }),
        )
      },
    })
    emptyButton(api, page, 'add-collection', { label: () => strings.title, shapes: SHELVES, changes: true, shown: () => true, onClick: show })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
