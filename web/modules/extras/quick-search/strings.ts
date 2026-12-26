import { defineTexts } from '../../../loader/src/texts.ts'

export const strings = defineTexts('quick-search', {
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
  remove: 'Remove {label}',
  searchIn: 'Search in {type, select, modpack {Modpacks} mod {Mods} resourcepack {Resource Packs} datapack {Data Packs} shader {Shaders} other {Servers}}',
  searchTextIn: 'Search for "{text}" in {type, select, modpack {Modpacks} mod {Mods} resourcepack {Resource Packs} datapack {Data Packs} shader {Shaders} other {Servers}}',
  openMods: 'Open the Mods page',
  downloads: '{count, plural, other {# downloads}}',
})

export const typeName = defineTexts('quick-search.type', {
  modpack: 'Modpack',
  mod: 'Mod',
  resourcepack: 'Resource Pack',
  datapack: 'Data Pack',
  shader: 'Shader',
  server: 'Server',
  plugin: 'Plugin',
})

export const typePlural = defineTexts('quick-search.types', {
  modpack: 'Modpacks',
  mod: 'Mods',
  resourcepack: 'Resource Packs',
  datapack: 'Data Packs',
  shader: 'Shaders',
  server: 'Servers',
})

export const kindNames = defineTexts('quick-search.filter', {
  loader: 'Loader',
  category: 'Category',
  version: 'Game version',
  type: 'Project type',
})
