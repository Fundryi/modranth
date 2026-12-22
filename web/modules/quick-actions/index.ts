import type { ModuleCode, ReadyApi, StrategyHooks } from '../../loader/src/api.ts'
import { createPublicApi } from '../shared/features/public-api.ts'
import { editCollection, loadCollections, loadFollows, loadProjectId, sendFollow } from './data.ts'
import type { Collection } from './data.ts'
import { appTooltip, featureApi, islands } from './host.ts'
import type { IslandsPlace } from './host.ts'
import { createMenu, createOpener } from './menu.ts'
import type { Menu } from './menu.ts'
import { strings } from './strings.ts'

const CARDS = '.search .smart-clickable:has(> .project-card-container)'
const CARD_BODIES = '.search .project-card-container'
const ACTIONS = '.grid-project-card-list__actions > .flex.gap-2'
const COLLECTIONS_PAGE = 'https://modrinth.com/dashboard/collections'

interface CardPlace extends IslandsPlace {
  card: Element
  ref: string
  title: string
}

interface Account {
  id: string
  follows: Set<string> | null
}

interface OpenMenu {
  place: CardPlace
  opener: HTMLButtonElement
  account: Account
  phase: 'loading' | 'failed' | 'ready'
  projectId: string
  collections: Collection[] | null
  collectionsNote: string | null
  followsNote: string | null
  note: string | null
}

let facts = (): Record<string, unknown> => ({ ready: false })

