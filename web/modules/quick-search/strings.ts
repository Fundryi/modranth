import type { ChipKind, TypeId } from './tags.ts'

export const strings = {
  title: 'Quick search',
  placeholder: 'Search projects...',
  types: 'Project type',
  allTypes: 'All',
  results: 'Search results',
  recent: 'Recent searches',
  clear: 'Clear',
  clearText: 'Clear text',
  hint: 'Type a name, or a loader, game version, category or project type to filter.',
  noResults: 'No projects found',
  failed: 'Projects could not be loaded',
  projectType: 'Project type',
  remove: (label: string) => `Remove ${label}`,
  searchIn: (text: string, type: string) => (text ? `Search for "${text}" in ${type}` : `Search in ${type}`),
  openPage: (text: string, type: string) => (text ? `Open the ${type} page and search for "${text}"` : `Open the ${type} page`),
  downloads: (count: string) => `${count} downloads`,
}

export const typeNames: Record<TypeId, { one: string; many: string }> = {
  modpack: { one: 'Modpack', many: 'Modpacks' },
  mod: { one: 'Mod', many: 'Mods' },
  resourcepack: { one: 'Resource Pack', many: 'Resource Packs' },
  datapack: { one: 'Data Pack', many: 'Data Packs' },
  shader: { one: 'Shader', many: 'Shaders' },
  server: { one: 'Server', many: 'Servers' },
}

export const pluginName = 'Plugin'

export const kindNames: Record<ChipKind, string> = {
  loader: 'Loader',
  category: 'Category',
  version: 'Game version',
}
