import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage } from '../../shared/content.ts'
import { allItems } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, cross, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { BACK_MS, createKeeper, report } from './keeper.ts'
import { compare, countOf, isOptions, linesOf, type Difference } from './lines.ts'
import { ownerOf, type Named } from './owner.ts'
import { strings } from './strings.ts'
import type { Disk, Entry, Version } from './versions.ts'

interface Shown {
  file: Version
  owner: Named
  differences: Difference[]
  isGone: boolean
  isUnread: boolean
  version: string | null
}

interface InstancePage {
  linkedProject?: { value?: { name?: string } | null }
}

const MOST_LINES = 200
const MOST_WIDE = 400

const pageOf = (api: ReadyApi) => api.componentProvide<InstancePage>('modrinth:InstancePageContext')

const howOf = ({ how, version }: Entry, pack = '') => ({ how: how === 'update' && !version ? 'unnamed' : how, version: `${pack} ${version ?? ''}`.trim() })

function comparison(differences: Difference[], none: string): HTMLElement {
  let room = MOST_LINES
  let hidden = 0
  const cells: HTMLElement[] = []
  for (const { under, mine, now } of differences) {
    const size = Math.max(mine.length, now.length)
    const shown = Math.min(size, room)
    room -= shown
    hidden += size - shown
    if (!shown) continue
    const indent = Math.min(...[...mine.slice(0, shown), ...now.slice(0, shown)].map((line) => line.length - line.trimStart().length))
    const side = (lines: string[], instead: string) => (lines.length ? el(document, 'div', { class: 'modranth-keep-side', text: lines.slice(0, shown).map((line) => line.slice(indent, indent + MOST_WIDE)).join('\n') }) : el(document, 'div', { class: 'modranth-keep-side none', text: instead }))
    if (under) cells.push(el(document, 'p', { class: 'modranth-keep-under', text: under }))
    cells.push(side(mine, strings.nothingHere), side(now, none))
  }
  if (hidden) cells.push(el(document, 'p', { class: 'modranth-keep-under', text: strings.cut({ count: hidden }) }))
  return el(document, 'div', { class: 'modranth-keep-columns', attrs: { tabindex: '0' } }, [el(document, 'b', { text: strings.yours }), el(document, 'b', { text: strings.now }), ...cells])
}

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('The page cannot reach the program of Modranth in this start of the app.')
    const left = new Set<string>()
    let dialog: AppWindow | null = null
    let isBusy = false
    let working: string | null = null
    let note: { id: string; text: string } | null = null
    let refresh = () => {}

    const keeper = createKeeper(api, (id) => {
      if (note?.id === id) note = null
      if (working !== id) refresh()
    })
    const page = contentPage(api, {
      arrive(manager) {
        if (manager.target.value.kind === 'instance' && manager.persistKey) keeper.arrive(manager.persistKey)
      },
      leave() {
        note = null
        dialog?.close()
      },
    })
    const here = (): string => {
      const manager = page.manager()
      return (manager?.target.value.kind === 'instance' && manager.persistKey) || ''
    }
    const failed = (id: string) => (e: unknown) => {
      report.lastError = String(e)
      note = { id, text: strings.failed }
      refresh()
    }
    api.onRoute(({ path }) => {
      for (const id of left) {
        if (path.includes(id) || path.includes(encodeURIComponent(id))) continue
        left.delete(id)
        keeper.left(id).catch(failed(id))
      }
    })
    const letGo = (id: string, entry: Entry) => {
      left.add(id)
      keeper.leave(id, entry)
    }

    const rowsOf = (found: Version[], disk: Disk): Shown[] => {
      const items = allItems(api, page) ?? page.items()
      const seen = new Set<string>()
      const files = new Map<string, Shown[]>()
      for (const file of [...found].sort((a, b) => b.at - a.at)) {
        const { path } = file
        const now = disk[path]
        const mine = linesOf(path, file.mine)
        const key = [path, ...mine].join('\n')
        if (seen.has(key)) continue
        seen.add(key)
        const newer = files.get(path) ?? []
        const owner = newer[0]?.owner ?? (isOptions(path) ? { title: strings.gameOptions, icon: null } : ownerOf(path, items))
        files.set(path, [...newer, { file, owner, differences: compare(mine, typeof now === 'string' ? linesOf(path, now) : []), isGone: now === null, isUnread: now === undefined, version: newer.length ? strings.older : null }])
      }
      const place = ([one]: Shown[]) => (one?.isGone || one?.isUnread ? 2 : one?.file.alsoInPack ? 1 : 0)
      const nameOf = ([one]: Shown[]) => `${one?.owner.title}\n${one?.file.path}`
      for (const [first, second] of files.values()) if (first && second) first.version = strings.newer
      return [...files.values()].sort((a, b) => place(a) - place(b) || nameOf(a).localeCompare(nameOf(b))).flat()
    }

    const write = async (id: string, change: () => Promise<string>): Promise<string> => {
      isBusy = true
      working = id
      note = null
      refresh()
      const why = await change().catch((e: unknown) => {
        failed(id)(e)
        return strings.failed
      })
      isBusy = false
      working = null
      refresh()
      return why
    }
    const show = async (id: string) => {
      if (isBusy) return
      isBusy = true
      const found = await keeper.open(id).catch(failed(id))
      isBusy = false
      const entry = keeper.entry(id)
      if (here() !== id || !found) return
      const { files, now, isShared } = found
      if (entry && files.length) return open(id, entry, rowsOf(files, now), new Set(files.filter(({ isYours }) => isYours).map(({ path }) => path)), isShared)
      note = { id, text: strings.same }
      refresh()
    }
    const open = (id: string, entry: Entry, all: Shown[], changed: Set<string>, isShared: boolean) => {
      const yours = all.filter(({ file }) => changed.has(file.path))
      const others = all.filter(({ file }) => !changed.has(file.path))
      const chosen = new Set(yours.filter(({ file, isGone, isUnread, version }) => file.isYours && !file.alsoInPack && !isGone && !isUnread && version !== strings.older).map(({ file }) => file))
      const boxes = new Map<Version, HTMLInputElement>()
      const view = openWindow(api, {
        title: strings.title,
        onClose() {
          dialog = null
        },
      })
      dialog = view
      view.footer.setAttribute('aria-live', 'polite')

      const drawFooter = (text = '') => {
        const keepNew = button(strings.keepNew, () => {
          view.close()
          if (keeper.entry(id) === entry) letGo(id, entry)
        })
        const main = button(strings.takeBack({ count: chosen.size }), () => void run(), 'main')
        main.disabled = isBusy || !chosen.size
        keepNew.disabled = isBusy
        view.footer.replaceChildren(el(document, 'span', { class: 'grow modranth-keep-say', text }), keepNew, main)
      }
      const run = async () => {
        if (isBusy) return
        const setBoxes = (isOff: boolean) => {
          for (const box of view.body.querySelectorAll('input')) box.disabled = isOff
        }
        const done = write(id, () => keeper.takeBack(id, entry, [...chosen]))
        setBoxes(true)
        drawFooter(strings.working)
        const why = await done
        if (why && keeper.entry(id) === entry) {
          setBoxes(false)
          return drawFooter(why)
        }
        view.close()
        if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-modranth-island=keep-settings-notice] button')?.focus({ preventScroll: true })
      }
      const rowOf = ({ file, owner, differences, isGone, isUnread, version }: Shown): HTMLElement[] => {
        const also = [...(version ? [version] : []), ...(file.alsoInPack && !isGone && !isUnread ? [strings.alsoInPack] : [])]
        const { path } = file
        const box = el(document, 'input', { class: 'modranth-check', attrs: { type: 'checkbox' } })
        box.checked = chosen.has(file)
        boxes.set(file, box)
        box.addEventListener('change', () => {
          for (const [other, its] of boxes) {
            if (other.path !== path) continue
            its.checked = other === file && box.checked
            if (its.checked) chosen.add(other)
            else chosen.delete(other)
          }
          drawFooter()
        })
        const under = el(document, 'div', { class: 'modranth-keep-compare' })
        const toggle = button('', () => name(!under.hidden), 'small')
        const name = (isHidden: boolean) => {
          under.hidden = isHidden
          if (!isHidden && !under.childElementCount) under.append(comparison(differences, isUnread ? strings.unread : isGone ? strings.noFile : strings.nothingHere))
          toggle.textContent = isHidden ? strings.compare : strings.hide
          toggle.setAttribute('aria-expanded', String(!isHidden))
          toggle.setAttribute('aria-label', (isHidden ? strings.compareFile : strings.hideFile)({ path }))
        }
        name(true)
        return [
          el(document, 'div', { class: 'modranth-entry modranth-keep-entry' }, [
            el(document, 'label', { class: 'grow' }, [
              box,
              entryIcon(owner.icon),
              el(document, 'span', { class: 'modranth-keep-names' }, [el(document, 'span', { class: 'modranth-strong modranth-cut', text: owner.title }), el(document, 'span', { class: 'modranth-keep-path', text: path })]),
            ]),
            el(document, 'span', { class: 'modranth-status' }, [isUnread ? strings.unread : isGone ? strings.removed : strings.differ({ count: countOf(differences) }), ...also.map((text) => el(document, 'span', { class: 'modranth-keep-also', text }))]),
            toggle,
          ]),
          under,
        ]
      }
      const more = el(document, 'button', {
        class: 'modranth-keep-more',
        text: strings.more({ count: others.length }),
        attrs: { type: 'button' },
        onClick() {
          const rows = others.flatMap(rowOf)
          more.replaceWith(...rows)
          rows[0]?.querySelector('input')?.focus()
        },
      })
      const notes = [strings.intro(howOf(entry, pageOf(api)?.linkedProject?.value?.name)), ...(yours.length ? [] : [strings.unsure]), ...(entry.isPartial ? [strings.partial] : []), ...(isShared ? [strings.shared] : [])]
      view.body.append(el(document, 'p', { class: 'modranth-keep-intro', text: notes.join(' ') }), ...(yours.length ? yours : others).flatMap(rowOf), ...(yours.length && others.length ? [more] : []))
      drawFooter()
    }

    const isTold = (entry: Entry | null): entry is Entry => {
      if (!entry) return false
      const { state, yours, maybe, back, failed, unsure, isPartial, at } = entry
      return state === 'leaving' || isPartial || failed.length + unsure.length + yours + maybe > 0 || (back > 0 && Date.now() - at < BACK_MS)
    }
    const line = notice(api, page, 'keep-settings', {
      shown: () => isTold(keeper.entry(here())) || note?.id === here(),
      key: () => JSON.stringify([keeper.entry(here()), note, working]),
      render(element, onUnmount) {
        const id = here()
        const own = keeper.entry(id)
        const entry = isTold(own) ? own : null
        const isWorking = working === id
        const label = entry?.state === 'ready' && entry.yours + entry.maybe ? strings.keepNew : words.close
        const bold = (count: number) => el(document, 'b', { text: strings.files({ count }) })
        const told = (): Array<string | HTMLElement> => {
          if (!entry) return []
          const { state, yours, maybe, back } = entry
          if (state === 'leaving') return [strings.stays]
          if (state === 'back') return back ? strings.areBack.parts({ count: back, files: bold(back) }) : []
          if (!yours && !maybe) return [strings.missed(howOf(entry))]
          return (yours ? strings.replacedYours : strings.replaced).parts({ ...howOf(entry), files: bold(yours || maybe) })
        }
        const texts = told()
        const mine = note?.id === id ? note.text : null
        const { failed: missed = [], unsure = [] } = entry ?? {}
        const notes = [...(missed.length ? [strings.notWritten({ files: missed.join(', ') })] : []), ...(unsure.length ? [strings.notChecked({ files: unsure.join(', ') })] : []), ...(entry?.state === 'back' && entry.isPartial ? [strings.missed(howOf(entry))] : []), ...(mine ? [mine] : [])]
        const canChoose = label === strings.keepNew
        const again = button(isWorking ? strings.undoing : strings.undo, () => {
          if (isBusy) return
          if (entry?.state !== 'leaving') {
            if (!entry) return
            void write(id, () => keeper.undo(id, entry)).then((why) => {
              if (!why) return
              note = { id, text: why }
              refresh()
            })
            return
          }
          left.delete(id)
          keeper.stay(id)
        }, 'small')
        const showAll = button(strings.show, () => void show(id), 'small')
        const end = cross(label, () => {
          note = null
          if (!entry) refresh()
          else if (canChoose) letGo(id, entry)
          else (entry.state === 'leaving' ? keeper.left(id) : keeper.close(id)).catch(failed(id))
        })
        again.disabled = showAll.disabled = end.disabled = isWorking
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: `modranth-dot${canChoose || entry?.state === 'ready' || missed.length + unsure.length || (mine && mine !== strings.same) ? '' : ' good'}` }),
            el(document, 'span', { class: 'grow', attrs: { role: 'status' } }, [...texts, ...notes.map((text, i) => (i || texts.length ? ` ${text}` : text))]),
            ...(canChoose ? [showAll] : entry && entry.state !== 'ready' ? [again] : []),
            end,
          ]),
        )
        api.tooltip(end, label, onUnmount)
      },
    })
    refresh = line.refresh
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
