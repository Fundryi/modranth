import type { ModuleCode, ReadyApi, StrategyHooks } from '../../../loader/src/api.ts'
import { editCollection, loadCollections, loadFollows, loadProjectId, sendFollow } from './data.ts'
import type { Collection } from './data.ts'
import { createMenu, createOpener } from './menu.ts'
import type { Menu } from './menu.ts'
import { strings } from './strings.ts'

const RESULTS = '.search.mt-2'
const ACTIONS = '.grid-project-card-list__actions > .flex.gap-2, .p-4.grow > .shrink-0 > .flex.gap-2'
const COLLECTIONS_PAGE = 'https://modrinth.com/dashboard/collections'

interface Tip {
  show(): void
  hide(): void
}

interface CardPlace {
  parent: Element
  before: Node | null
  key: string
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
  tip: Tip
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
  const projectIds = new Map<string, string>()
  let account: Account | null = null
  let open: OpenMenu | null = null
  let view: Menu | null = null
  let writing: Promise<void> | null = null
  let page = api.route().path
  let reported = false
  let buttons = 0
  let stopped = false
  let lastError: string | null = null
  let kept: { results: Element; user: string; places: CardPlace[] } | null = null
  const changes = new MutationObserver(() => (kept = null))

  const failed = (step: string) => {
    lastError = `${step} failed`
  }
  const notLoaded = (what: string, e: unknown) => {
    failed(what)
    api.loadFailed(what, e)
  }

  const currentAccount = (): Account | null => {
    const id = api.user()?.id ?? null
    if (id !== (account?.id ?? null)) account = id ? { id, follows: null } : null
    return account
  }

  const places = (): CardPlace[] => {
    const user = api.route().path.startsWith('/browse/') ? currentAccount() : null
    if (user && kept?.user === user.id && kept.results.isConnected && !changes.takeRecords().length) return kept.places
    changes.disconnect()
    kept = null
    const results = user && document.querySelector(RESULTS)
    if (!results) return []
    changes.observe(results, { childList: true, subtree: true, characterData: true, attributeFilter: ['href'] })
    const bodies = [...results.querySelectorAll('.project-card-container')]
    const found = bodies.flatMap((body) => {
      const card = body.parentElement
      const parent = body.querySelector(ACTIONS)
      const ref = card && projectRef(card)
      const title = body.querySelector('.project-card-title')?.textContent?.trim()
      return parent && ref && title ? [{ card, parent, before: parent.firstChild, ref, title, key: `${user.id}\n${ref}\n${title}` }] : []
    })
    if (!reported && found.length < bodies.length) {
      reported = true
      api.report('project cards on the browse page have no usable actions area')
    }
    kept = { results, user: user.id, places: found }
    return found
  }

  const draw = () => {
    if (!open || !view) return
    const { phase, projectId, collections, account: owner } = open
    view.draw({
      phase,
      busy: !!writing,
      followed: owner.follows ? owner.follows.has(projectId) : null,
      collections: collections?.map((collection) => ({ collection, contains: collection.projects.includes(projectId) })) ?? null,
      notes: phase === 'ready' ? [open.followsNote, open.collectionsNote, open.note].filter((note) => note !== null) : [],
    })
  }

  const close = () => {
    if (!open) return
    const { opener, tip } = open
    const focused = popoverElement()?.contains(document.activeElement)
    open = null
    popover.refresh()
    opener.setAttribute('aria-expanded', 'false')
    if (opener.isConnected) tip.show()
    if (focused && opener.isConnected) opener.focus({ preventScroll: true })
  }

