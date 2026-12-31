import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el } from '../../../loader/src/ui/dom.ts'
import { contentPage, type ContentPage } from '../../shared/content.ts'
import { allItems } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { button, cross, entryIcon, openWindow, type AppWindow } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { createKeeper, report, type Keeper } from './keeper.ts'
import { readKept, writeKept, type Entry, type KeptFile } from './kept.ts'
import { compare, countOf, isSame, linesOf, type Difference } from './lines.ts'
import { ownerOf, type Named } from './owner.ts'
import { strings } from './strings.ts'

interface Shown {
  file: KeptFile
  owner: Named
  differences: Difference[]
  isGone: boolean
}

interface InstancePage {
  playing?: { value?: unknown }
  loading?: { value?: unknown }
  linkedProject?: { value?: { name?: string } | null }
}

const MOST_LINES = 200
const MOST_WIDE = 400
const BACK_DAYS = 7
const OPTIONS = 'options.txt'

const pageOf = (api: ReadyApi) => api.componentProvide<InstancePage>('modrinth:InstancePageContext')

const howOf = ({ how, version }: Entry, pack = '') => ({ how: how === 'update' && !version ? 'unnamed' : how, version: `${pack} ${version ?? ''}`.trim() })

const inTheWay = (api: ReadyApi, page: ContentPage): string | null => {
  const here = pageOf(api)
  if (here?.playing?.value || here?.loading?.value) return strings.playing
  return page.manager()?.busy?.value ? strings.busy : null
}

async function swap(api: ReadyApi, page: ContentPage, keeper: Keeper, id: string, files: KeptFile[], isWanted: (file: KeptFile) => boolean, isBack: boolean): Promise<string[]> {
  const chosen = files.filter(isWanted)
  const there = new Map<KeptFile, Uint8Array | null>()
  for (const file of chosen) {
    const now = await keeper.readFile(id, file.path)
    there.set(file, now)
  }
  const wanted = new Map(chosen.map((file) => [file, isBack ? file.mine : (file.other ?? null)]))
  for (const [file, now] of there) {
    if (isBack) file.other = now
    else if (now) file.mine = now
  }
  await writeKept(id, files)
  const failed: string[] = []
  for (const [file, bytes] of wanted) {
    const { path } = file
    const before = there.get(file)
    try {
      if (inTheWay(api, page)) throw new Error('the game was started')
      if (bytes) await api.appCommand('plugin:files|file_write', { instanceId: id, path, bytes: [...bytes], createOnly: !before })
      else if (before) await api.appCommand('plugin:files|file_delete', { instanceId: id, path, recursive: false })
      const now = await keeper.readFile(id, path)
      if (bytes ? !now || !isSame(now, bytes) : now) throw new Error('the file is not as written')
    } catch (e) {
      report.lastError = `${path}: ${message(e)}`
      failed.push(path)
    }
  }
  return failed
}