const projectRef = (card: Element) => card.querySelector(':scope > a')?.getAttribute('href')?.match(/^\/project\/([^/?#]+)/)?.[1]

function ready(api: ReadyApi): void {
  const app = featureApi(api)
  const publicApi = createPublicApi()
  const projectIds = new Map<string, string>()
  let account: Account | null = null
  let open: OpenMenu | null = null
  let view: Menu | null = null
  let writing: Promise<void> | null = null
  let page = app.route().path
  let reported = false
  let buttons = 0
  let lastError: string | null = null

  const failed = (step: string, e: unknown) => {
    const status = (e as { statusCode?: unknown; status?: unknown } | null)?.statusCode ?? (e as { status?: unknown } | null)?.status
    lastError = `${step}: ${typeof status === 'number' ? status : 'failed'}`
  }

  const currentAccount = (): Account | null => {
    const id = app.user()?.id ?? null
    if (id !== (account?.id ?? null)) account = id ? { id, follows: null } : null
    return account
  }

  const places = (): CardPlace[] => {
    const user = app.route().path.startsWith('/browse/') ? currentAccount() : null
    if (!user) return []
    const cards = [...document.querySelectorAll(CARDS)]
    const found = cards.flatMap((card) => {
      const parent = card.querySelector(ACTIONS)
      const ref = projectRef(card)
      const title = card.querySelector('.project-card-title')?.textContent?.trim()
      return parent && ref && title ? [{ card, parent, before: parent.firstChild, ref, title, key: `${user.id}\n${ref}\n${title}` }] : []
    })
    if (!reported && found.length < document.querySelectorAll(CARD_BODIES).length) {
      reported = true
      app.report(strings.noPlace)
    }
    return found
  }

  const draw = () => {
    if (!open || !view) return
    const { place, phase, projectId, collections, account: owner } = open
    view.draw({
      title: place.title,
      phase,
      busy: !!writing,
      followed: owner.follows ? owner.follows.has(projectId) : null,
      collections: collections?.map((collection) => ({ collection, contains: collection.projects.includes(projectId) })) ?? null,
      notes: phase === 'ready' ? [open.followsNote, open.collectionsNote, open.note].filter((note) => note !== null) : [],
    })
  }

  const close = () => {
    if (!open) return
    const { opener } = open
    const focused = popoverElement()?.contains(document.activeElement)
    open = null
    popover.refresh()
    opener.setAttribute('aria-expanded', 'false')
    if (focused && opener.isConnected) opener.focus({ preventScroll: true })
  }

  const load = async (menu: OpenMenu) => {
    await writing
    if (open !== menu) return
    const { ref } = menu.place
    const [project, collections, follows] = await Promise.allSettled([projectIds.get(ref) ?? loadProjectId(publicApi, ref), loadCollections(app, menu.account.id), menu.account.follows ?? loadFollows(app, menu.account.id)])
    if (follows.status === 'fulfilled') menu.account.follows ??= follows.value
    else failed('follows', follows.reason)
    if (collections.status === 'rejected') failed('collections', collections.reason)
    if (project.status === 'rejected') failed('project', project.reason)
    if (open !== menu) return
    if (project.status === 'fulfilled') {
      projectIds.set(ref, project.value)
      menu.projectId = project.value
      menu.phase = 'ready'
      if (collections.status === 'fulfilled') menu.collections = collections.value
      else menu.collectionsNote = strings.collectionsFailed
      if (!menu.account.follows) menu.followsNote = strings.followsFailed
    } else menu.phase = 'failed'
    draw()
  }

  const act = (run: (menu: OpenMenu) => Promise<void>) => {
    const menu = open
    if (!menu || writing) return
    if (!menu.place.card.isConnected || projectRef(menu.place.card) !== menu.place.ref || app.user()?.id !== menu.account.id) return close()
    menu.note = null
    writing = run(menu).finally(() => {
      writing = null
      draw()
    })
    draw()
  }

  const toggleFollow = () =>
    act(async (menu) => {
      const { account: owner, projectId } = menu
      if (!owner.follows) return
      const follow = !owner.follows.has(projectId)
      try {
        await sendFollow(app, projectId, follow)
        if (follow) owner.follows.add(projectId)
        else owner.follows.delete(projectId)
      } catch (e) {
        failed(follow ? 'follow' : 'unfollow', e)
        owner.follows = null
        try {
          owner.follows = await loadFollows(app, owner.id)
          if (owner.follows.has(projectId) !== follow) menu.note = follow ? strings.followFailed : strings.unfollowFailed
          else menu.note = follow ? strings.nowFollowed : strings.nowUnfollowed
        } catch (again) {
          failed('follows', again)
          menu.followsNote = strings.followUnknown
        }
      }
    })

  const toggleCollection = (collection: Collection) =>
    act(async (menu) => {
      const add = !collection.projects.includes(menu.projectId)
      try {
        const outcome = await editCollection(app, menu.account.id, collection, menu.projectId, add)
        if (outcome === 'full') menu.note = strings.full(collection.name)
      } catch (e) {
        failed(add ? 'add' : 'remove', e)
        menu.note = add ? strings.addFailed(collection.name) : strings.removeFailed(collection.name)
      }
    })

  const popoverElement = () => document.querySelector('[data-modranth-island="quick-actions-menu"]')
  const popover = app.island({
    id: 'quick-actions-menu',
    place: () => (open ? { parent: document.body } : null),
    render(element, onUnmount) {
      if (!open) return
      const { opener, place } = open
      view = createMenu(element, opener, place.title, { follow: toggleFollow, toggle: toggleCollection, openCollections: () => app.openExternal(COLLECTIONS_PAGE), leave: close })
      const onPointer = (event: Event) => {
        const target = event.target as Node
        if (!element.contains(target) && !opener.contains(target)) close()
      }
      const onKey = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        close()
      }
      const onScroll = (event: Event) => {
        if (!element.contains(event.target as Node)) close()
      }
      document.addEventListener('pointerdown', onPointer, true)
      document.addEventListener('keydown', onKey, true)
      document.addEventListener('scroll', onScroll, true)
      window.addEventListener('resize', close)
      onUnmount(() => {
        document.removeEventListener('pointerdown', onPointer, true)
        document.removeEventListener('keydown', onKey, true)
        document.removeEventListener('scroll', onScroll, true)
        window.removeEventListener('resize', close)
        view = null
      })
    },
  })

  const openMenu = (place: CardPlace, opener: HTMLButtonElement) => {
    const owner = currentAccount()
    if (open?.opener === opener || !owner) return close()
    close()
    open = { place, opener, account: owner, phase: 'loading', projectId: '', collections: null, collectionsNote: null, followsNote: null, note: null }
    popover.refresh()
    opener.setAttribute('aria-expanded', 'true')
    draw()
    view?.focus()
    void load(open)
  }

  islands<CardPlace>(app, {
    id: 'quick-actions',
    places,
    render(element, place, onUnmount) {
      element.className = 'flex'
      const opener = createOpener(place.title, () => openMenu(place, opener))
      element.append(opener)
      appTooltip(opener, strings.tooltip, onUnmount)
      buttons++
      onUnmount(() => {
        buttons--
        if (open?.opener === opener) close()
      })
    },
  })

  app.onRoute((route) => {
    close()
    if (route.path === page) return
    page = route.path
    reported = false
    projectIds.clear()
  })

  facts = () => ({ ready: true, signedIn: !!account, buttons, open: !!open, collections: open?.collections?.length ?? null, followsKnown: !!account?.follows, writing: !!writing, lastError })
}

const browseCards: StrategyHooks = { ready, snapshot: () => facts() }

const code: ModuleCode = { 'browse-cards': browseCards }

export default code
