import { loaderListName, loaderVersions, type LoaderList, type LoaderVersion } from '../modules/shared/content.ts'
import { Refusal } from './api.ts'
import type { App } from './app.ts'

export const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge', 'neoforge']

export const readGames = async (app: App) => (await app.call<{ versions: Array<{ id: string; type: string }> }>('games')).versions

export async function readLoaders(app: App, loader: string, minecraft: string): Promise<LoaderVersion[]> {
  if (!LOADERS.includes(loader)) throw new Refusal('BAD_REQUEST', `"loader" is one of ${LOADERS.join(', ')}.`)
  if (loader === 'vanilla') return []
  const all = loaderVersions(await app.call<LoaderList>('loaders', { loader: loaderListName(loader) }), minecraft)
  if (!all.length) throw new Refusal('NOT_FOUND', `There is no ${loader} for Minecraft ${minecraft}.`)
  return all
}
