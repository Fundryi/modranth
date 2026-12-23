import type { ModuleOption, OptionsView } from '../api.ts'
import type { OptionValue } from '../settings.ts'
import type { RunState, StatusLine } from '../status.ts'

export type Mode = 'auto' | 'ask'

export interface PanelModule {
  id: string
  title: string
  description: string
  on: boolean
  run: RunState
  options: PanelOption[]
  extra: boolean
  view: OptionsView | null
  clientCalls: string[]
}

export interface PanelOption {
  spec: ModuleOption
  value: OptionValue
}

export interface PanelModel {
  versions: string
  status: StatusLine
  checked: string | null
  readable: boolean
  modules: PanelModule[]
  mode: Mode
  primary: string | null
  canRunStock: boolean
}

export interface PanelActions {
  model(): PanelModel
  setModule(id: string, on: boolean): void
  setOption(module: string, option: string, value: OptionValue): void
  setMode(mode: Mode): void
  runStockOnce(): void
  reset(): void
  primary(): void
  opened(): void
  closed(): void
}
