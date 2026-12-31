import { compareVersions } from '../../../loader/src/facts.ts'
import type { Item, Target, Version } from '../../shared/content.ts'
import { clashes, otherPin, type Need, type Needs } from '../../shared/needs.ts'
import { SPEED_MODS, type SpeedMod } from './mods.ts'

export type Listed = Item & { hash?: string; size?: number; embedded_metadata?: { name?: string | null } | null }

export interface Offer {
  mod: SpeedMod
  version: Version
  helper: Version | null
  helperIs: 'off' | 'missing' | null
  safe: boolean
}

export interface Installed {
  wanted: SpeedMod[]
  already: Listed[]
  against: Map<SpeedMod, string>
}

const LOADER_WORDS = ['fabric', 'forge', 'neoforge', 'quilt', 'mc', 'minecraft', 'mod']

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

export function stemOf(path: string): string {
  const words = (path.split('/').at(-1) ?? '').toLowerCase().split(/[^a-z0-9]+/)
  const end = words.findIndex((word) => /^(v|mc)?\d/.test(word) || word === 'jar')
  const name = words.slice(0, end < 0 ? words.length : end)
  while (LOADER_WORDS.includes(name.at(-1) ?? '')) name.pop()
  return name.join('').replace(/^preview/, '')
}

const namesOf = (item: Listed): string[] => [item.project?.slug ?? '', item.embedded_metadata?.name ?? '', stemOf(item.file_name)].map(plain)

export const isNamed = (item: Listed, names: readonly string[]): boolean => namesOf(item).some((name) => name !== '' && names.includes(name))

export const titleOf = (item: Listed): string => item.project?.title ?? (item.embedded_metadata?.name || item.file_name.replace(/(\.jar)?(\.disabled)?$/, '').replace(/[-_+ ]+(v|mc)?\d.*$/i, ''))

export const isBefore = (minecraft: string, version: string | undefined): boolean => !version || compareVersions(minecraft, version) < 0

export function lookAt(mods: Listed[], { loader, gameVersion }: Target): Installed {
  const found = new Map(SPEED_MODS.map((mod) => [mod, mods.find((item) => item.project?.id === mod.project) ?? mods.find((item) => !SPEED_MODS.some(({ project }) => project === item.project?.id) && isNamed(item, mod.names))]))
  const already = [...new Set([...found.values()].filter((item) => item !== undefined))]
  const against = new Map<SpeedMod, string>()
  const wanted = SPEED_MODS.filter((mod) => {
    if (found.get(mod) || !mod.loaders.includes(loader) || !isBefore(gameVersion, mod.before)) return false
    const other = mods.find((item) => item.enabled && isNamed(item, mod.clashes))
    if (other && already.includes(other)) return false
    if (other) against.set(mod, titleOf(other))
    return true
  })
  return { wanted, already, against }
}

const needsOf = (version: Version): Need[] => (version.dependencies ?? []).flatMap((need) => (need.project_id ? [{ project: need.project_id, type: need.dependency_type, version: need.version_id ?? null }] : []))

export const pinsOf = (needs: Needs, fits: Map<string, Version>): Map<string, string> => {
  const all = needs.items.flatMap((item) => (item.enabled ? (needs.needs.get(item.version?.id ?? '') ?? []) : []))
  return new Map([...fits.values()].flatMap(({ id, project_id }) => {
    const pin = otherPin(all, project_id, id)
    return pin ? [[project_id, pin] as const] : []
  }))
}

export function offersFor({ wanted, against }: Installed, needs: Needs, fits: Map<string, Version>, { loader, gameVersion }: Target): { offers: Offer[]; leftOut: Map<string, SpeedMod[]> } {
  const offers: Offer[] = []
  const leftOut = new Map<string, SpeedMod[]>()
  const running = needs.items.filter((item) => item.enabled && item.project)
  for (const mod of wanted) {
    const version = fits.get(mod.project)
    if (!version || offers.some((offer) => offer.mod.clashes.some((name) => mod.names.includes(name)) || mod.clashes.some((name) => offer.mod.names.includes(name)))) continue
    const { helper } = mod
    const hasHelper = helper && isBefore(gameVersion, helper.before)
    const there = hasHelper ? needs.items.filter((item) => (item.project ? item.project.id === helper.project : isNamed(item, [plain(helper.name)]))) : []
    const extra = (hasHelper && !there.length && fits.get(helper.project)) || null
    const other = running.find((item) => [version, ...(extra ? [extra] : [])].some((one) => clashes(needs.needs.get(item.version?.id ?? '') ?? [], one.project_id, one.id) || clashes(needsOf(one), item.project?.id ?? '', item.version?.id)))
    const reason = against.get(mod) ?? (other && titleOf(other))
    if (reason) {
      leftOut.set(reason, [...(leftOut.get(reason) ?? []), mod])
      continue
    }
    const helperIs = !hasHelper || extra || there.some((item) => item.enabled) ? null : there.length ? 'off' : 'missing'
    offers.push({
      mod,
      version,
      helper: extra,
      helperIs,
      safe: mod.safe && !helperIs && version.version_type === 'release' && version.loaders.includes(loader),
    })
  }
  return { offers, leftOut }
}

const uses = ({ needs, has }: Needs, by: Listed, item: Listed): boolean => (needs.get(by.version?.id ?? '') ?? []).some((need) => need.type === 'required' && has(item, need.project))

export function neededStill(needs: Needs, ours: Listed[], byFile: Map<Listed, Listed[]>): Map<Listed, Listed[]> {
  const stays = new Map<Listed, Listed[]>()
  const outside = needs.items.filter((item) => !ours.includes(item))
  for (let again = true; again; ) {
    again = false
    for (const item of ours) {
      if (stays.has(item)) continue
      const users = [...outside, ...stays.keys()].filter((other) => byFile.get(item)?.includes(other) || uses(needs, other, item))
      if (!users.length) continue
      stays.set(item, users)
      again = true
    }
  }
  return stays
}

export function usersFirst(needs: Needs, items: Listed[]): Listed[] {
  const left = [...items]
  return items.flatMap(() => left.splice(Math.max(0, left.findIndex((item) => !left.some((other) => other !== item && uses(needs, other, item)))), 1))
}