  const load = async (menu: OpenMenu) => {
    await writing
    if (open !== menu) return
    const { ref } = menu.place
    const [project, collections, follows] = await Promise.allSettled([projectIds.get(ref) ?? loadProjectId(api.publicApi, ref), loadCollections(api, menu.account.id), menu.account.follows ?? loadFollows(api, menu.account.id)])
    if (follows.status === 'fulfilled') menu.account.follows ??= follows.value
    else notLoaded('follows', follows.reason)
    if (collections.status === 'rejected') notLoaded('collections', collections.reason)
    if (project.status === 'rejected') notLoaded('project', project.reason)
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
    if (!menu.place.card.isConnected || projectRef(menu.place.card) !== menu.place.ref || api.user()?.id !== menu.account.id) return close()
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
        await sendFollow(api, projectId, follow)
        if (follow) owner.follows.add(projectId)
        else owner.follows.delete(projectId)
      } catch {
        failed(follow ? 'follow' : 'unfollow')
        owner.follows = null
        try {
          owner.follows = await loadFollows(api, owner.id)
          if (owner.follows.has(projectId) !== follow) menu.note = follow ? strings.followFailed : strings.unfollowFailed
          else menu.note = follow ? strings.nowFollowed : strings.nowUnfollowed
        } catch {
          failed('follows')
          menu.followsNote = strings.followUnknown
        }
      }
    })

  const toggleCollection = (collection: Collection) =>
    act(async (menu) => {
      const add = !collection.projects.includes(menu.projectId)
      try {
        const outcome = await editCollection(api, collection, menu.projectId, add, () => !stopped && api.user()?.id === menu.account.id)
        if (outcome === 'full') menu.note = strings.full({ name: collection.name })
      } catch {
        failed(add ? 'add' : 'remove')
        menu.note = add ? strings.addFailed({ name: collection.name }) : strings.removeFailed({ name: collection.name })
      }
    })

  const popoverElement = () => document.querySelector('[data-modranth-island="quick-actions-menu"]')
  const popover = api.island({
    id: 'quick-actions-menu',
    place: () => (open ? { parent: document.body } : null),
    render(element, onUnmount) {
      if (!open) return
      const { opener, place } = open
      view = createMenu(element, opener, place.title, { follow: toggleFollow, toggle: toggleCollection, openCollections: () => api.openExternal(COLLECTIONS_PAGE), leave: close })
      const onPointer = (event: Event) => {
        const target = event.target as Node
        if (element.contains(target) || opener.contains(target)) return
        close()
        api.after(0, () => {
          if (document.activeElement === document.body && opener.isConnected) opener.focus({ preventScroll: true })
        })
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

  const createTip = (opener: HTMLElement): Tip => {
    let hide: (() => void) | null = null
    return {
      show() {
        if (!hide)
          api.tooltip(opener, strings.tooltip, (fn) => {
            hide = fn
          })
      },
      hide() {
        hide?.()
        hide = null
      },
    }
  }

  const openMenu = (place: CardPlace, opener: HTMLButtonElement, tip: Tip) => {
    const owner = currentAccount()
    if (open?.opener === opener || !owner) return close()
    close()
    open = { place, opener, tip, account: owner, phase: 'loading', projectId: '', collections: null, collectionsNote: null, followsNote: null, note: null }
    tip.hide()
    popover.refresh()
    opener.setAttribute('aria-expanded', 'true')
    draw()
    view?.focus()
    void load(open)
  }

  api.islands<CardPlace>({
    id: 'quick-actions',
    places,
    render(element, place, onUnmount) {
      element.className = 'flex'
      const opener = createOpener(place.title, () => openMenu(place, opener, tip))
      const tip = createTip(opener)
      element.append(opener)
      tip.show()
      buttons++
      onUnmount(() => {
        buttons--
        if (open?.opener === opener) close()
        tip.hide()
      })
    },
  })

  api.onRoute((route) => {
    close()
    if (route.path === page) return
    page = route.path
    reported = false
    projectIds.clear()
  })

  api.onDispose(() => {
    stopped = true
    changes.disconnect()
    close()
  })

  facts = () => ({ ready: true, signedIn: !!account, buttons, open: !!open, collections: open?.collections?.length ?? null, followsKnown: !!account?.follows, writing: !!writing, lastError })
}

const browseCards: StrategyHooks = { ready, snapshot: () => facts() }

const code: ModuleCode = { 'browse-cards': browseCards }

export default code
