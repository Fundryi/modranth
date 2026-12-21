export type Anchor =
  | { kind: 'ipc'; command: string }
  | { kind: 'i18n'; id: string }
  | { kind: 'route'; path: string }
  | { kind: 'component'; name: string }
  | { kind: 'selector'; css: string }
  | { kind: 'text'; value: string }
  | { kind: 'provide'; key: string; fields: string[] }
  | { kind: 'media'; query: string }

export interface StrategyManifest {
  id: string
  usesIpc: boolean
  usesInternals: boolean
  anchors: Anchor[]
  stylesheet?: string
}

export interface ModuleOption {
  id: string
  title: string
  default: boolean
}

export interface ModuleManifest {
  id: string
  title: string
  description: string
  default: 'on' | 'off'
  verifiedOn: string[]
  strategies: StrategyManifest[]
  options?: ModuleOption[]
}

export interface Facts {
  hookVersion: string
  appVersion: string
  os: 'windows' | 'macos' | 'linux'
}

export interface IpcCall {
  command: string
  args: unknown
}

export type IpcAnswer = { value: unknown } | undefined

export interface DataMark {
  element: Element
  value: string
  watch?: Element[]
}

export interface StartApi {
  facts: Facts
  option(id: string): boolean
  answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer): void
  answerHttp(url: string, body: unknown): void
  replaceMediaQuery(query: string, replacement: string): void
  onProvide(key: string, fn: (value: Record<string, unknown>) => void): void
  pinComputed(target: unknown, value: unknown, label?: string): boolean
  wrapGlobal(name: string, wrap: (real: unknown) => unknown): void
  markData(name: string, compute: () => DataMark | null): void
}

export interface ReadyApi extends StartApi {
  rootProvide<T>(key: string): T | undefined
  t(id: string): string
  router: {
    beforeEach(guard: (to: { path: string; name?: string | symbol }) => string | void): () => void
  }
  queryData<T>(key: readonly unknown[]): T | undefined
  onQueryChange(key: readonly unknown[], fn: () => void): () => void
  markHidden(find: () => Element[], tag: string): void
  setRootClass(name: string, on: boolean): void
  report(message: string): void
}

export interface Step {
  done: boolean
  at: number
  reason: string | null
}

export interface LoaderStats {
  strategy: string
  steps: Record<string, Step>
  ipcSeen: number
  ipcAnswered: Record<string, number>
  ipcPassedThrough: Record<string, number>
  fallbackWarningSeen: boolean
  mediaQueries: Record<string, { count: number; shimmed: boolean }>
  mountedAt: number | null
  mountedVia: string | null
  errors: string[]
}

export interface StrategyHooks {
  documentStart?(api: StartApi): void
  ready?(api: ReadyApi): void
  snapshot?(api: ReadyApi, stats: LoaderStats): Record<string, unknown>
}

export type ModuleCode = Record<string, StrategyHooks>

export interface ModuleEntry {
  manifest: ModuleManifest
  code: ModuleCode
  stylesheets: Record<string, string>
}
