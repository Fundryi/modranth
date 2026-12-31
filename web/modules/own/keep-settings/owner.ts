import type { Item } from '../../shared/content.ts'

export interface Named {
  title: string
  icon: string | null
}

const PLAIN_WORDS = /(?:[-_.]?(?:options|config|configs|configuration|settings|client|common|server|mixins?|startup))+$/i
const SHORTEST = 4

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const fileName = (path: string) => path.split('/').at(-1) ?? path

export function ownerOf(path: string, items: Item[]): Named {
  return knownOwner(path, items) ?? { title: fileName(path), icon: null }
}

function knownOwner(path: string, items: Item[]): Named | null {
  const shader = /^shaderpacks\/(.+)\.txt$/i.exec(path)?.[1]
  if (shader) {
    const letters = (file: string) => plain(file.replace(/\.(?:zip|disabled)/gi, '')).replace(/r?\d+/g, '')
    const item = items.find((one) => one.project_type === 'shader' && letters(one.file_name) === letters(shader))
    return { title: item?.project?.title ?? shader.replace(/\.zip$/i, ''), icon: item?.project?.icon_url ?? null }
  }
  const parts = path.replace(/^(?:defaultconfigs|kubejs\/config|config)\//i, '').split('/')
  const names = parts.map((part, i) => plain((i === parts.length - 1 ? part.replace(/\.[^.]+$/, '') : part).replace(PLAIN_WORDS, ''))).filter((name) => name.length >= SHORTEST)
  const [first] = names
  if (!first) return null
  let best: { item: Item; score: number; extra: number } | null = null
  for (const item of items) {
    if (!item.project) continue
    const [slug, title] = [plain(item.project.slug ?? ''), plain(item.project.title)]
    const isIn = (name: string) => slug.includes(name) || title.includes(name)
    const isAbout = isIn(first) || (slug.length >= SHORTEST && first.startsWith(slug))
    if (!isAbout) continue
    const score = names.filter(isIn).reduce((sum, name) => sum + name.length, 0) || slug.length
    const extra = Math.min(Math.abs(slug.length - score), Math.abs(title.length - score))
    if (!best || score > best.score || (score === best.score && extra < best.extra)) best = { item, score, extra }
  }
  return best?.item.project ? { title: best.item.project.title, icon: best.item.project.icon_url ?? null } : null
}
