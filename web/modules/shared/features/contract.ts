import type { Anchor, ModuleManifest, ModuleOption, ReadyApi, StrategyManifest } from '../../../loader/src/api.ts'

export type FeatureAnchor = Anchor & { chunk?: string }

export interface FeatureStrategyManifest extends Omit<StrategyManifest, 'anchors'> {
  anchors: FeatureAnchor[]
}

export interface ToggleOption extends ModuleOption {
  kind?: 'toggle'
  live?: boolean
}

export interface ChoiceOption {
  kind: 'choice'
  id: string
  title: string
  default: string
  choices: Array<{ value: string; label: string; swatches?: string[] }>
  live?: boolean
}

export interface ColourOption {
  kind: 'colour'
  id: string
  title: string
  default: string
  live?: boolean
}

export type FeatureOption = ToggleOption | ChoiceOption | ColourOption

export interface FeatureManifest extends Omit<ModuleManifest, 'strategies' | 'options'> {
  strategies: FeatureStrategyManifest[]
  options?: FeatureOption[]
}

export interface IslandPlace {
  parent: Element
  before?: Node | null
}

export interface IslandSpec {
  id: string
  tag?: keyof HTMLElementTagNameMap
  place(): IslandPlace | null
  key?(): string
  render(element: HTMLElement, onUnmount: (fn: () => void) => void): void
}

export interface Island {
  refresh(): void
  remove(): void
}

export interface AppRoute {
  path: string
  fullPath: string
  name: string | null
  params: Readonly<Record<string, string>>
  query: Readonly<Record<string, string | string[]>>
}

export interface RouteTarget {
  path: string
  query?: Record<string, string | string[]>
}

export interface Shortcut {
  key: string
  ctrlOrMeta?: boolean
  shift?: boolean
  whileTyping?: boolean
  run(event: KeyboardEvent): void
}

export interface AppUser {
  id: string
  username: string
  avatarUrl: string | null
}

export interface FeatureHost {
  island(spec: IslandSpec): Island
  route(): AppRoute
  onRoute(fn: (route: AppRoute) => void): () => void
  push(target: RouteTarget): void
  openExternal(url: string): void
  shortcut(shortcut: Shortcut): () => void
  user(): AppUser | null | undefined
  onUser(fn: (user: AppUser | null | undefined) => void): () => void
  callClient<T>(module: string, method: string, ...args: unknown[]): Promise<T>
  value(option: string): string
  onOption(option: string, fn: () => void): () => void
  stored<T>(key: string): T | null
  store(key: string, value: unknown): void
  onDispose(fn: () => void): void
}

export type FeatureApi = ReadyApi & FeatureHost
