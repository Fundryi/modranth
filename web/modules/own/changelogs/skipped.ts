import type { Version } from '../../shared/content.ts'

type Named = Pick<Version, 'version_number' | 'game_versions' | 'loaders'>

const PLATFORMS = ['minecraft', 'mc', 'fabric', 'quilt', 'forge', 'neoforge']

const published = (version: Version) => Date.parse(version.date_published)

export function change(version: Named): string {
  const own = version.version_number
    .toLowerCase()
    .split(/[-+_\s]+/)
    .filter((part) => part && !PLATFORMS.includes(part) && !version.loaders.includes(part) && !version.game_versions.includes(part.replace(/^mc/, '')))
  return own.join('-') || version.version_number
}

export function skipped(versions: Version[], since: string, number: string, preferred?: string | null): Version[] {
  const named = versions.filter((version) => version.version_number === number)
  const chosen = named.find((version) => version.id === preferred) ?? named[0]
  if (!chosen) return []
  const seen = new Set([change(chosen)])
  return versions
    .filter((version) => published(version) > Date.parse(since) && published(version) < published(chosen))
    .sort((a, b) => published(b) - published(a))
    .filter((version) => {
      const what = change(version)
      if (seen.has(what)) return false
      seen.add(what)
      return true
    })
}
