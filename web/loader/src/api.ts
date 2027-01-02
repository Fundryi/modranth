import type { Jobs } from './job.ts'

export type Os = 'windows' | 'macos' | 'linux'

export type Anchor = { os?: Os; bundleOnly?: boolean; chunk?: string } & (
  | { kind: 'ipc'; command: string }
  | { kind: 'i18n'; id: string }
  | { kind: 'route'; path: string }
  | { kind: 'component'; name: string }
  | { kind: 'selector'; css: string }
  | { kind: 'text'; value: string }
  | { kind: 'provide'; key: string; fields: string[] }
  | { kind: 'media'; query: string }
)

interface StrategyManifest {
  id: string
  when?: { option: string; is: boolean }
  usesIpc: boolean
  usesInternals: boolean
  needsAppBeforeMount?: boolean
  anchors: Anchor[]
  stylesheet?: string
}

interface OptionBase {
  id: string
  title: string
  live?: boolean
}

export interface ToggleOption extends OptionBase {
  kind?: 'toggle'
  default: boolean
}

interface ChoiceOption extends OptionBase {
  kind: 'choice'
  default: string
  choices: Array<{ value: string; label: string; swatches?: string[] }>
}

interface ColourOption extends OptionBase {
  kind: 'colour'
  default: string
}

export type ModuleOption = ToggleOption | ChoiceOption | ColourOption

export interface ModuleManifest {
  id: string
  title: string
  description: string
  default: 'on' | 'off'
  startsLive?: boolean
  experimental?: boolean
  os?: Os[]
  verifiedOn: string[]
  strategies: StrategyManifest[]
  options?: ModuleOption[]
  clientCalls?: string[]
  clientRequests?: string[]
  appCommands?: string[]
  programJobs?: string[]
  earlyReads?: string[]
}

export type Marks = Readonly<Record<string, Element>>

export interface IslandPlace {
  parent: Element
  before?: Node | null
  marks?: Marks
}

export interface IslandMissing {
  missing: string
}

export interface IslandSpec {
  id: string
  pages?: RegExp
  tag?: keyof HTMLElementTagNameMap
  place(): IslandPlace | IslandMissing | null
  key?(): string
  render(element: HTMLElement, onUnmount: (fn: () => void) => void): void
}

export interface KeyedPlace {
  parent: Element
  before: Node | null
  key: string
  marks?: Marks
}

export interface IslandsSpec<P extends KeyedPlace> {
  id: string
  pages?: RegExp
  places(): P[]
  render(element: HTMLElement, place: P, onUnmount: (fn: () => void) => void): void
}

export interface Island {
  refresh(): void
  remove(): void
}

export interface AppRoute {
  path: string
  params: Readonly<Record<string, string>>
  query: Readonly<Record<string, string | string[]>>
  hash: string
}

export interface RouteTarget {
  path: string
  query?: Record<string, string | string[]>
  hash?: string
}

export interface Shortcut {
  key: string
  ctrlOrMeta?: boolean
  whileTyping?: boolean
  when?(event: KeyboardEvent): boolean
  run(event: KeyboardEvent): void
}

export interface AppUser {
  id: string
  username: string
  avatarUrl: string | null
}

export interface PublicApi {
  get<T>(path: string): Promise<T>
  getMany<T>(path: string, ids: readonly string[]): Promise<T[]>
}

export type Preset = 'no-ads' | 'keep-ads' | 'nothing'

export interface Facts {
  hookVersion: string
  appVersion: string
  os: Os
  preset: Preset
  badStarts: number
}

export interface IpcCall {
  command: string
  args: unknown
}

export type IpcAnswer = { value: unknown } | undefined

export type LaterAnswer = (() => unknown) | null

export interface DataMark {
  element: Element
  value: string
  within: Element
  watch: Element[]
}

export interface StartApi {
  facts: Facts
  option(id: string): boolean
  value(option: string): string
  remembered(name: string): boolean
  answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer): void
  answerLater(command: string, answer: (call: IpcCall) => Promise<LaterAnswer> | undefined): void
  answerHttp(url: string, body: unknown): void
  replaceMediaQuery(query: string, replacement: string): void
  onProvide(key: string, fn: (value: Record<string, unknown>) => void): void
  pinComputed(target: unknown, value: unknown, label?: string): boolean
  wrapGlobal(name: string, wrap: (real: unknown) => unknown): void
  markData(name: string, compute: () => DataMark | null): void
  addStyle(css: string, isFirst?: boolean): () => void
}