function comparison(differences: Difference[], isGone: boolean): HTMLElement {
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
    const side = (lines: string[], none: string) => (lines.length ? el(document, 'div', { class: 'modranth-keep-side', text: lines.slice(0, shown).map((line) => line.slice(indent, indent + MOST_WIDE)).join('\n') }) : el(document, 'div', { class: 'modranth-keep-side none', text: none }))
    if (under) cells.push(el(document, 'p', { class: 'modranth-keep-under', text: under }))
    cells.push(side(mine, strings.nothingHere), side(now, isGone ? strings.noFile : strings.nothingHere))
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

    const look = async (id: string): Promise<Shown[]> => {
      const items = allItems(api, page) ?? page.items()
      const all = await Promise.all(
        (await readKept(id)).map(async (file): Promise<Shown[]> => {
          if (file.waits) return []
          const now = await keeper.readFile(id, file.path)
          const differences = compare(linesOf(file.path, file.mine), now ? linesOf(file.path, now) : [])
          if (now && !differences.length) return []
          const owner = file.path === OPTIONS ? { title: strings.gameOptions, icon: null } : ownerOf(file.path, items)
          return [{ file, owner, differences, isGone: !now }]
        }),
      )
      const place = ({ file, isGone }: Shown) => (isGone ? 2 : file.alsoInPack ? 1 : 0)
      return all.flat().sort((a, b) => place(a) - place(b) || a.owner.title.localeCompare(b.owner.title) || (a.file.path < b.file.path ? -1 : 1))
    }

    const work = async (id: string, isBack: boolean, run: (files: KeptFile[]) => Promise<void>) => {
      isWorking = true
      problem = null
      refresh()
      try {
        await run(await readKept(id))
      } catch (e) {
        report.lastError = message(e)
        api.report(`settings files not ${isBack ? 'taken back' : 'undone'} (${message(e)})`)
        problem = strings.failed
      }
      isWorking = false
      refresh()
    }
    const takeBack = (id: string, entry: Entry, paths: Set<string>) =>
      work(id, true, async (files) => {
        const failed = await swap(api, page, keeper, id, files, ({ path }) => paths.has(path), true)
        for (const file of files) if (!paths.has(file.path) || failed.includes(file.path)) delete file.other
        await writeKept(id, files)
        if (failed.length) problem = strings.notWritten({ files: failed.join(', ') })
        if (failed.length < paths.size) keeper.set(id, { ...entry, at: Date.now(), state: 'back', yours: paths.size - failed.length })
      })
    const undo = (id: string, entry: Entry) =>
      work(id, false, async (files) => {
        const failed = await swap(api, page, keeper, id, files, ({ other }) => other !== undefined, false)
        const shown = files.filter(({ waits }) => !waits)
        const yours = shown.filter(({ isYours }) => isYours).length
        if (failed.length) problem = strings.notWritten({ files: failed.join(', ') })
        else keeper.set(id, { ...entry, state: 'ready', yours, maybe: shown.length - yours })
      })

    const show = async () => {
      const id = here()
      const entry = keeper.entry(id)
      if (!entry || isOpening) return
      isOpening = true
      const all = await look(id).catch((e: unknown) => {
        report.lastError = message(e)
        return null
      })
      isOpening = false
      if (here() !== id || keeper.entry(id) !== entry) return
      if (all?.length) return open(id, entry, all)
      isSettled = !!all
      problem = all ? null : strings.failed
      refresh()
    }
    const open = (id: string, entry: Entry, all: Shown[]) => {
      const yours = all.filter(({ file }) => file.isYours)
      const others = all.filter(({ file }) => !file.isYours)
      const chosen = new Set(yours.filter(({ file, isGone }) => !file.alsoInPack && !isGone).map(({ file }) => file.path))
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
          letGo(id, entry)
        })
        const main = button(strings.takeBack({ count: chosen.size }), () => void run(), 'main')
        main.disabled = isWorking || !chosen.size
        keepNew.disabled = isWorking
        view.footer.replaceChildren(el(document, 'span', { class: 'grow modranth-keep-say', text }), keepNew, main)
      }
      const run = async () => {
        const reason = inTheWay(api, page)
        if (reason) return drawFooter(reason)
        const done = takeBack(id, entry, new Set(chosen))
        for (const box of view.body.querySelectorAll('input')) box.disabled = true
        drawFooter(strings.working)
        await done
        view.close()
        if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-modranth-island=keep-settings-notice] button')?.focus({ preventScroll: true })
      }
      const rowOf = ({ file, owner, differences, isGone }: Shown): HTMLElement[] => {
        const { path } = file
        const box = el(document, 'input', { attrs: { type: 'checkbox' } })
        box.checked = chosen.has(path)
        box.addEventListener('change', () => {
          if (box.checked) chosen.add(path)
          else chosen.delete(path)
          drawFooter()
        })
        const under = el(document, 'div', { class: 'modranth-keep-compare' })
        const toggle = button('', () => name(!under.hidden), 'small')
        const name = (isHidden: boolean) => {
          under.hidden = isHidden
          if (!isHidden && !under.childElementCount) under.append(comparison(differences, isGone))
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
            el(document, 'span', { class: 'modranth-status' }, [isGone ? strings.removed : strings.differ({ count: countOf(differences) }), ...(file.alsoInPack && !isGone ? [el(document, 'span', { class: 'modranth-keep-also', text: strings.alsoInPack })] : [])]),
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
        if (entry.state === 'back') return Date.now() - entry.at < BACK_DAYS * 86400e3
        return entry.state === 'leaving' || entry.yours + entry.maybe > 0 || (entry.isPartial && !entry.waits)
      },
      key: () => JSON.stringify([keeper.entry(here()), problem, isSettled, isWorking]),
      render(element, onUnmount) {
        const id = here()
        const entry = keeper.entry(id)
        if (!entry) return
        const { state, yours, maybe } = entry
        const bold = (count: number) => el(document, 'b', { text: strings.files({ count }) })
        const isMissed = state === 'ready' && !yours && !maybe
        const isOpen = state === 'ready' && !isMissed && !isSettled
        const told = isSettled
          ? [strings.same]
          : state === 'leaving'
            ? [strings.stays]
            : state === 'back'
              ? strings.areBack.parts({ count: yours, files: bold(yours) })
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
          else void undo(id, entry)
        }, 'small')
        const showAll = button(strings.show, () => void show(), 'small')
        again.disabled = showAll.disabled = isWorking
        const label = isOpen ? strings.keepNew : words.close
        const close = cross(label, () => {
          problem = null
          isSettled = false
          if (isOpen) letGo(id, entry)
          else keeper.forget(id)
        })
        element.append(
          el(document, 'div', { class: 'modranth-line' }, [
            el(document, 'span', { class: `modranth-dot${isOpen || isMissed ? '' : ' good'}` }),
            el(document, 'span', { class: 'grow', attrs: { role: 'status' } }, [...told, ...(problem ? [` ${problem}`] : [])]),
            ...(isOpen ? [showAll] : isMissed || isSettled ? [] : [again]),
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
