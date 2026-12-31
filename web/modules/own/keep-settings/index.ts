import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentPage } from '../../shared/content.ts'
import { allItems } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, cross, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { createKeeper, report } from './keeper.ts'
import { readKept, writeKept, type Entry, type KeptFile } from './kept.ts'
import { compare, countOf, linesOf, type Difference } from './lines.ts'
import { closeFiles, diskOf, entryAfter, move, oldestFirst, OPTIONS, reasonOf } from './moves.ts'
import { ownerOf, type Named } from './owner.ts'
import { strings } from './strings.ts'

interface Shown {
  file: KeptFile
  owner: Named
  differences: Difference[]
  isGone: boolean
  isUnread: boolean
  key: string
  version: string | null
}

interface InstancePage {
  playing?: { value?: unknown }
  loading?: { value?: unknown }
  stopping?: { value?: unknown }
  linkedProject?: { value?: { name?: string } | null }
}

const MOST_LINES = 200
const MOST_WIDE = 400
const BACK_DAYS = 7

const pageOf = (api: ReadyApi) => api.componentProvide<InstancePage>('modrinth:InstancePageContext')

const howOf = ({ how, version }: Entry, pack = '') => ({ how: how === 'update' && !version ? 'unnamed' : how, version: `${pack} ${version ?? ''}`.trim() })

const inTheWay = (api: ReadyApi, page: ContentPage): string | null => {
  const here = pageOf(api)
  if (!here?.playing || !here.loading || !here.stopping) return strings.unknown
  if (here.playing.value || here.loading.value || here.stopping.value) return strings.playing
  return page.manager()?.busy?.value ? strings.busy : null
}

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
    const indent = Math.min(...[...mine, ...now].map((line) => line.length - line.trimStart().length))
    const side = (lines: string[], instead: string) => (lines.length ? el(document, 'div', { class: 'modranth-keep-side', text: lines.slice(0, shown).map((line) => line.slice(indent, indent + MOST_WIDE)).join('\n') }) : el(document, 'div', { class: 'modranth-keep-side none', text: instead }))
    if (under) cells.push(el(document, 'p', { class: 'modranth-keep-under', text: under }))
    cells.push(side(mine, strings.nothingHere), side(now, none))
  }
  if (hidden) cells.push(el(document, 'p', { class: 'modranth-keep-under', text: strings.cut({ count: hidden }) }))
  return el(document, 'div', { class: 'modranth-keep-columns', attrs: { tabindex: '0' } }, [el(document, 'b', { text: strings.yours }), el(document, 'b', { text: strings.now }), ...cells])
}

