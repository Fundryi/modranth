import { compareVersions } from '../../../loader/src/facts.ts'
import { strings } from './strings.ts'

export interface Support {
  game_versions: string[]
  loaders: string[]
}

export interface Target {
  gameVersion: string
  loader: string
}

export interface Misfit {
  label: string
  why: string
}

const RELEASE = /^\d+(\.\d+)+$/
const LISTED = 3
const LOADER_NAMES: Record<string, string> = { neoforge: 'NeoForge', liteloader: 'LiteLoader', modloader: 'ModLoader' }
const ALSO_RUNS: Record<string, string[]> = { quilt: ['fabric'] }

const loaderName = (loader: string): string => LOADER_NAMES[loader] ?? loader.charAt(0).toUpperCase() + loader.slice(1)

function gameVersionLabel(first: string | undefined, last: string | undefined, runs: string): string {
  if (!first || !last || !RELEASE.test(runs)) return strings.notFor(runs)
  if (compareVersions(last, runs) < 0) return first === last ? strings.onlyFor(last) : strings.upTo(last)
  if (compareVersions(first, runs) > 0) return first === last ? strings.onlyFor(first) : strings.from(first)
  return strings.notFor(runs)
}

export function misfit(support: Support, target: Target, type: string): Misfit | null {
  if (!support.game_versions.includes(target.gameVersion)) {
    const releases = support.game_versions.filter((version) => RELEASE.test(version)).sort(compareVersions)
    const first = releases[0]
    const last = releases.at(-1)
    const listed = releases.length > LISTED ? strings.range(first ?? '', last ?? '') : strings.list(releases.length ? releases : support.game_versions)
    return { label: gameVersionLabel(first, last, target.gameVersion), why: strings.why(`Minecraft ${listed}`, target.gameVersion) }
  }
  if (type !== 'mod' || !support.loaders.length) return null
  if ([target.loader, ...(ALSO_RUNS[target.loader] ?? [])].some((loader) => support.loaders.includes(loader))) return null
  const names = strings.list(support.loaders.map(loaderName))
  return { label: strings.onlyFor(names), why: strings.why(names, loaderName(target.loader)) }
}
