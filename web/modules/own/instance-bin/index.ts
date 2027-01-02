import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { Refused } from '../../../loader/src/fetch-filter.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { noteInBin, useBin } from '../../shared/bin.ts'
import { findComponent } from '../../shared/components.ts'
import { isOurs } from '../../shared/gate.ts'
import { inLayers } from '../../shared/layers.ts'
import { perTurn } from '../../shared/turn.ts'
import { button, useStyles } from '../../shared/window.ts'
import { BIN, createBinWindow } from './bin-window.ts'
import { lastDayOf, sizeOf, strings } from './strings.ts'
import { createWork, isPackFromFile, type Content, type Instance, type Kept, type Way } from './work.ts'

interface Notices {
  addNotification(notice: { title: string; text: string; type: string; autoCloseMs?: number; buttons?: Array<{ label: string; action(): void }> }): unknown
}

interface Asked {
  box: Element
  warning: Element
  instances: Instance[]
}

const REMOVE = 'plugin:instance|instance_remove'
const START_MS = 3000
const CHOICE_MS = 10_000
const COUNT_MS = 2000
const NOTICE_MS = 20_000
const LIBRARY = /^\/$/
const PAGE = '[data-library-page-background]'
const WARNING = '.card-surface.relative.grid'
const UNDO: Shape[] = [['path', { d: 'M9 14 4 9l5-5' }], ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }]]

const report = { kept: 0, backFromFailure: 0, lastError: null as string | null }

