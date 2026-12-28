import { quoted, Refusal, type Args, type Hand, type Once } from './api.ts'
import { looking, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { APP } from './consent.ts'
import { ensureInTime, ensureNotInUse, ensureClosed } from './guards.ts'
import { readInstance, type AppInstance, type Sandbox, type Shared } from './instances.ts'
import { JAVA_MAJORS, nameOfJava, readJavas, readKnownJavas, samePath, type Java } from './javas.ts'
import { changeValue, dropAfter, dropSteps, expectValue, forget, lastStep, mark, noteFor, settleValue, stateOfValue, undoing, USERS, valuesOf, writeValues } from './kept.ts'
import { isEveryday, kindOf, nameOfKind, type Everyday, type Kind } from './kinds.ts'
import { HOOKS, launchLines, readHook, readVariables, showLaunch, type LaunchSettings, type Variable } from './launch.ts'
import { hiddenAlready, showArgs } from './private.ts'
import { REPLACED } from './secrets.ts'
import { forgetServers } from './servers.ts'
import { argsText, ensureJava, javaLines, readJavaArgs, readJavaPath } from './setup.ts'
import { strings } from './ui/strings.ts'

type HookKey = (typeof HOOKS)[number]
type Hooks = Record<'pre_launch' | 'wrapper' | 'post_exit', string | null>

interface AppSettings extends Record<string, unknown> {
  memory: { maximum: number }
  hooks: Hooks
  sandbox: Sandbox
  extra_launch_args: string[]
  custom_env_vars: Variable[]
  game_resolution: [number, number]
}

interface Place {
  instance: AppInstance | null
  settings: AppSettings
}

interface Wish {
  raw: unknown
  notes?: string[]
  extra?: unknown
}

interface Setting {
  id: string
  name: string
  about: string
  kind: Everyday | Once['action']
  choices?: string[]
  isPrivate?: boolean
  isRewritten?: boolean
  read(place: Place): unknown
  show(raw: unknown, place: Place): string | Promise<string>
  parse(text: string, now: unknown, place: Place): Wish | Promise<Wish>
  lines?(next: unknown, now: unknown): string[]
  write(next: unknown, place: Place, args: Args, note: () => void, extra?: unknown): Promise<unknown>
  shown?: unknown[][]
}

type Shape = Pick<Setting, 'show' | 'parse' | 'choices'>
type More = Partial<Pick<Setting, 'kind' | 'isPrivate' | 'lines'>> & { notes?: (next: unknown, place: Place) => string[] | Promise<string[]> }

export const SETTING = 'setting:'
export const APP_ENTRY = {
  id: ':app',
  get name() {
    return nameOfKind('app')
  },
}
const NOWHERE = { id: '', name: '' } as AppInstance
const FAVORITES = 'group:favorites'
const ALL_THAT_IS_LEFT = 'These changes are not known one by one, so all that is left goes back at once.'
const DEFAULT = 'default'
const NONE = 'none'
const LEAST_MEMORY = 512
const GIBIBYTE = 1024 ** 3
const HOOK_FIELDS = { preLaunch: 'pre_launch', wrapper: 'wrapper', postExit: 'post_exit' } as const satisfies Record<HookKey, keyof Hooks>
const NEXT_START = 'The app shows this only after its next start.'
const SHOWN_AT_THE_START = new Set(['theme', 'locale', 'app_zoom', 'default_page', 'hide_nametag_skins_page', 'advanced_rendering', 'native_decorations', 'toggle_sidebar', 'sync_theme_across_devices', 'sync_behavior_across_devices', 'sync_features_across_devices', 'show_files_tab_in_instances', 'show_worlds_tab_in_instances', 'show_screenshots_tab_in_instances', 'show_skin_selector_in_sidebar', 'show_jump_in', 'always_show_copy_details', 'hide_installed_modpacks', 'refocus_on_game_close', 'compact_instance_cards', 'show_play_time', 'warn_on_unknown_modpacks', 'skip_non_essential_warnings', 'developer_mode'])
const SYNCED: Record<string, string[]> = {
  sync_theme_across_devices: ['theme'],
  sync_behavior_across_devices: ['refocus_on_game_close', 'compact_instance_cards', 'show_play_time', 'warn_on_unknown_modpacks', 'skip_non_essential_warnings', 'hide_on_process_start', 'toggle_sidebar', 'hide_nametag_skins_page'],
  sync_features_across_devices: ['show_jump_in', 'show_files_tab_in_instances', 'show_worlds_tab_in_instances', 'show_screenshots_tab_in_instances', 'show_skin_selector_in_sidebar'],
}
const SHARED: Array<{ id: string; option: Shared; what: string }> = [
  { id: 'share_game_options', option: 'game_options', what: 'the settings of the game' },
  { id: 'share_command_history', option: 'command_history', what: 'the command history' },
  { id: 'share_server_list', option: 'multiplayer_servers', what: 'the server list' },
  { id: 'share_hotbars', option: 'creative_hotbars', what: 'the saved creative hotbars' },
  { id: 'share_screenshots', option: 'screenshots', what: 'the screenshots, in one gallery' },
  { id: 'share_resource_packs', option: 'resource_packs', what: 'the resource packs' },
]

const bad = (text: string) => new Refusal('BAD_REQUEST', text)
const isEmpty = (raw: unknown) => raw === '' || (Array.isArray(raw) && !raw.length)
const plain = (raw: unknown): string => (raw === null || raw === undefined ? DEFAULT : isEmpty(raw) ? NONE : String(raw))
const listOf = (text: string): string[] => (text === NONE ? [] : text.split(',').map((one) => one.trim()).filter(Boolean))

const words = (choices: Record<string, unknown>): Shape => ({
  choices: Object.keys(choices),
  show: (raw) => Object.keys(choices).find((word) => choices[word] === (raw ?? null)) ?? plain(raw),
  parse(text) {
    if (!Object.hasOwn(choices, text)) throw bad(`"value" is one of ${Object.keys(choices).join(', ')}.`)
    return { raw: choices[text] }
  },
})
const word = (...choices: string[]): Shape => words(Object.fromEntries(choices.map((one) => [one, one])))
const ON_OFF = words({ true: true, false: false })
const ON_OFF_DEFAULT = words({ true: true, false: false, default: null })

const number = (least: number, most: number): Shape => ({
  show: plain,
  parse(text) {
    const raw = /^\d{1,9}$/.test(text) ? Number(text) : NaN
    if (!(raw >= least && raw <= most)) throw bad(`"value" is a whole number from ${least} to ${most}.`)
    return { raw }
  },
})

const size = (canBeDefault: boolean): Shape => ({
  show: (raw) => (Array.isArray(raw) ? raw.join('x') : DEFAULT),
  parse(text) {
    if (canBeDefault && text === DEFAULT) return { raw: null }
    const raw = /^(\d{1,5})\s*[x\u00d7]\s*(\d{1,5})$/i.exec(text)?.slice(1).map(Number)
    if (!raw?.every((side) => side > 0 && side <= 65535)) throw bad(`"value" is width x height in pixels, like 1920x1080${canBeDefault ? ', or default' : ''}.`)
    return { raw }
  },
})

const LOCALE: Shape = {
  show: plain,
  parse(text) {
    if (!/^[a-z]{2,3}(?:-[A-Za-z\d]{2,8})*$/.test(text)) throw bad('"value" is the code of a language, like en-US or de-DE.')
    return { raw: text, notes: ['The app has only some languages, and stays English when it does not have this one.'] }
  },
}

function memoryShape(app: App): Shape {
  return {
    show: plain,
    async parse(text, now) {
      const kilobytes = await app.call<number>('computerMemory').catch(() => 0)
      const all = kilobytes ? Math.floor(kilobytes / 1024) : 1024 * 1024
      const { raw } = await number(LEAST_MEMORY, all).parse(text, now, {} as Place)
      return { raw, ...(kilobytes && (raw as number) > all / 2 && { notes: [`That is more than half of the ${all} MiB of this computer. With too little left for the system, everything gets slow or the game is closed.`] }) }
    },
  }
}

function folderShape(app: App, canBeDefault: boolean): Shape {
  const shownOf = async (raw: unknown, { instance }: Place) => (Array.isArray(raw) ? showArgs(app, instance?.id ?? '', raw as string[]) : [])
  return {
    show: async (raw, place) => (isEmpty(raw) || raw === null || raw === undefined ? plain(raw) : (await shownOf(raw, place)).join(', ')),
    async parse(text, now, place) {
      if (text === DEFAULT) return { raw: canBeDefault ? null : [] }
      const shown = await shownOf(now, place)
      return { raw: listOf(text).map((one) => {
        if (!REPLACED.test(one)) {
          if (!/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(one) || /\p{Cc}/u.test(one)) throw bad(`${quoted(one)} is not the whole path of a folder.`)
          return one
        }
        const fits = shown.flatMap((path, i) => (path === one ? [(now as string[])[i] ?? ''] : []))
        if (fits.length !== 1 || !fits[0]) throw new Refusal('REFUSED', `${quoted(one)} stands for something private that was replaced before you saw it, and it does not fit to what is there now. Only the user can write it.`)
        return fits[0]
      }) }
    },
  }
}

const linesFor = (name: string, showReal: (raw: unknown) => string) => (next: unknown) => [strings.settingLine({ name, value: next === null ? strings.javaDefault : isEmpty(next) ? strings.javaNone : showReal(next) })]

const SANDBOX = [
  { key: 'mode', id: 'sandbox', name: 'Sandbox', about: 'Start the game in a sandbox, so that a harmful mod reaches less of the computer. unrecognized: only with a mod that is not from Modrinth.' },
  { key: 'allow_network', id: 'sandbox_network', name: 'Sandbox: network', about: 'Let a game in the sandbox use the internet.' },
  { key: 'allow_downloads', id: 'sandbox_downloads', name: 'Sandbox: Downloads', about: 'Let a game in the sandbox reach the folder Downloads.' },
  { key: 'allow_documents', id: 'sandbox_documents', name: 'Sandbox: Documents', about: 'Let a game in the sandbox reach the folder Documents.' },
  { key: 'extra_paths', id: 'sandbox_folders', name: 'Sandbox: more folders', about: 'More folders a game in the sandbox can reach: whole paths with a comma between them.' },
] as const satisfies ReadonlyArray<{ key: keyof Sandbox; id: string; name: string; about: string }>

function sandboxShape(app: App, key: keyof Sandbox, canBeDefault: boolean): Shape {
  if (key === 'extra_paths') return folderShape(app, canBeDefault)
  if (key !== 'mode') return canBeDefault ? ON_OFF_DEFAULT : ON_OFF
  return words({ never: 'never', unrecognized: 'unrecognized', always: 'always', ...(canBeDefault && { default: null }) })
}

async function sandboxNotes(app: App, next: unknown): Promise<string[]> {
  if (next !== 'always' && next !== 'unrecognized') return []
  const why = await app.call<string | null>('noSandbox').catch(() => null)
  return why ? [`The app says that its sandbox does not work on this computer: ${why}`] : []
}

async function sharingNames(app: App, option: Shared): Promise<string[]> {
  return (await app.call<AppInstance[]>('instances')).flatMap(({ name, synced_options: options }) => (options?.[option] ? [name] : []))
}

function showShared(app: App): void {
  forgetServers(app)
  for (const key of [['instances'], ['instance-synced-options'], ['synced-options'], ['synced-servers', 'list'], ['worlds'], ['synced-packs'], ['app-settings'], ['game-settings', 'synced'], ['screenshots']]) app.api().refreshQuery(key)
}

function settingsOfApp(app: App): Setting[] {
  const save = async (patch: (now: AppSettings) => Partial<AppSettings>, args: Args, note: () => void) => {
    const now = await app.call<AppSettings>('settings')
    return app.change('saveSettings', { settings: { ...now, ...patch(now) } }, args, note)
  }
  const field = (id: string, name: string, about: string, { show, parse, choices }: Shape, { notes, ...more }: More = {}, get = (settings: AppSettings) => settings[id], set = (raw: unknown, _: AppSettings): Partial<AppSettings> => ({ [id]: raw })): Setting => ({
    id, name, about, kind: 'app', show, ...(choices && { choices }), ...more,
    read: ({ settings }) => get(settings) ?? null,
    async parse(text, now, place) {
      const wish = await parse(text, now, place)
      const [flag] = Object.entries(SYNCED).find(([, all]) => all.includes(id)) ?? []
      const comesBack = app.api().user() && (id === 'locale' || (flag && place.settings[flag] === true))
      return { ...wish, notes: [
        ...(wish.notes ?? []),
        ...((await notes?.(wish.raw, place)) ?? []),
        ...(SHOWN_AT_THE_START.has(id) ? [NEXT_START] : []),
        ...(comesBack ? [`The app takes this from the Modrinth account of the user, so it can bring the old value back${flag ? `. ${flag} false stops that` : ''}.`] : []),
      ] }
    },
    write: (raw, _, args, note) => save((now) => set(raw, now), args, note),
  })
  const toggle = (id: string, name: string, about: string, more?: More) => field(id, name, about, ON_OFF, more)
  const hook = (key: HookKey, id: string, name: string, about: string): Setting => field(id, name, about, {
    show: async (raw) => String((await showLaunch(app, '', raw as string | null)) ?? NONE),
    async parse(text, now) {
      if (text === NONE || text === DEFAULT) return { raw: null }
      const { value, isRepaired } = await readHook(app, NOWHERE, text, now as string | null)
      return { raw: value, ...(isRepaired && { notes: ['The paths in this command were put in quotes, because the app would swallow their backslashes or cut them at a space.'] }) }
    },
  }, { kind: 'hooks', isPrivate: true, lines: (next, now) => launchLines({ [key]: next ?? strings.javaNone }, { [key]: now } as unknown as LaunchSettings) }, ({ hooks }) => hooks[HOOK_FIELDS[key]] || null, (raw, { hooks }) => ({ hooks: { pre_launch: hooks.pre_launch ?? '', wrapper: hooks.wrapper ?? '', post_exit: hooks.post_exit ?? '', [HOOK_FIELDS[key]]: raw ?? '' } }))
  const javaOf = (major: number): Setting => ({
    id: `java_${major}`,
    name: `Java ${major}`,
    about: `The Java for every instance that needs Java ${major}: a name from manage_instance do=find_java, the whole path of one, or default to let the app get it.`,
    kind: 'java',
    isRewritten: true,
    read: async () => (await readKnownJavas(app))[major]?.path ?? null,
    show: (raw) => (raw ? nameOfJava({ parsed_version: major, path: String(raw) }) : NONE),
    async parse(text) {
      const wanted = text === NONE ? null : readJavaPath(app, text)
      if (wanted === null) return { raw: null, notes: [`The app then loads a Java ${major} of its own at the next start that needs it.`] }
      const all = await readJavas(app)
      const found = all.find(({ name, path }) => name.toLowerCase() === text.toLowerCase() || samePath(app, path, wanted))
      const isWhole = app.api().facts.os === 'windows' ? /^(?:[a-z]:[\\/]|\\\\)/i.test(wanted) : wanted.startsWith('/')
      if (!found && isWhole && !/\p{Cc}/u.test(wanted)) return { raw: wanted, notes: [`The app has not found this Java by itself. It starts it once to see that it is Java ${major}, only after the user said yes, and saves it only then.`] }
      if (!found) throw new Refusal('NOT_FOUND', `There is no Java "${text}" here. There are: ${all.map(({ name }) => quoted(name)).join(', ')}.`)
      if (found.parsed_version !== major) throw new Refusal('REFUSED', `${quoted(found.name)} is Java ${found.parsed_version}, and the instances here need Java ${major}. For one instance: manage_instance do=edit java_path.`)
      return { raw: found.path }
    },
    lines: (next) => javaLines({ javaPath: next as string | null }),
    async write(next, _, args, note) {
      const java: Java = next ? await ensureJava(app, String(next)) : { parsed_version: major, version: '', architecture: '', path: '' }
      if (java.parsed_version !== major) throw new Refusal('REFUSED', `The app looked at this Java, and it is not Java ${major}.`)
      return app.change('useJava', { javaVersion: java }, args, note).finally(() => app.api().refreshQuery(['system', 'java-versions']))
    },
  })
  const shareAll = ({ id, option, what }: (typeof SHARED)[number]): Setting => ({
    id,
    name: `Share ${what}`,
    about: `Share ${what} between all instances that take part. ${option === 'screenshots' ? '' : 'true, or the name of the instance whose own ones all others get.'}`.trim(),
    kind: 'app',
    choices: ['true', 'false'],
    read: async () => (await app.call<Partial<Record<Shared, boolean>>>('shared'))[option] === true,
    show: String,
    async parse(text, now) {
      const others = await sharingNames(app, option)
      const all = others.length ? [`It counts for ${others.map(quoted).join(', ')}.`] : []
      if (text === 'false') return { raw: false, notes: all }
      const isPlain = text === 'true'
      const base = isPlain ? null : (await app.call<AppInstance[]>('instances')).find(({ name }) => name === text)
      if (!isPlain && !base) throw new Refusal('NOT_FOUND', `"value" is true, false or the name of an instance, and there is no instance "${text}".`)
      if (base && (option === 'screenshots' || now === true)) throw bad(option === 'screenshots' ? '"value" is true or false.' : 'It is shared already. Only when it is switched on can an instance be named.')
      if (isPlain && option !== 'screenshots' && now !== true && !(await app.call<Partial<Record<Shared, boolean>>>('everShared'))[option]) throw bad('Nothing was shared yet, so name the instance whose own ones all others get, as "value". Ask the user which one.')
      return { raw: true, extra: base?.id ?? null, notes: [...all, ...(option === 'screenshots' ? [] : [`${base ? `Those of ${quoted(base.name)}` : 'The ones shared before'} take the place of the own ones in these instances. "Put back" only ends the sharing. The app keeps copies in its folder synced_options, only the user can bring them back.`])] }
    },
    async write(next, _, args, note, extra = null) {
      const base = extra ? await readInstance(app, { id: String(extra) }) : null
      if (base) await ensureClosed(app, base)
      return app.change('shareAll', { option, enabled: next, baseInstanceId: extra }, args, note).finally(() => showShared(app))
    },
  })

  const cacheLimit: Setting = {
    id: 'cache_limit',
    name: 'Cache limit',
    about: 'GiB of mods and packs no instance uses any more that stay on the disk for later, like 5 or 0.5.',
    kind: 'app',
    read: async () => (await app.call<{ cache_limit_bytes: number }>('storeUsage')).cache_limit_bytes,
    show: (raw) => String(Math.round(((raw as number) / GIBIBYTE) * 100) / 100),
    parse(text) {
      const raw = /^\d{1,6}(?:\.\d{1,3})?$/.test(text) ? Math.round(Number(text) * GIBIBYTE) : NaN
      if (!Number.isSafeInteger(raw)) throw bad('"value" is a number of GiB, like 5 or 0.5.')
      return { raw }
    },
    write: (raw, _, args, note) => app.change('limitStore', { bytes: raw }, args, note).finally(() => app.api().refreshQuery(['content-store', 'usage'])),
  }

  return [
    field('theme', 'Theme', 'The colours of the app. More themes: manage_modranth, feature themes.', word('dark', 'light', 'oled', 'retro', 'system')),
    field('locale', 'Language', 'The language of the app, like en-US or de-DE.', LOCALE),
    field('app_zoom', 'Zoom', 'The size of everything in the app, in percent, 50 to 200.', number(50, 200), { notes: (_, { settings }) => ((settings.feature_flags as Record<string, boolean> | undefined)?.app_zoom ? [] : ['The app has its zoom switched off in this version, so this may change nothing.']) }),
    field('default_page', 'First page', 'The page the app starts with.', words({ home: 'Home', library: 'Library' })),
    toggle('advanced_rendering', 'Advanced rendering', 'Blur and other effects that need a graphics card.'),
    toggle('native_decorations', 'Title bar of the system', 'Use the title bar of the system. Not on macOS.'),
    toggle('toggle_sidebar', 'Hide the right sidebar', 'Lets the right sidebar be hidden.'),
    toggle('hide_nametag_skins_page', 'Hide the name on the skins page', 'No name above the figure on the page Skins.'),
    toggle('compact_instance_cards', 'Compact cards', 'Smaller cards in the library.'),
    toggle('show_play_time', 'Playtime', 'Show how long each instance was played.'),
    toggle('show_jump_in', 'Jump back in', 'Show the last worlds and servers on the first page.'),
    toggle('show_files_tab_in_instances', 'Tab Files', 'Show the tab Files in instances.'),
    toggle('show_worlds_tab_in_instances', 'Tab Worlds', 'Show the tab with worlds and servers in instances.'),
    toggle('show_screenshots_tab_in_instances', 'Tab Screenshots', 'Show the tab Screenshots in instances.'),
    toggle('show_skin_selector_in_sidebar', 'Skins in the sidebar', 'Show the choice of skins in the sidebar.'),
    toggle('always_show_copy_details', 'Copy details', 'Always show "Copy details" in the list of downloads.'),
    toggle('hide_installed_modpacks', 'Hide installed modpacks', 'Leave out modpacks in Discover that are installed.'),
    toggle('hide_on_process_start', 'Minimize when the game starts', 'The app gets out of the way when the game starts.'),
    toggle('refocus_on_game_close', 'Come back after the game', 'The app comes to the front when the game closes.'),
    toggle('skip_non_essential_warnings', 'Fewer warnings', 'Skip questions of the app that are not important.'),
    toggle('warn_on_unknown_modpacks', 'Warn about unknown modpacks', 'Ask before a modpack file is installed that Modrinth does not know. It protects from harmful packs.', { kind: 'sandbox', lines: linesFor('Warn about unknown modpacks', String) }),
    toggle('sync_theme_across_devices', 'Theme on all devices', 'Take the theme from the Modrinth account.'),
    toggle('sync_behavior_across_devices', 'Behavior on all devices', 'Take the behavior of the app from the Modrinth account.'),
    toggle('sync_features_across_devices', 'Tabs on all devices', 'Take what is shown from the Modrinth account.'),
    toggle('telemetry', 'Usage data', 'Send usage data to Modrinth.'),
    toggle('discord_rpc', 'Discord status', 'Show in Discord what is played.'),
    toggle('developer_mode', 'Developer mode', 'Show the settings for developers.'),
    field('max_concurrent_downloads', 'Downloads at once', '1 to 10.', number(1, 10)),
    cacheLimit,
    field('max_concurrent_writes', 'Files written at once', '1 to 50.', number(1, 50)),
    field('memory', 'Memory', 'MiB for every instance without a value of its own.', memoryShape(app), {}, ({ memory }) => memory.maximum, (raw, { memory }) => ({ memory: { ...memory, maximum: raw as number } })),
    toggle('force_fullscreen', 'Fullscreen', 'Start games in fullscreen.', { notes: async () => ((await app.call<Partial<Record<Shared, boolean>>>('shared')).game_options ? ['The app shares the settings of the game, so it writes this into all instances that take part.'] : []) }),
    field('game_resolution', 'Window size', 'Width x height of the game window, like 1280x720.', size(false)),
    field('extra_launch_args', 'Java arguments', 'Start arguments of Java for every instance without its own.', {
      show: async (raw) => argsText(await showArgs(app, '', raw as string[])),
      parse: async (text, now) => ({ raw: text === NONE ? [] : ((await readJavaArgs(app, NOWHERE, text, now as string[])) ?? []) }),
    }, { kind: 'java', isPrivate: true, lines: (next) => javaLines({ javaArgs: next as string[] }) }),
    field('custom_env_vars', 'Environment variables', 'For every instance without its own: NAME=value, one per line. All of them, what is left out is removed.', {
      show: async (raw) => ((await showLaunch(app, '', raw as Variable[])) as Variable[]).map((one) => one.join('=')).join('\n') || NONE,
      async parse(text, now) {
        const all = text === NONE || text === DEFAULT ? [] : text.split(/\r?\n/).filter((line) => line.trim()).map((line): Variable => [line.slice(0, Math.max(line.indexOf('='), 0)).trim(), line.slice(line.indexOf('=') + 1)])
        return { raw: (await readVariables(app, NOWHERE, all, now as Variable[])) ?? [] }
      },
    }, { kind: 'environment', isPrivate: true, lines: (next, now) => launchLines({ environment: next as Variable[] }, { environment: now } as LaunchSettings) }),
    hook('preLaunch', 'hook_pre_launch', 'Command before the start', 'Runs before every start of an instance without its own command.'),
    hook('wrapper', 'hook_wrapper', 'Command that starts the game', 'The program that starts the game, in every instance without its own.'),
    hook('postExit', 'hook_post_exit', 'Command after the game', 'Runs after the game was closed, in every instance without its own command.'),
    ...SANDBOX.map(({ key, id, name, about }) => {
      const shape = sandboxShape(app, key, false)
      return field(id, name, about, shape, { kind: 'sandbox', isPrivate: key === 'extra_paths', lines: linesFor(name, (raw) => (Array.isArray(raw) ? raw.join(', ') : String(raw))), notes: (next) => sandboxNotes(app, next) }, ({ sandbox }) => sandbox[key], (raw, { sandbox }) => ({ sandbox: { ...sandbox, [key]: raw } }))
    }),
    ...JAVA_MAJORS.map(javaOf),
    ...SHARED.map(shareAll),
  ]
}

function settingsOfInstance(app: App): Setting[] {
  const of = ({ instance }: Place): AppInstance => {
    if (!instance) throw new Refusal('BAD_REQUEST', 'Name the instance.')
    return instance
  }
  const field = (id: string, name: string, about: string, { show, parse, choices }: Shape, { notes, ...more }: More, get: (instance: AppInstance) => unknown, set: (raw: unknown, instance: AppInstance) => Record<string, unknown>): Setting => ({
    id, name, about, kind: 'instance', show, ...(choices && { choices }), ...more,
    read: (place) => get(of(place)) ?? null,
    async parse(text, now, place) {
      const wish = await parse(text, now, place)
      return { ...wish, notes: [...(wish.notes ?? []), ...((await notes?.(wish.raw, place)) ?? [])] }
    },
    async write(raw, { instance }, args, note) {
      const fresh = await readInstance(app, { id: instance?.id })
      return app.change('edit', { instanceId: fresh.id, editInstance: set(raw, fresh) }, args, note)
    },
  })
  const readGroups = () => app.call<Array<{ id: string; name: string }>>('groups')
  const showGroups = () => {
    for (const key of [['instances', 'groups'], ['instances', 'list']]) app.api().refreshQuery(key)
  }
  const own = (all: string[] = []) => all.filter((id) => id !== FAVORITES)
  const groups: Setting = {
    ...field('groups', 'Groups', 'The groups in the library it is in: names with a comma between them. A new name makes a new group.', { show: plain, parse: () => ({ raw: [] }) }, {}, ({ group_ids: ids }) => own(ids), () => ({})),
    async show(raw) {
      const all = await readGroups()
      return plain((raw as string[]).map((id) => all.find((one) => one.id === id)?.name ?? id).join(', '))
    },
    async parse(text) {
      const all = await readGroups()
      const names = [...new Set(text === DEFAULT ? [] : listOf(text))]
      if (names.some((name) => name.length > 256 || /\p{Cc}/u.test(name))) throw bad('The name of a group is one line of at most 256 characters.')
      const fresh = names.filter((name) => !all.some((one) => one.name === name))
      const ids = names.map((name) => all.find((one) => one.name === name)?.id ?? `new:${name}`)
      if (ids.includes(FAVORITES)) throw bad('For the favorites there is the setting favorite.')
      return { raw: ids, ...(fresh.length && { notes: [`A new group is made: ${fresh.map(quoted).join(', ')}. It stays after "Put back", only empty.`] }) }
    },
  }
  groups.isRewritten = true
  groups.write = async (raw, place, args, note) => {
    const ids: string[] = []
    for (const id of raw as string[]) {
      if (!id.startsWith('new:')) ids.push(id)
      else ids.push((await app.change<{ id: string }>('makeGroup', { name: id.slice(4) }, args)).id)
    }
    const { group_ids: now = [], id } = await readInstance(app, { id: of(place).id })
    return app.change('edit', { instanceId: id, editInstance: { group_ids: [...ids, ...now.filter((one) => one === FAVORITES)] } }, args, note).finally(showGroups)
  }
  const favorite = field('favorite', 'Favorite', 'In the favorites, with a star in the library.', ON_OFF, {}, ({ group_ids: ids = [] }) => ids.includes(FAVORITES), (raw, { group_ids: ids = [] }) => ({ group_ids: [...own(ids), ...(raw ? [FAVORITES] : [])] }))
  const setFavorite = favorite.write
  favorite.write = (...all) => setFavorite(...all).finally(showGroups)

  const TABS = ['files', 'worlds', 'screenshots']
  const tabs = field('tabs', 'Tabs', 'The tabs it shows: names with a comma between them, or none.', {
    choices: [...TABS, NONE],
    show: (raw) => plain(TABS.filter((tab) => (raw as Record<string, boolean> | null)?.[tab]).join(', ')),
    parse(text) {
      const all = listOf(text)
      if (all.some((tab) => !TABS.includes(tab))) throw bad(`"value" is a list of ${TABS.join(', ')}, or none.`)
      return { raw: Object.fromEntries(TABS.map((tab) => [tab, all.includes(tab)])) }
    },
  }, {}, ({ visible_tabs: shown }) => shown && Object.fromEntries(TABS.map((tab) => [tab, shown[tab] === true])), (raw) => ({ visible_tabs: raw }))

  const icon: Setting = {
    id: 'icon',
    name: 'Picture',
    about: 'The whole path of a .png on this computer, or default for none.',
    kind: 'instance',
    isRewritten: true,
    read: (place) => of(place).icon_path || null,
    show: (raw) => (raw ? 'a picture' : DEFAULT),
    parse: (text, now, place) => ({ raw: text === DEFAULT || text === NONE ? null : text, ...(!!now && of(place).icon_config && { notes: ['Its picture was made in the app. "Put back" brings the picture back, but it cannot be edited there any more.'] }) }),
    write: (raw, place, args, note) => app.change('icon', { instanceId: of(place).id, iconPath: raw }, args, note),
  }

  const share = ({ id, option, what }: (typeof SHARED)[number]): Setting => ({
    id,
    name: `Share ${what}`,
    about: `Share ${what} with the other instances that take part.${option === 'creative_hotbars' ? ' shared takes those of the others, own gives its own to all.' : ''}`,
    kind: 'instance',
    choices: ['true', 'false', ...(option === 'creative_hotbars' ? ['shared', 'own'] : [])],
    read: (place) => of(place).synced_options?.[option] === true,
    show: String,
    async parse(text, now, place) {
      const { id: instanceId } = of(place)
      if (text === 'false') return { raw: false, notes: now ? ['It keeps what it has now as its own.'] : [] }
      const isChosen = option === 'creative_hotbars' && ['shared', 'own'].includes(text)
      if (text !== 'true' && !isChosen) throw bad('"value" is true or false.')
      if (now) return { raw: true }
      const { capabilities } = await app.call<{ capabilities: Array<{ option: string; supported: boolean; disabled_reason: string | null }> }>('sharing', { instanceId })
      const can = capabilities.find((one) => one.option === option)
      if (!can?.supported) throw new Refusal('REFUSED', `The app cannot share this here: ${can?.disabled_reason ?? 'this version of the app does not know it.'} For all instances it is switched on without naming an instance.`)
      const { action } = await app.call<{ action: string }>('joining', { instanceId, option })
      if (action === 'requires_resolution' && !isChosen) throw bad('Its own hotbars differ from the shared ones. Ask the user: value=shared takes the shared ones, value=own gives its own to all others.')
      const said = action === 'seed_shared' ? 'Nothing is shared yet, so its own ones are what the others get.' : action === 'merge' ? 'Its own ones and the shared ones are put together, in all instances that take part.' : text === 'own' ? 'Its own ones take the place of the shared ones, in all instances that take part.' : 'The shared ones take the place of its own ones.'
      return { raw: true, extra: isChosen ? (text === 'own' ? 'use_instance' : 'use_synced') : null, notes: option === 'screenshots' ? [] : [`${said} "Put back" only ends the sharing. The app keeps a copy of its own ones in its folder synced_options, only the user can bring it back.`] }
    },
    write: (next, place, args, note, extra = null) => app.change('share', { instanceId: of(place).id, option, enabled: next, resolution: extra }, args, note).then(() => {}).finally(() => showShared(app)),
  })

  return [
    field('fullscreen', 'Fullscreen', 'Start this game in fullscreen. false forces a window at every start.', ON_OFF_DEFAULT, {}, ({ force_fullscreen: on }) => on, (raw) => ({ force_fullscreen: raw })),
    field('window_size', 'Window size', 'Width x height of the game window, like 1280x720, or default.', size(true), {}, ({ game_resolution: sides }) => sides, (raw) => ({ game_resolution: raw })),
    icon,
    field('update_channel', 'Updates', 'Which updates of mods it is shown.', word('release', 'beta', 'alpha'), {}, ({ update_channel: channel }) => channel ?? 'release', (raw) => ({ update_channel: raw })),
    groups,
    favorite,
    tabs,
    ...SHARED.map(share),
    ...SANDBOX.map(({ key, id, name, about }) => field(id, name, about, sandboxShape(app, key, true), { kind: 'sandbox', isPrivate: key === 'extra_paths', lines: linesFor(name, (raw) => (Array.isArray(raw) ? raw.join(', ') : String(raw))), notes: (next) => sandboxNotes(app, next) }, ({ sandbox }) => sandbox?.[key], (raw, { sandbox }) => ({ sandbox: { ...sandbox, [key]: raw } }))),
  ]
}

const allOf = (app: App, isApp: boolean): Setting[] => (isApp ? settingsOfApp(app) : settingsOfInstance(app))
const kindOfSetting = ({ kind }: Setting): Kind => (kind === 'app' || kind === 'instance' ? kind : kindOf(kind as Once['action']))

async function readPlace(app: App, id: string | null): Promise<Place> {
  const [instance, settings] = await Promise.all([id === null ? null : readInstance(app, { id }), app.call<AppSettings>('settings')])
  return { instance, settings }
}

async function carryOut(app: App, setting: Setting, id: string | null, now: unknown, next: unknown, args: Args, extra?: unknown): Promise<void> {
  const place = await readPlace(app, id)
  const entry = (place.instance ?? APP_ENTRY) as AppInstance
  const key = SETTING + setting.id
  const look = async () => setting.read(await readPlace(app, id))
  await changeValue(app, entry, key, now, next, (note) => setting.write(next, place, args, note, extra), look)
  if (id === null) app.api().refreshQuery(['app-settings'])
  const real = await look()
  if (mark(real) === mark(next)) return
  if (!setting.isRewritten || (next === null) !== (real === null)) throw new Refusal('APP_ERROR', `The app did not keep this value of ${quoted(setting.name)}.`)
  if (mark(valuesOf(app, entry.id)[key]?.was) === mark(next)) writeValues(app, entry, Object.fromEntries(Object.entries(valuesOf(app, entry.id)).filter(([one]) => one !== key)))
  else {
    noteFor(args, () => void expectValue(app, entry, key, now, real))
  }
}

export const kindOfKept = (key: string): Kind => (SANDBOX.some(({ id }) => key === SETTING + id) ? 'sandbox' : 'instance')

export interface KeptSetting {
  name: string
  kind: Kind
  read(): Promise<unknown>
  show(raw: unknown): Promise<string>
  put(now: unknown, was: unknown, args: Args): Promise<void>
}

export function keptSetting(app: App, id: string | null, key: string): KeptSetting {
  const setting = allOf(app, id === null).find((one) => SETTING + one.id === key)
  if (!setting) throw new Refusal('REFUSED', 'This version of Modranth does not know this setting.')
  return {
    name: setting.name,
    kind: kindOfSetting(setting),
    read: async () => setting.read(await readPlace(app, id)),
    show: async (raw) => setting.show(raw, await readPlace(app, id)),
    put: (now, was, args) => carryOut(app, setting, id, now, was, args),
  }
}

async function planAppBack(app: App, step: number | null) {
  const steps: Array<{ kept: KeptSetting; now: unknown; was: unknown; change: { do: 'edit'; name: string; file: null; from: string; to: string } }> = []
  const users: Array<{ name: string; why: string }> = []
  const from = step === null ? app : { ...app, step }
  for (const [key, value] of Object.entries(valuesOf(from, APP_ENTRY.id)).reverse()) {
    const kept = keptSetting(app, null, key)
    const now = await kept.read()
    const state = stateOfValue(key, value, now)
    if (state === 'back') writeValues(from, APP_ENTRY, settleValue(valuesOf(from, APP_ENTRY.id), key, now))
    if (state === 'users') users.push({ name: kept.name, why: USERS })
    if (state === 'ours') steps.push({ kept, now, was: value.was, change: { do: 'edit', name: kept.name, file: null, from: await kept.show(now), to: await kept.show(value.was) } })
  }
  return { from, steps, users }
}

async function goBackInApp(app: App, step: number | null, given: Args) {
  const { from, steps, users } = await planAppBack(app, step)
  const args = undoing(given, step)
  const changes: Array<(typeof steps)[number]['change']> = []
  const blocked: typeof users = []
  for (const { kept, now, was, change } of steps) {
    const why = given.until === Infinity ? null : app.consent.whyNot(kept.kind, given)
    try {
      if (why) throw new Refusal('REFUSED', why)
      await kept.put(now, was, args)
      changes.push(change)
    } catch (e) {
      const { code, message } = refusalOf(e)
      if (code === 'LOST') throw e
      blocked.push({ name: kept.name, why: message })
    }
  }
  const open = new Set(blocked.map(({ name }) => name))
  writeValues(from, APP_ENTRY, Object.fromEntries(Object.entries(valuesOf(from, APP_ENTRY.id)).filter(([key]) => open.has(keptSetting(app, null, key).name))))
  if (step !== null) await planAppBack(app, null)
  else if (!open.size) dropSteps(app, APP_ENTRY.id)
  return { changes, blocked: [...blocked, ...users], applied: changes.length > 0 }
}

async function pickLast(app: App) {
  const shown = looking(app)
  for (;;) {
    const { step, more } = lastStep(shown, APP_ENTRY.id)
    const plan = await planAppBack(shown, step)
    if (step === null || plan.steps.length || plan.users.length) return { step, more, plan }
    dropAfter(shown, APP_ENTRY.id, step - 1)
  }
}

export const putBackApp = (app: App, last = false): Promise<string[]> =>
  app.alone(APP_ENTRY.id, async () => {
    const step = last ? (await pickLast(app)).step : null
    if (last) dropAfter(app, APP_ENTRY.id, step)
    return (await goBackInApp(app, step, { until: Infinity })).blocked.map(({ name }) => name)
  })

const sayChange = ({ name, from, to }: { name: string; from: string; to: string }) => `${name}: ${from} to ${to}`

export async function backInApp(app: App, args: Args) {
  const isLast = args.last === true
  const { step, more, plan: { steps, users } } = await app.alone(APP_ENTRY.id, async () => {
    const seen = isLast ? await pickLast(app) : { step: null, more: 0, plan: await planAppBack(looking(app), null) }
    if (args.apply === true && seen.step === null && !seen.plan.steps.length && !seen.plan.users.length) {
      ensureInTime(args)
      forget(app, APP_ENTRY.id)
    }
    return seen
  })
  const changes = steps.map(({ change }) => change)
  const about = isLast ? { when: step === null ? null : new Date(step).toISOString(), what: changes.map(sayChange), more, ...(step === null && changes.length && { notes: [ALL_THAT_IS_LEFT] }) } : {}
  const kinds = [...new Set(steps.map(({ kept }) => kept.kind))]
  app.consent.ensureMay(kinds, args)
  if (args.apply !== true || (!steps.length && !users.length)) return { changes, blocked: users, applied: false, ...about }
  const isOff = app.consent.isOff('app')
  await app.consent.allow([...new Set(kinds.map((kind) => (isEveryday(kind) || isOff ? kind : 'app' as const)))], { id: APP, name: 'the app' }, args)
  return app.alone(APP_ENTRY.id, async () => {
    ensureInTime(args)
    if (isLast) {
      if ((await pickLast(app)).step !== step) throw new Refusal('NOT_READY', 'Something else was changed just now, so nothing was put back. Look at the last change again.')
      dropAfter(app, APP_ENTRY.id, step)
    }
    const answer = await goBackInApp(app, step, args)
    return { ...answer, ...about, ...(isLast && { what: answer.changes.map(sayChange) }) }
  })
}

export function settingHands(app: App): Record<string, Hand> {
  const idOf = ({ id }: Args): string | null => (typeof id === 'string' && id ? id : null)
  return {
    async settings(args) {
      const id = idOf(args)
      const place = await readPlace(app, id)
      return { settings: await Promise.all(allOf(app, id === null).map(async (setting) => {
        const { id: name, name: title, about, choices, isPrivate } = setting
        const row = { id: name, name: title, about, value: await setting.show(await setting.read(place), place), ...(choices && { choices }), ...(!['app', 'instance'].includes(setting.kind) && { risky: true }) }
        return isPrivate ? hiddenAlready(row, 'value') : row
      })) }
    },
    async setting(args) {
      const id = idOf(args)
      const wanted = textOf(args, 'setting')
      const text = textOf(args, 'value').trim()
      const setting = allOf(app, id === null).find((one) => one.id === wanted)
      if (!setting) throw new Refusal('NOT_FOUND', `There is no setting "${wanted}" ${id === null ? 'of the app' : 'of an instance'}. manage_settings without "setting" lists them. Name, memory, versions, Java and start commands of an instance: manage_instance do=edit.`)
      const kind = kindOfSetting(setting)
      const look = async () => {
        const place = await readPlace(app, id)
        if (place.instance && args.apply === true) {
          ensureNotInUse(place.instance)
          await ensureClosed(app, place.instance)
        }
        const now = await setting.read(place)
        const wish = await setting.parse(text, now, place)
        return { place, now, ...wish }
      }
      const show = async (applied: boolean, { place, now, raw, notes = [] }: Awaited<ReturnType<typeof look>>) => {
        const isSame = mark(now) === mark(raw)
        const all = isSame ? ['It is set like this already.'] : notes
        const shown = async (one: unknown) => (setting.id === 'groups' ? plain((one as string[]).filter((group) => group.startsWith('new:')).map((group) => group.slice(4)).concat(await setting.show((one as string[]).filter((group) => !group.startsWith('new:')), place)).filter((name) => name !== NONE).join(', ')) : setting.show(one, place))
        const answer = { applied, name: setting.name, was: await shown(now), now: await shown(raw), ...(isSame && { already: true }), ...(all.length && { notes: all }) }
        return setting.isPrivate ? hiddenAlready(answer, 'was', 'now') : answer
      }
      const queue = id ?? APP_ENTRY.id
      const seen = await app.alone(queue, look)
      app.consent.ensureMay([kind], args)
      const isSame = mark(seen.now) === mark(seen.raw)
      if (args.apply !== true || isSame) return show(args.apply === true, seen)
      const linesOf = ({ raw, now }: typeof seen) => setting.lines?.(raw, now) ?? []
      const lines = linesOf(seen)
      const about = seen.place.instance ?? { id: APP, name: 'the app' }
      if (kind === 'app' || kind === 'instance') await app.consent.allow([kind], about, args)
      else await app.consent.allowOnce({ action: setting.kind as Once['action'], target: queue, name: seen.place.instance?.name ?? strings.allInstances, lines }, args)
      return app.alone(queue, async () => {
        ensureInTime(args)
        const late = await look()
        if (linesOf(late).some((line) => !lines.includes(line)) || mark(late.raw) !== mark(seen.raw)) throw new Refusal('NOT_READY', 'This setting was changed just now, so nothing was changed. Try again.')
        if (mark(late.now) !== mark(late.raw)) await carryOut(app, setting, id, late.now, late.raw, args, late.extra)
        return show(true, seen)
      })
    },
  }
}