export interface AppQuery {
  queryKey?: readonly unknown[]
  queryFn?: unknown
  retry?: unknown
}

export interface AppSettings {
  show_play_time: boolean
  memory: { maximum: number }
  custom_env_vars: Array<[name: string, value: string]>
}

export interface ReadyApi extends StartApi {
  rootProvide<T>(key: string): T | undefined
  t(id: string): string
  router: {
    beforeEach(guard: (to: { path: string; fullPath: string }) => string | void | Promise<void>): () => void
    replace(path: string): void
  }
  queryListLength(key: readonly unknown[], field: string): number | null
  queryFailed(key: readonly unknown[]): boolean
  onQueryChange(key: readonly unknown[], fn: () => void): () => void
  contentQuery<T>(key: readonly unknown[]): T | undefined
  refreshQuery(key: readonly unknown[]): void
  changeQueries(change: (query: AppQuery, keep: (key: readonly unknown[], value: unknown) => void) => AppQuery): () => void
  appSetting<K extends keyof AppSettings>(name: K): AppSettings[K] | undefined
  saveAppSetting(name: 'app_zoom', value: number): Promise<void>
  onDomChange(fn: () => void): () => void
  remember(name: string, on: boolean): void
  after(ms: number, fn: () => void): () => void
  markHidden(find: () => Element[], tag: string, pages?: RegExp): void
  markAttribute(find: () => Element[], name: string, value: string, pages?: RegExp): void
  setRootClass(name: string, on: boolean): void
  report(message: string): void
  loadFailed(what: string, e: unknown): void
  unavailable(reason: string | null): void
  notNeeded(reason: string | null): void
  island(spec: IslandSpec): Island
  islands<P extends KeyedPlace>(spec: IslandsSpec<P>): Island
  route(): AppRoute
  onRoute(fn: (route: AppRoute) => void): () => void
  push(target: RouteTarget): void
  openExternal(url: string): void
  shortcut(shortcut: Shortcut): () => void
  user(): AppUser | null | undefined
  onUser(fn: (user: AppUser | null | undefined) => void): () => void
  callClient<T>(module: string, method: string, ...args: unknown[]): Promise<T>
  requestClient(method: string, path: string): Promise<unknown>
  appCommand<T>(command: string, args: Record<string, unknown>): Promise<T>
  beforeCommand(command: string, wait: (args: unknown) => Promise<unknown> | null): void
  gateCommand(command: string, gate: (args: unknown) => Promise<((isDone: boolean) => void) | void> | null): void
  afterCommand(command: string, sent: (args: unknown) => ((answer: unknown) => void) | void): void
  jobs: Jobs | null
  askEarly<T>(command: string, args: Record<string, unknown>, isRead?: boolean): Promise<T | null>
  componentProvide<T>(key: string): T | undefined
  componentProps<T>(fits: (props: Readonly<Record<string, unknown>>) => boolean): T | undefined
  tooltip(element: HTMLElement, text: string, onUnmount: (fn: () => void) => void, panelClass?: string): void
  publicApi: PublicApi
  onOption(option: string, fn: () => void): () => void
  stored<T>(key: string): T | null
  store(key: string, value: unknown): void
  onStored(key: string, fn: () => void): () => void
  onDispose(fn: () => void): () => void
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
  httpAnswered: Record<string, number>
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

export interface SavedSetting {
  module: string
  key: string
  default: unknown
  read(value: unknown): { value: unknown; ignored: number } | null
}

export interface ModuleEntry {
  manifest: ModuleManifest
  code: ModuleCode
  stylesheets: Record<string, string>
  optionsView?: OptionsView
}

export interface OptionsView {
  css: string
  render(doc: Document, onChange: (option: string, value: string) => void): { element: HTMLElement; update(values: Record<string, string>, on: boolean): void }
}
