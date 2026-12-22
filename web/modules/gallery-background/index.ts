import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'

interface Project {
  gallery: Array<{ url?: string; featured?: boolean }>
}

const SLOT = '#background-teleport-target'
const SCROLLED_AWAY_PX = 240

let lastError: string | null = null

function galleryTab(project: string): string {
  const href = CSS.escape(`/project/${project}/gallery`)
  return `.app-viewport a[href=${href}],.app-viewport a[href^=${href}\\?]`
}

function featuredImage(project: Project): string | null {
  const url = project.gallery.find((image) => image.featured)?.url
  if (!url || !URL.canParse(url)) return null
  const { protocol, host } = new URL(url)
  return protocol === 'https:' && host === 'cdn.modrinth.com' ? url : null
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.alt = ''
  image.src = url
  await image.decode()
  return image
}

const banner: StrategyHooks = {
  ready(api) {
    let project: string | null = null
    let image: HTMLImageElement | null = null

    const island = api.island({
      id: 'gallery-background',
      place() {
        if (!image || !project) return null
        if (!document.querySelector(galleryTab(project))) return { missing: 'gallery tab of the project not found' }
        const parent = document.querySelector(SLOT)
        return parent ? { parent } : { missing: 'page background slot not found' }
      },
      render(element, onUnmount) {
        if (!image) return
        element.className = 'modranth-gallery-background-banner'
        element.setAttribute('aria-hidden', 'true')
        element.append(image)
        const scroller = document.querySelector(SLOT)?.parentElement
        if (!scroller) return
        const onScroll = () => {
          element.style.opacity = String(Math.max(0, 1 - scroller.scrollTop / SCROLLED_AWAY_PX))
        }
        onScroll()
        scroller.addEventListener('scroll', onScroll, { passive: true })
        onUnmount(() => scroller.removeEventListener('scroll', onScroll))
      },
    })

    const show = async () => {
      const route = api.route()
      const next = route.path.startsWith('/project/') ? (route.params.id ?? null) : null
      if (next === project) return
      project = next
      image = null
      island.refresh()
      if (!next) return
      try {
        const url = featuredImage(await api.publicApi.get<Project>(`/v2/project/${encodeURIComponent(next)}`))
        if (!url || project !== next) return
        const loaded = await loadImage(url).catch((e: unknown) => {
          lastError = String(e)
          return null
        })
        if (!loaded || project !== next) return
        image = loaded
        island.refresh()
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e)
        api.loadFailed('gallery image', e)
      }
    }
    api.onRoute(show)
    api.onDispose(() => {
      project = null
    })
    void show()
  },
  snapshot() {
    return { banners: document.querySelectorAll('.modranth-gallery-background-banner').length, lastError }
  },
}

const code: ModuleCode = { banner }

export default code