const content: StrategyHooks = {
  ready(api) {
    if (!api.jobs) return api.unavailable('The page cannot reach the program of Modranth in this start of the app.')
    useStyles(api)
    const work = createWork(api, () => {
      line.refresh()
      bin.draw()
    })
    useBin(api, work.canKeep)
    const notices = () => api.rootProvide<Notices>('modrinth:notificationManager')
    const contents = new Map<string, Promise<Content | null>>()
    const forGood = new Set<string>()
    let isKept = true
    let isForGood = false
    let forget = () => {}
    let waiting = 0
    let fresh: Kept[] = []

    const bin = createBinWindow(api, work, (kept) => void putBack([kept]))

    const putBack = async (all: Kept[]) => {
      for (const kept of all) {
        const { info, token } = kept
        try {
          const { made, isShared } = await bin.run(kept, (say) => work.putBack(kept, say))
          const text = [info.shared_instance ? strings.backCopy : strings.backText, ...(isPackFromFile(info) ? [strings.backOwnMods] : []), ...(isShared ? [] : [strings.backUnshared])].join(' ')
          const open = () => {
            bin.close()
            api.push({ path: `/instance/${encodeURIComponent(made.id)}` })
          }
          notices()?.addNotification({ title: strings.back({ name: made.name }), text, type: 'success', buttons: [{ label: strings.open, action: open }] })
        } catch (e) {
          report.lastError = message(e)
          const isThere = work.entries()?.some((one) => one.token === token)
          if (!bin.isOpen()) notices()?.addNotification({ title: strings.notBack({ name: info.name }), text: isThere ? strings.stillThere({ why: message(e) }) : message(e), type: 'error' })
        }
      }
    }

    const tell = () => {
      if (waiting || !fresh.length) return
      const all = fresh
      fresh = []
      const count = all.length
      const [first] = all
      if (!first) return
      const date = lastDayOf(first.at)
      const size = all.reduce<number | null>((sum, { bytes }) => (sum === null || bytes === null ? null : sum + bytes), 0)
      notices()?.addNotification({
        title: strings.deleted({ count, name: first.info.name }),
        text: size === null ? strings.until({ count, date }) : strings.untilSized({ count, date, size: sizeOf(size) }),
        type: 'success',
        autoCloseMs: NOTICE_MS,
        buttons: [{ label: strings.undo, action: () => void putBack(all) }],
      })
    }

    api.gateCommand(REMOVE, (args) => {
      const id = (args as { instanceId?: unknown } | null)?.instanceId
      if (typeof id !== 'string' || isOurs(args)) return null
      const { toBin } = args as { toBin?: unknown }
      const isLeft = forGood.has(id) || (!isKept && (contents.has(id) || !contents.size))
      if (toBin === false || (toBin !== true && isLeft)) return null
      const isPromised = toBin === true || contents.has(id)
      const found = Promise.race([contents.get(id) ?? null, new Promise<null>((resolve) => void api.after(COUNT_MS, () => resolve(null)))])
      waiting++
      return new Promise((go, refuse) => {
        void work.inTurn(
          () =>
            new Promise<void>((done) => {
              const over = () => {
                waiting--
                done()
                tell()
              }
              const ended = async (kept: Kept, isDone: boolean) => {
                if (!isDone && (await work.isStillThere(id))) {
                  report.backFromFailure++
                  return work.takeBack(kept.token, kept.info.path)
                }
                report.kept++
                work.add(kept)
                fresh.push(kept)
              }
              found
                .then((content) => work.keep(id, content, isPromised))
                .then(
                  (kept) => {
                    if (kept) {
                      noteInBin(id)
                      return go((isDone) => void ended(kept, isDone).finally(over))
                    }
                    go()
                    over()
                  },
                  (e: unknown) => {
                    report.lastError = message(e)
                    refuse(e instanceof Refused ? e : new Refused(strings.nothingDeleted({ why: strings.noAnswer({ why: message(e) }) })))
                    over()
                  },
                )
            }),
        )
      })
    })

    const asked = perTurn((_: void): Asked | null => {
      const title = api.t('app.instance.confirm-delete.admonition-header')
      const warning = inLayers(WARNING).find((one) => one.textContent?.trim().startsWith(title))
      const box = warning?.parentElement
      if (!warning || !box) return null
      const names = [...box.querySelectorAll('.card-surface .truncate.font-semibold')].map((name) => name.textContent?.trim()).join('\n')
      const found = findComponent(({ props, exposed }) => {
        const shown = props.instances
        return Array.isArray(shown) && shown.length > 0 && typeof exposed?.show === 'function' && shown.map((one: Instance) => one.name.trim()).join('\n') === names
      })
      return { box, warning, instances: (found?.props.instances as Instance[] | undefined) ?? [] }
    })

    const covered = () => {
      const now = asked()
      return now && isKept && !isForGood ? now : null
    }

    const cover = api.island({
      id: 'instance-bin-cover',
      key: () => `${asked()?.instances.length} ${forGood.size}`,
      place() {
        const now = covered()
        return now ? { parent: now.warning, marks: { 'data-modranth-bin-covered': now.warning } } : null
      },
      render(element) {
        element.className = 'modranth-bin-cover'
        element.append(
          icon(document, 24, UNDO),
          el(document, 'div', {}, [
            el(document, 'div', { class: 'text-lg font-semibold leading-6', text: strings.canUndo }),
            el(document, 'div', { class: 'leading-tight', text: strings.goesThere({ count: (asked()?.instances.length || 1) - forGood.size }) }),
          ]),
        )
      },
    })

    api.island({
      id: 'instance-bin-choice',
      key: () => JSON.stringify(asked()?.instances.map(({ id }) => id)),
      place() {
        const now = asked()
        return now ? { parent: now.box } : null
      },
      render(element, onUnmount) {
        const shown = asked()?.instances ?? []
        const many = shown.length > 1
        forget()
        contents.clear()
        forGood.clear()
        isKept = true
        isForGood = false
        const box = el(document, 'input', { class: 'modranth-check', attrs: { type: 'checkbox', id: 'modranth-bin-keep', 'aria-describedby': 'modranth-bin-holds' } })
        box.checked = true
        const holds = el(document, 'span', { class: 'modranth-bin-holds', text: shown.length ? strings.counting : '', attrs: { id: 'modranth-bin-holds' } })
        element.className = 'modranth-bin-choice'
        element.append(el(document, 'label', {}, [box, el(document, 'span', {}, [el(document, 'span', { class: 'modranth-strong', text: many ? strings.keepAll : strings.keep }), holds])]))
        box.addEventListener('change', () => {
          isKept = box.checked
          cover.refresh()
        })
        let isShown = true
        onUnmount(() => {
          isShown = false
          forget = api.after(CHOICE_MS, () => {
            isKept = true
            contents.clear()
            forGood.clear()
          })
        })
        const looking = shown.length ? work.see(shown) : Promise.resolve([])
        for (const [i, { id }] of shown.entries()) contents.set(id, looking.then((seen) => seen[i]?.content ?? null).catch(() => null))
        looking.then(
          (seen) => {
            if (!isShown) return
            const going = (way: Way) => shown.filter((_, i) => seen[i]?.way === way)
            const [linked, unfinished] = [going('linked'), going('new')]
            for (const { id } of [...linked, ...unfinished]) forGood.add(id)
            const all = seen.flatMap(({ content, way }) => (content && way === 'bin' ? [content] : []))
            const sum = (what: keyof Content) => all.reduce((total, one) => total + one[what], 0)
            const namesOf = (some: Instance[]) => some.map(({ name }) => name).join(', ')
            const why = [...(linked.length ? [strings.linkedSome({ names: namesOf(linked) })] : []), ...(unfinished.length ? [strings.unfinishedSome({ names: namesOf(unfinished) })] : [])]
            if (shown.length && forGood.size === shown.length) {
              isForGood = true
              box.checked = false
              box.disabled = true
              holds.textContent = shown.length > 1 ? why.join(' ') : linked.length ? strings.linked : strings.unfinished
            } else holds.textContent = [...(all.length ? [strings.holds({ worlds: sum('worlds'), size: sizeOf(sum('bytes')) })] : []), ...why].join('. ')
            if (forGood.size) cover.refresh()
          },
          (e: unknown) => {
            report.lastError = message(e)
            holds.textContent = ''
          },
        )
      },
    })

    const line = api.island({
      id: 'instance-bin-line',
      pages: LIBRARY,
      key: () => String(work.entries()?.length ?? 0),
      place() {
        const page = work.entries()?.length ? document.querySelector(PAGE) : null
        return page ? { parent: page } : null
      },
      render(element) {
        const open = button(strings.show, () => bin.open(), 'quiet')
        open.setAttribute('aria-label', strings.showOf)
        element.className = 'modranth-bin-line'
        element.append(icon(document, 20, BIN), el(document, 'span', { text: strings.inBin({ count: work.entries()?.length ?? 0 }) }), open)
      },
    })

    if (work.isWorthALook())
      api.after(START_MS, () => {
        work.begin().catch((e: unknown) => {
          report.lastError = message(e)
          api.loadFailed('recycle bin', e)
        })
      })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
