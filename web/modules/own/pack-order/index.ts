import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { message } from '../../../loader/src/message.ts'
import { el, icon, type Shape } from '../../../loader/src/ui/dom.ts'
import { iconUrl } from '../../shared/cdn.ts'
import { openChoices } from '../../shared/choices.ts'
import { contentPage, type ContentManager, type Item } from '../../shared/content.ts'
import { whyNotNow } from '../../shared/gate.ts'
import { CHECK, CHEVRON_DOWN } from '../../shared/icons.ts'
import { allItems } from '../../shared/needs.ts'
import { notice } from '../../shared/places.ts'
import { perTurn } from '../../shared/turn.ts'
import { button, entryIcon } from '../../shared/window.ts'
import { words } from '../../shared/words.ts'
import { filesOf } from './files.ts'
import { hasPackList } from './options.ts'
import { findShaderMod, readShader, writeShader, type ShaderMod } from './shader.ts'
import { strings } from './strings.ts'
import { openOrder, type Pack } from './window.ts'

interface InstancePage {
  instance?: { value?: { install_stage?: string; quarantined?: boolean } }
  playing?: { value: unknown }
  loading?: { value: unknown }
  stopping?: { value: unknown }
}

type Manager = ContentManager & { types?: { value: string[] } }
type Named = Item & { size?: number; embedded_metadata?: { name?: string | null; icon_url?: string | null; icon_path?: string | null } | null }

interface Shader {
  key: string
  state: 'reading' | 'known' | 'first' | 'unread'
  name: string | null
  problem: string
}

const TYPES = ['mod', 'plugin', 'resourcepack', 'datapack', 'shader']
const SAVED_MS = 2500
const WRITES = ['plugin:files|file_write', 'plugin:files|file_delete', 'plugin:files|file_rename']
const ORDER: Shape[] = [['path', { d: 'm3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16' }]]
const NOTHING: Shape[] = [
  ['circle', { cx: '12', cy: '12', r: '9' }],
  ['path', { d: 'm5.6 5.6 12.8 12.8' }],
]

const report = { lastError: null as string | null, shader: null as string | null, saved: 0 }

const diskName = (item: Item) => (item.file_path ?? item.file_name).split('/').at(-1) ?? ''

const toPack = (item: Named): Pack => ({
  file: diskName(item),
  title: item.project?.title ?? item.embedded_metadata?.name ?? diskName(item).replace(/\.zip$/i, ''),
  icon: iconUrl(item.project ? item.project.icon_url : (item.embedded_metadata?.icon_url ?? item.embedded_metadata?.icon_path)),
  shared: !!item.synced_pack,
  size: item.size ?? Infinity,
  version: item.version?.id ?? null,
})

const packsOf = (items: readonly Item[], folder: string): Pack[] => {
  const found = items.filter((item) => item.file_path?.startsWith(`${folder}/`) && item.enabled && !item.installing).map(toPack)
  return [...new Map(found.map((pack) => [pack.file, pack])).values()].sort((a, b) => a.title.localeCompare(b.title))
}

async function whyNotWhileSharing(api: ReadyApi, id: string): Promise<string> {
  const [all, shared, games] = await Promise.all([
    api.appCommand<Array<{ id: string; name: string; synced_options?: { game_options?: boolean } }>>('plugin:instance|instance_list', {}),
    api.appCommand<{ game_options?: boolean }>('plugin:instance|instance_get_global_synced_options', {}),
    api.appCommand<Array<{ instance_id: string }>>('plugin:process|process_get_all', {}),
  ])
  const sharing = shared.game_options === false ? [] : all.filter((one) => one.synced_options?.game_options)
  if (!sharing.some((one) => one.id === id)) return ''
  const launch = api.rootProvide<{ isStarting(id: string): boolean }>('modrinth:instanceLaunchState')
  const open = sharing.find((one) => one.id !== id && (games.some((game) => game.instance_id === one.id) || launch?.isStarting(one.id)))
  return open ? strings.sharedPlays({ instance: open.name }) : ''
}

const tabsOf = perTurn((table: Element) => [...(table.parentElement?.firstElementChild?.querySelectorAll('[role=tab]') ?? [])])

