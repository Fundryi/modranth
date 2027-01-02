import { compareVersions } from '../../../loader/src/facts.ts'
import { listed } from '../../../loader/src/texts.ts'
import { loaderName, loadersFor, type Target } from '../../shared/content.ts'
import { strings } from './strings.ts'

export interface Support {
  game_versions: string[]
  loaders: string[]
}

type Fits = 'onlyFor' | 'upTo' | 'from' | 'notFor'

export type Misfit = { runs: string } & ({ fits: Fits; version: string; supported: string[]; range: boolean } | { fits: 'onlyForLoaders'; loaders: string[] })

const RELEASE = /^\d+(\.\d+)+$/
const LISTED = 3

function closest(first: string | undefined, last: string | undefined, runs: string): { fits: Fits; version: string } {
  if (!first || !last || !RELEASE.test(runs)) return { fits: 'notFor', version: runs }
  if (compareVersions(last, runs) < 0) return { fits: first === last ? 'onlyFor' : 'upTo', version: last }
  if (compareVersions(first, runs) > 0) return { fits: first === last ? 'onlyFor' : 'from', version: first }
  return { fits: 'notFor', version: runs }
}

export function misfit(support: Support, target: Target, type: string): Misfit | null {
  if (!support.game_versions.includes(target.gameVersion)) {
    const releases = support.game_versions.filter((version) => RELEASE.test(version)).sort(compareVersions)
    return { ...closest(releases[0], releases.at(-1), target.gameVersion), supported: releases.length ? releases : support.game_versions, range: releases.length > LISTED, runs: target.gameVersion }
  }
  if (type !== 'mod' || !support.loaders.length) return null
  if (loadersFor(target.loader).some((loader) => support.loaders.includes(loader))) return null
  return { fits: 'onlyForLoaders', loaders: support.loaders.map(loaderName), runs: loaderName(target.loader) }
}

export const labelOf = (found: Misfit): string => (found.fits === 'onlyForLoaders' ? strings.onlyForLoaders({ loaders: listed(found.loaders) }) : strings[found.fits]({ version: found.version }))

export function reasonOf(found: Misfit): string {
  const { runs } = found
  if (found.fits === 'onlyForLoaders') return strings.supportsLoaders({ loaders: listed(found.loaders), runs })
  const { supported, range } = found
  return range ? strings.supportsRange({ first: supported[0] ?? '', last: supported.at(-1) ?? '', runs }) : strings.supportsVersions({ versions: listed(supported), runs })
}

export const updateReasonOf = (found: Misfit): string =>
  found.fits === 'onlyForLoaders' ? strings.onlyForLoadersNow({ loaders: listed(found.loaders), runs: found.runs }) : strings[`${found.fits}Now` as const]({ version: found.version, runs: found.runs })