const content: StrategyHooks = {
  ready(api) {
    const left = new Set<string>()
    let dialog: AppWindow | null = null
    let isWorking = false
    let isOpening = false
    let isSettled = false
    let problem: string | null = null
    let refresh = () => {}

    const keeper = createKeeper(api, () => refresh())
    const page = contentPage(api, {
      arrive(manager) {
        if (manager.target.value.kind === 'instance' && manager.persistKey) keeper.arrive(manager.persistKey)
      },
      leave() {
        problem = null
        isSettled = false
        dialog?.close()
      },
    })
    const here = (): string => {
      const manager = page.manager()
      return (manager?.target.value.kind === 'instance' && manager.persistKey) || ''
    }
    const letGo = (id: string, entry: Entry) => {
      left.add(id)
      keeper.set(id, { ...entry, state: 'leaving' })
    }
    api.onRoute(({ path }) => {
      for (const id of left) {
        if (path.includes(id) || path.includes(encodeURIComponent(id))) continue
        left.delete(id)
        if (keeper.entry(id)?.state === 'leaving') keeper.forget(id)
      }
    })

    const look = async (id: string, files: KeptFile[]): Promise<Shown[]> => {
      const items = allItems(api, page) ?? page.items()
      const disk = diskOf(api, id)
      const all = await Promise.all(
        oldestFirst(files).map(async (file): Promise<Shown[]> => {
          if (file.waits) return []
          const now = await disk.read(file.path).catch(() => undefined)
          const mine = linesOf(file.path, file.mine)
          const differences = compare(mine, now ? linesOf(file.path, now) : [])
          if (now && !differences.length) return []
          const owner = file.path === OPTIONS ? { title: strings.gameOptions, icon: null } : ownerOf(file.path, items)
          return [{ file, owner, differences, isGone: now === null, isUnread: now === undefined, key: [file.path, ...mine].join('\n'), version: null }]
        }),
      )
      const versions = new Map<string, Shown>()
      for (const one of all.flat()) {
        versions.delete(one.key)
        versions.set(one.key, one)
      }
      const shown = [...versions.values()].reverse()
      for (const one of shown) {
        const same = shown.filter(({ file }) => file.path === one.file.path)
        if (same.length > 1) one.version = same[0] === one ? strings.newer : strings.older
      }
      const place = ({ file, isGone, isUnread }: Shown) => (isGone || isUnread ? 2 : file.alsoInPack ? 1 : 0)
      return shown.sort((a, b) => place(a) - place(b) || a.owner.title.localeCompare(b.owner.title) || a.file.path.localeCompare(b.file.path))
    }

    const work = async (id: string, isBack: boolean, choose: () => Promise<{ files: KeptFile[]; chosen: KeptFile[] }>) => {
      const entry = keeper.entry(id)
      if (!entry || isWorking) return
      const mine: Entry = { ...entry, writing: isBack ? 'back' : 'undo' }
      isWorking = true
      problem = null
      keeper.set(id, mine)
      try {
        const { files, chosen } = await choose()
        const save = async () => {
          if (keeper.entry(id) !== mine) throw new Error('the entry was changed in between')
          await writeKept(id, files)
        }
        const failed = (path: string, e: unknown) => {
          report.lastError = `${path}: ${reasonOf(e)}`
        }
        const tried = await move(api, diskOf(api, id), files, chosen, isBack, { save, stop: () => inTheWay(api, page), failed })
        if (keeper.entry(id) === mine) keeper.set(id, entryAfter(mine, files, tried, isBack))
      } catch (e) {
        report.lastError = reasonOf(e)
        api.report(`settings files not ${isBack ? 'taken back' : 'undone'} (${report.lastError})`)
        problem = strings.failed
      }
      isWorking = false
      refresh()
    }
    const undo = (id: string) =>
      work(id, false, async () => {
        const files = await readKept(id)
        return { files, chosen: files.filter(({ place }) => place) }
      })
    const closeLine = async (id: string, entry: Entry, isSame: boolean) => {
      if (entry.state === 'leaving') return keeper.forget(id)
      const kept = await readKept(id)
      const { files, isNews } = isSame ? { files: kept.filter(({ waits }) => waits), isNews: false } : await closeFiles(api, diskOf(api, id), kept)
      if (keeper.entry(id) !== entry) return
      if (!files.length) return keeper.forget(id)
      await writeKept(id, files)
      const next = entryAfter(entry, files, [], true)
      keeper.set(id, isNews ? next : { ...next, state: 'ready', unsure: [] })
    }

    const show = async () => {
      const id = here()
      const entry = keeper.entry(id)
      if (!entry || isOpening) return
      isOpening = true
      const files = await readKept(id).catch((e: unknown) => {
        report.lastError = reasonOf(e)
        return []
      })
      const { isNews } = await closeFiles(api, diskOf(api, id), files)
      const all = files.length ? await look(id, files) : null
      isOpening = false
      if (here() !== id || keeper.entry(id) !== entry) return
      if (isNews) {
        await writeKept(id, files)
        return keeper.set(id, entryAfter(entry, files, [], true))
      }
      if (all?.length) return open(id, entry, files, all)
      isSettled = !!all
      problem = all ? null : strings.failed
      refresh()
    }
    const open = (id: string, entry: Entry, files: KeptFile[], all: Shown[]) => {
      const yours = all.filter(({ file }) => file.isYours)
      const others = all.filter(({ file }) => !file.isYours)
      const chosen = new Set(yours.filter(({ file, isGone, isUnread, version }) => !file.alsoInPack && !isGone && !isUnread && version !== strings.older).map(({ file }) => file))
      const boxes = new Map<KeptFile, HTMLInputElement>()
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
        main.disabled = isWorking || !chosen.size
        keepNew.disabled = isWorking
        view.footer.replaceChildren(el(document, 'span', { class: 'grow modranth-keep-say', text }), keepNew, main)
      }
      const run = async () => {
        if (keeper.entry(id) !== entry) return view.close()
        const reason = inTheWay(api, page)
        if (reason) return drawFooter(reason)
        const done = work(id, true, async () => ({ files, chosen: [...chosen] }))
        for (const box of view.body.querySelectorAll('input')) box.disabled = true
        drawFooter(strings.working)
        await done
        view.close()
        if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-modranth-island=keep-settings-notice] button')?.focus({ preventScroll: true })
      }
      const rowOf = ({ file, owner, differences, isGone, isUnread, version }: Shown): HTMLElement[] => {
        const also = version ?? (file.alsoInPack && !isGone && !isUnread ? strings.alsoInPack : null)
        const { path } = file
        const box = el(document, 'input', { attrs: { type: 'checkbox' } })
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
            el(document, 'span', { class: 'modranth-status' }, [isUnread ? strings.unread : isGone ? strings.removed : strings.differ({ count: countOf(differences) }), ...(also ? [el(document, 'span', { class: 'modranth-keep-also', text: also })] : [])]),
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
      const notes = [strings.intro(howOf(entry, pageOf(api)?.linkedProject?.value?.name)), ...(yours.length ? [] : [strings.unsure]), ...(entry.isPartial ? [strings.partial] : [])]
      view.body.append(el(document, 'p', { class: 'modranth-keep-intro', text: notes.join(' ') }), ...(yours.length ? yours : others).flatMap(rowOf), ...(yours.length && others.length ? [more] : []))
      drawFooter()
    }

    const line = notice(api, page, 'keep-settings', {
      shown() {
        const entry = keeper.entry(here())
        if (!entry) return false
        if (entry.state === 'back') return entry.failed.length + entry.unsure.length + entry.yours + entry.maybe > 0 || Date.now() - entry.at < BACK_DAYS * 86400e3
        return entry.state === 'leaving' || entry.yours + entry.maybe > 0 || (entry.isPartial && !entry.waits)
      },
      key: () => JSON.stringify([keeper.entry(here()), problem, isSettled, isWorking]),
      render(element, onUnmount) {
        const id = here()
        const entry = keeper.entry(id)
        if (!entry) return
        const { state, yours, maybe, back, failed, unsure } = entry
        const bold = (count: number) => el(document, 'b', { text: strings.files({ count }) })
        const isMissed = state === 'ready' && !yours && !maybe
        const canChoose = state === 'ready' && !isMissed && !isSettled
        const notes = [...(failed.length ? [strings.notWritten({ files: failed.join(', ') })] : []), ...(unsure.length ? [strings.notChecked({ files: unsure.join(', ') })] : []), ...(problem ? [problem] : [])]
        const told = isSettled
          ? [strings.same]
          : state === 'leaving'
            ? [strings.stays]
            : state === 'back'
              ? back ? strings.areBack.parts({ count: back, files: bold(back) }) : []
              : isMissed
                ? [strings.missed(howOf(entry))]
                : (yours ? strings.replacedYours : strings.replaced).parts({ ...howOf(entry), files: bold(yours || maybe) })
        const again = button(isWorking ? strings.undoing : strings.undo, () => {
          if (state === 'leaving') {
            left.delete(id)
            return keeper.set(id, { ...entry, state: 'ready' })
          }
          problem = inTheWay(api, page)
          if (problem) refresh()
          else void undo(id)
        }, 'small')
        const showAll = button(strings.show, () => void show(), 'small')
        again.disabled = showAll.disabled = isWorking
        const label = canChoose ? strings.keepNew : words.close
        const close = cross(label, () => {
          const isSame = isSettled
          problem = null
          isSettled = false
          if (canChoose) letGo(id, entry)
          else {
            closeLine(id, entry, isSame).catch((e: unknown) => {
              report.lastError = reasonOf(e)
              problem = strings.failed
              refresh()
            })
          }
        })
        close.disabled = isWorking
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: `modranth-dot${canChoose || isMissed || !!notes.length ? '' : ' good'}` }),
            el(document, 'span', { class: 'grow', attrs: { role: 'status' } }, [...told, ...notes.map((note, i) => (i || told.length ? ` ${note}` : note))]),
            ...(canChoose ? [showAll] : isMissed || isSettled ? [] : [again]),
            close,
          ]),
        )
        api.tooltip(close, label, onUnmount)
      },
    })
    refresh = line.refresh
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
