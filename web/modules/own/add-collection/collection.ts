import { isStrings } from '../../shared/collections.ts'

interface Project {
  id: string
  name: string
  icon_url?: string | null
  project_types: string[]
  loaders: string[]
  game_versions: string[]
}

export const isProject = (value: unknown): value is Project => {
  const { id, name, project_types, loaders, game_versions } = (value ?? {}) as Partial<Project>
  return typeof id === 'string' && typeof name === 'string' && isStrings(project_types) && isStrings(loaders) && isStrings(game_versions)
}

export const collectionId = (text: string): string | null => /(?:^|\/collection\/)([A-Za-z0-9]{8})(?:[/?#]|$)/.exec(text.trim())?.[1] ?? null
