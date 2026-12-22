import type { ReadyApi } from '../../../loader/src/api.ts'

export type {
  Anchor as FeatureAnchor,
  AppRoute,
  AppUser,
  ChoiceOption,
  ColourOption,
  Island,
  IslandPlace,
  IslandSpec,
  ModuleManifest as FeatureManifest,
  ModuleOption as FeatureOption,
  RouteTarget,
  Shortcut,
  StrategyManifest as FeatureStrategyManifest,
  ToggleOption,
} from '../../../loader/src/api.ts'

export type FeatureHost = Pick<ReadyApi, 'island' | 'route' | 'onRoute' | 'push' | 'openExternal' | 'shortcut' | 'user' | 'onUser' | 'callClient' | 'value' | 'onOption' | 'stored' | 'store' | 'onDispose'>

export type FeatureApi = ReadyApi
