export interface Collection {
  id: string
  name: string
  projects: string[]
}

export const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string')

export const isCollection = (value: unknown): value is Collection => {
  const { id, name, projects } = (value ?? {}) as Partial<Collection>
  return typeof id === 'string' && typeof name === 'string' && isStrings(projects)
}
