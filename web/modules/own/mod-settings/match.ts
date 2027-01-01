export interface Mod {
  file_name: string
  project?: { id?: string; slug?: string; title: string }
}

export interface ConfigEntry {
  name: string
  type: string
  count?: number | null
}

export interface Found {
  path: string
  file: boolean
}

const FILES = /\.(?:json5?|jsonc|toml|cfg|conf|hocon|properties|ya?ml|ini|txt|css|snbt)$/i
const LOADERS = ['fabric', 'forge', 'neoforge', 'neo', 'quilt', 'merged', 'universal', 'mc', 'minecraft']
const PARTS = ['client', 'common', 'server', 'config', 'configs', 'options', 'settings', 'mixin', 'mixins', 'main', 'general', 'preferences']
const MOST = 4
const INNER = /mixins?$/
const LABELS = /^(?:\[[^\]]*\][^\p{L}\p{N}[]*)+(?=[\p{L}\p{N}])/u

const words = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const isVersion = (word: string) => /^v?(?![23]d$)\d+[a-z]?$|^mc\d/.test(word)

function stem(file: string): string {
  const all = words(file.replace(/(?:\.jar)?(?:\.disabled)?$/i, '').replace(LABELS, ''))
  const isEnd = (word?: string) => !word || LOADERS.includes(word) || isVersion(word)
  const end = all.findIndex((word, i) => i > 0 && (isVersion(word) || (LOADERS.includes(word) && isEnd(all[i + 1]))))
  return all.slice(0, end < 0 ? undefined : end).join('')
}

function namesOf({ file_name, project }: Mod): Set<string> {
  const title = project?.title.replace(LABELS, '').replace(/\s*[([].*$/, '') ?? ''
  const names = [stem(file_name), words(project?.slug ?? '').join(''), words(title).join(''), words(title.replace(/['’]s\b/gi, '')).join('')]
  return new Set(names.filter((name) => name.length > 1 && !LOADERS.includes(name) && !PARTS.includes(name)))
}

function wholeAndShort(entry: ConfigEntry): { whole: string; short: string; inner: boolean } {
  const parts = words(entry.type === 'directory' ? entry.name : entry.name.replace(FILES, ''))
  let end = parts.length
  while (end > 1 && (PARTS.includes(parts[end - 1] ?? '') || /^v\d+$/.test(parts[end - 1] ?? ''))) end--
  return { whole: parts.join(''), short: parts.slice(0, end).join(''), inner: INNER.test(parts.at(-1) ?? '') }
}

const usable = ({ name, type, count }: ConfigEntry) => (type === 'directory' ? count !== 0 : type === 'file' && FILES.test(name))

export function settingsOf(mod: Mod, mods: readonly Mod[], config: readonly ConfigEntry[]): Found[] {
  const own = namesOf(mod)
  const others = new Set(mods.flatMap((other) => (other === mod || (mod.project?.id && other.project?.id === mod.project.id) ? [] : [...namesOf(other)])))
  const mine = config.filter(usable).flatMap((entry) => {
    const { whole, short, inner } = wholeAndShort(entry)
    const fits = own.has(whole) ? !others.has(whole) : own.has(short) && !others.has(whole) && !others.has(short)
    return fits ? [{ entry, inner }] : []
  })
  const shown = mine.some(({ inner }) => !inner) ? mine.filter(({ inner }) => !inner) : mine
  if (shown.length > MOST) return [{ path: 'config', file: false }]
  const files = new Set(shown.flatMap(({ entry }) => (entry.type === 'file' ? [entry.name.replace(FILES, '')] : [])))
  return shown
    .filter(({ entry }) => entry.type === 'file' || !files.has(entry.name))
    .map(({ entry }) => ({ path: `config/${entry.name}`, file: entry.type === 'file' }))
    .sort((a, b) => a.path.localeCompare(b.path))
}
