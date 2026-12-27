import { Refusal } from './api.ts'
import type { App } from './app.ts'

interface LoaderVersion {
  id: string
  stable?: boolean
}

interface Manifest {
  gameVersions: Array<{ id: string; loaders?: LoaderVersion[]; versionGroup?: string | null }>
  versionGroups?: Array<{ id: string; loaders: LoaderVersion[] }>
}

export const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge', 'neoforge']
const MANIFESTS: Record<string, string> = { neoforge: 'neo' }
const EVERY_VERSION = '${modrinth.gameVersion}'

export const readGames = async (app: App) => (await app.call<{ versions: Array<{ id: string; type: string }> }>('games')).versions

export async function readLoaders(app: App, loader: string, minecraft: string): Promise<LoaderVersion[]> {
  if (!LOADERS.includes(loader)) throw new Refusal('BAD_REQUEST', `"loader" is one of ${LOADERS.join(', ')}.`)
  if (loader === 'vanilla') return []
  const { gameVersions, versionGroups } = await app.call<Manifest>('loaders', { loader: MANIFESTS[loader] ?? loader })
  const own = gameVersions.find(({ id }) => id === minecraft)
  const entry = own?.loaders?.length || own?.versionGroup ? own : own && gameVersions.find(({ id }) => id === EVERY_VERSION)
  const all = versionGroups?.find(({ id }) => id === entry?.versionGroup)?.loaders ?? entry?.loaders ?? []
  if (!all.length) throw new Refusal('NOT_FOUND', `There is no ${loader} for Minecraft ${minecraft}.`)
  return all
}