function shownType(manager: Manager, table: Element): string | null {
  const tabs = tabsOf(table)
  const given = manager.types?.value
  if (!Array.isArray(given)) return null
  const more = tabs.length > given.length ? TYPES.filter((type) => !given.includes(type) && manager.items.value.some((item) => item.project_type === type)) : []
  return [...given, ...more][tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true')] ?? null
}

const content: StrategyHooks = {
  ready(api: ReadyApi) {
    let own: InstancePage | undefined
    let order: ReturnType<typeof openOrder> | null = null
    let shader: Shader | null = null
    let drawn = ''
    let saving = 0

    const page = contentPage(api, {
      arrive() {
        own = api.componentProvide<InstancePage>('modrinth:InstancePageContext')
      },
      leave() {
        own = undefined
        shader = null
        order?.close()
      },
    })

    const usable = (type: string): Manager | null => {
      const manager = page.manager() as Manager | null
      const table = page.table()
      const instance = own?.instance?.value
      if (!manager?.persistKey || !table || !instance || instance.quarantined || manager.target.value.kind !== 'instance') return null
      return shownType(manager, table) === type ? manager : null
    }
    const plays = () => !!(own?.playing?.value || own?.loading?.value || own?.stopping?.value)
    const whyNot = (): string => (!own?.playing || !own.loading || !own.stopping ? words.unclear : plays() ? words.playing : own.instance?.value?.install_stage !== 'installed' ? words.changing : '')
    const failed = (what: string) => (e: unknown) => {
      report.lastError = message(e)
      api.report(`${what} (${report.lastError})`)
    }

    const show = (opener: HTMLElement, name: HTMLElement) => {
      const manager = usable('resourcepack')
      const id = manager?.persistKey
      if (!manager || !id) return
      const mine = openOrder(api, {
        files: filesOf(api, id),
        packs: packsOf(allItems(api, page) ?? page.items(), 'resourcepacks'),
        gameVersion: manager.target.value.gameVersion,
        whyNot,
        whyNotNow: async () => (await whyNotNow(api, id)) || whyNotWhileSharing(api, id),
        saved() {
          report.saved++
          opener.style.minWidth = `${opener.offsetWidth}px`
          opener.classList.add('done')
          opener.firstElementChild?.replaceWith(icon(document, 20, CHECK))
          name.textContent = strings.saved
          api.after(SAVED_MS, () => {
            opener.classList.remove('done')
            opener.firstElementChild?.replaceWith(icon(document, 20, ORDER))
            name.textContent = strings.tool
          })
        },
        failed: failed('order of the packs'),
        closed() {
          if (order === mine) order = null
        },
        reopen: () => void (order ?? show(opener, name)),
      })
      order = mine
    }

    api.island({
      id: 'pack-order-tool',
      place() {
        const manager = usable('resourcepack')
        if (!manager || !hasPackList(manager.target.value.gameVersion) || !page.cards().length) return null
        const parent = page.table()?.parentElement?.firstElementChild?.querySelector('.ml-auto.flex-wrap')
        return parent ? { parent, before: parent.firstElementChild?.nextElementSibling ?? null } : null
      },
      render(element, onUnmount) {
        const name = el(document, 'span', { text: strings.tool, attrs: { role: 'status' } })
        const opener: HTMLButtonElement = el(document, 'button', { class: 'modranth-order-button', attrs: { type: 'button', 'aria-haspopup': 'dialog' }, onClick: () => show(opener, name) }, [icon(document, 20, ORDER), name])
        element.append(opener)
        api.tooltip(opener, strings.toolTip, onUnmount)
      },
    })

    const shaders = () => packsOf(allItems(api, page) ?? [], 'shaderpacks')
    const line = (): { id: string; mod: ShaderMod; now: Shader } | null => {
      const id = usable('shader')?.persistKey
      const mod = id ? findShaderMod(allItems(api, page) ?? []) : null
      const files = shaders().map(({ file }) => file)
      if (!id || !mod || !files.length) {
        if (shader) shader.key = ''
        return null
      }
      const key = [id, mod.file, plays(), ...files].join('/')
      if (shader?.key !== key) {
        shader = { key, state: shader?.state ?? 'reading', name: shader?.name ?? null, problem: '' }
        void look(id, mod, shader)
      }
      return { id, mod, now: shader }
    }
    const look = async (id: string, mod: ShaderMod, now: Shader) => {
      const files = filesOf(api, id)
      try {
        const text = await files.alone(mod.file, () => files.read(mod.file))
        const name = text === null ? null : readShader(text, mod)
        const there = name === null || shaders().some(({ file }) => file === name) || (await files.names('shaderpacks')).has(name)
        now.name = there ? name : null
        now.state = text === null && mod.needsFile ? 'first' : 'known'
      } catch (e) {
        now.state = 'unread'
        failed('shader setting')(e)
      }
      report.shader = now.state
      const copy = await files.alone(mod.file, async () => (shader === now && now.key ? files.leftCopy(mod.file) : null))
      if (copy) now.problem = strings.leftCopy({ file: copy })
      if (shader === now) box.refresh()
    }
    const choose = async (name: string | null) => {
      const at = line()
      if (!at) return
      const { id, mod, now } = at
      const files = filesOf(api, id)
      saving++
      try {
        await files.alone(mod.file, async () => {
          const text = await files.read(mod.file)
          if (shader !== now) return
          now.problem = await files.replace(mod.file, text, writeShader(text ?? '', mod, name), () => whyNotNow(api, id))
          if (now.problem) return
          now.name = name
          report.saved++
        })
      } catch (e) {
        now.problem = strings.notSaved
        failed('shader not changed')(e)
        await look(id, mod, now)
      } finally {
        saving--
      }
      if (shader !== now) return
      box.refresh()
      document.querySelector<HTMLElement>('[data-modranth-island=pack-order-notice] button')?.focus({ preventScroll: true })
    }

    const box = notice(api, page, 'pack-order', {
      shown: () => line() !== null,
      key() {
        const now = shader
        return now ? [now.state, now.name, now.problem, whyNot()].join('\n') : ''
      },
      render(element) {
        const now = shader
        if (!now) return
        const all = shaders()
        const chosen = all.find(({ file }) => file === now.name)
        const title = chosen?.title ?? now.name?.replace(/\.zip$/i, '') ?? ''
        const text = el(document, 'span', { class: 'grow modranth-cut', attrs: { role: 'status' } })
        if (now.problem) text.textContent = now.problem
        else if (now.state === 'unread') text.textContent = strings.shaderUnread
        else if (now.state === 'first') text.textContent = strings.shaderFirst
        else if (now.state === 'known') text.append(...(now.name ? strings.startsWith.parts({ shader: el(document, 'b', { text: title }) }) : [strings.startsWithout]))
        let close = () => {}
        const opener = button(strings.change, () => {
          if (opener.getAttribute('aria-expanded') === 'true') return close()
          close = openChoices(api, opener, 'modranth-order-menu', strings.shaders, [
            { label: strings.noShader, lead: el(document, 'span', { class: 'modranth-entry-icon' }, [icon(document, 20, NOTHING)]), chosen: now.name === null, choose: () => void choose(null) },
            ...all.map(({ file, title: label, icon: url }) => ({ label, lead: entryIcon(url), chosen: file === now.name, choose: () => void choose(file) })),
          ])
        }, 'small')
        opener.append(icon(document, 16, CHEVRON_DOWN))
        opener.setAttribute('aria-label', strings.changeShader)
        opener.setAttribute('aria-haspopup', 'menu')
        const reason = plays() ? strings.playingShader : whyNot()
        const right = now.state === 'reading' || now.state === 'known' ? [reason ? el(document, 'span', { class: 'modranth-status', text: reason }) : opener] : []
        opener.disabled = now.state === 'reading'
        element.append(el(document, 'div', { class: 'modranth-line modranth-order-shader' }, [entryIcon(chosen?.icon), text, ...right]))
      },
    })

    for (const command of WRITES) {
      api.afterCommand(command, (args) => {
        if (saving || !shader?.key.startsWith(`${(args as { instanceId?: string } | undefined)?.instanceId}/`)) return
        return () => {
          if (shader) shader.key = ''
          box.refresh()
        }
      })
    }
    api.onDomChange(() => {
      const reason = whyNot()
      if (order && reason !== drawn) order.draw()
      drawn = reason
    })
  },
  snapshot: () => ({ ...report }),
}

export default { content } satisfies ModuleCode
