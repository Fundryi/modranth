export interface Collection {
  id: string
  name: string
  projects: string[]
}

export interface Project {
  id: string
  name: string
  icon_url?: string | null
  project_types: string[]
  loaders: string[]
  game_versions: string[]
}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string')

export const isCollection = (value: unknown): value is Collection => {
  const { id, name, projects } = (value ?? {}) as Partial<Collection>
  return typeof id === 'string' && typeof name === 'string' && isStrings(projects)
}

export const isProject = (value: unknown): value is Project => {
  const { id, name, project_types, loaders, game_versions } = (value ?? {}) as Partial<Project>
  return typeof id === 'string' && typeof name === 'string' && isStrings(project_types) && isStrings(loaders) && isStrings(game_versions)
}

export const collectionId = (text: string): string | null => /(?:^|\/collection\/)([A-Za-z0-9]{8})(?:[/?#]|$)/.exec(text.trim())?.[1] ?? null
