import { quoted, Refusal } from './api.ts'
import type { App } from './app.ts'
import { readCommand, splitLine, type Place } from './command-line.ts'
import type { AppInstance } from './instances.ts'
import { mark } from './kept.ts'
import { showArgs } from './private.ts'
import { hideInLines, isSecretName, REPLACED } from './secrets.ts'
import { strings } from './ui/strings.ts'

export type Variable = [name: string, value: string]

export interface LaunchSettings {
  environment: Variable[] | null
  preLaunch: string | null
  wrapper: string | null
  postExit: string | null
}

interface AppSettings {
  hooks?: AppInstance['hooks']
  custom_env_vars?: Variable[] | null
  sandbox?: AppInstance['sandbox']
}

export type LaunchKey = keyof LaunchSettings
type HookKey = Exclude<LaunchKey, 'environment'>

const FIELDS = { preLaunch: 'pre_launch', wrapper: 'wrapper', postExit: 'post_exit' } as const satisfies Record<HookKey, string>
export const HOOKS = Object.keys(FIELDS) as HookKey[]
export const LAUNCH_SETTINGS: LaunchKey[] = ['environment', ...HOOKS]
const OF_THE_APP = 'default'
const HIDDEN = '{REDACTED}'
const REPAIRED = 'The paths in this command were put in quotes, because the app would swallow their backslashes or cut them at a space. What is saved stands in the change.'
const NOTES: Record<HookKey, string> = {
  preLaunch: 'The game waits until this command is done, at every start. If it ends with anything but 0, the game does not start.',
  wrapper: 'The game is started through this program every time. Without the program, or if it fails, the game does not start.',
  postExit: 'It runs only when the user closes the game himself: not after a crash, and often not when an AI closes the game. Nobody sees if it fails.',
}
const ROBOCOPY = 'robocopy ends with 1 when it has copied something, and that stops the start of the game. Let the user put it into a .cmd file that ends with "exit /b 0", and start that.'

export const placeholder = (text: string) => new Refusal('REFUSED', `${quoted(text)} stands for something private that was replaced before you saw it, and it does not fit to what is there now. Only the user can write it, in the settings of the instance.`)

export const launchOf = ({ custom_env_vars: environment, hooks }: AppInstance): LaunchSettings => ({
  environment: environment ?? null,
  preLaunch: hooks?.pre_launch || null,
  wrapper: hooks?.wrapper || null,
  postExit: hooks?.post_exit || null,
})

export function launchPatch<K extends LaunchKey>(key: K, value: LaunchSettings[K], instance: AppInstance): Record<string, unknown> {
  if (key === 'environment') return { custom_env_vars: value }
  const now = launchOf(instance)
  return { hooks: { ...Object.fromEntries(HOOKS.map((hook) => [FIELDS[hook], now[hook] ?? ''])), [FIELDS[key as HookKey]]: value ?? '' } }
}

const wordsIn = (command: string): string[] => splitLine(command)?.map(({ raw }) => raw) ?? command.split(/\s+/)

async function showWords(app: App, id: string, command: string): Promise<string[]> {
  const words = wordsIn(command)
  const shown = await showArgs(app, id, words)
  return shown.map((word, i) => (/^--?[\w-]+$/.test(words[i - 1] ?? '') && isSecretName(words[i - 1] ?? '') && !/^-/.test(word) ? HIDDEN : hideInLines(word)))
}

async function showVariables(app: App, id: string, all: Variable[]): Promise<Variable[]> {
  const shown = await showArgs(app, id, all.map((one) => one.join('=')))
  return all.map(([name], i) => [name, shown[i]?.startsWith(`${name}=`) ? shown[i].slice(name.length + 1) : HIDDEN])
}

export async function showLaunch(app: App, id: string, value: Variable[] | string | null): Promise<Variable[] | string | null> {
  if (value === null) return null
  return typeof value === 'string' ? (await showWords(app, id, value)).join(' ') : showVariables(app, id, value)
}

export async function describeLaunch(app: App, instance: AppInstance) {
  const now = launchOf(instance)
  return Object.fromEntries(await Promise.all(LAUNCH_SETTINGS.map(async (key) => [key, await showLaunch(app, instance.id, now[key])])))
}

async function withReal(app: App, id: string, wanted: string, now: string | null): Promise<string> {
  const words = wordsIn(wanted)
  if (!words.some((word) => REPLACED.test(word))) return wanted
  const real = now === null ? [] : wordsIn(now)
  const shown = now === null ? [] : await showWords(app, id, now)
  return words.map((word, at) => {
    if (!REPLACED.test(word)) return word
    const fits = shown.flatMap((one, i) => (one === word ? [i] : []))
    const near = fits.filter((i) => shown[i - 1] === words[at - 1])
    const found = new Set((near.length ? near : fits).map((i) => real[i]))
    const [only] = found
    if (found.size !== 1 || only === undefined) throw placeholder(word)
    return only
  }).join(' ')
}

async function readPlace(app: App, { id, name }: AppInstance, command: string): Promise<Place> {
  const isWindows = app.api().facts.os === 'windows'
  if (!id || !command.includes('$INST_')) return { isWindows, known: {} }
  const folder = await app.call<string>('folder', { instanceId: id })
  return { isWindows, known: { INST_NAME: name, INST_ID: folder.split(/[\\/]/).at(-1) ?? '', INST_DIR: folder, INST_MC_DIR: folder } }
}

export async function readHook(app: App, instance: AppInstance, wanted: string, now: string | null): Promise<{ value: string | null; isRepaired: boolean }> {
  if (wanted.trim() === OF_THE_APP) return { value: null, isRepaired: false }
  const command = await withReal(app, instance.id, wanted, now)
  if (command.trim() === now) return { value: now, isRepaired: false }
  const value = readCommand(command, await readPlace(app, instance, command))
  return { value, isRepaired: value !== command.trim() }
}

export function isVariables(value: unknown): value is Variable[] | typeof OF_THE_APP {
  return value === OF_THE_APP || (Array.isArray(value) && value.every((one) => Array.isArray(one) && one.length === 2 && one.every((part) => typeof part === 'string')))
}

export async function readVariables(app: App, { id }: AppInstance, wanted: Variable[] | typeof OF_THE_APP, now: Variable[] | null): Promise<Variable[] | null> {
  if (wanted === OF_THE_APP) return null
  const names = wanted.map(([name]) => (app.api().facts.os === 'windows' ? name.toUpperCase() : name))
  for (const [i, [name, value]] of wanted.entries()) {
    if (!name || /[=\s\p{Cc}]/u.test(name) || /\p{Cc}/u.test(value)) throw new Refusal('REFUSED', `${quoted(name)} cannot be a variable: its name has no space and no =, and its value is one line.`)
    if (names.indexOf(names[i] ?? '') !== i) throw new Refusal('REFUSED', `The variable ${quoted(name)} is there twice.`)
  }
  if (!wanted.some(([, value]) => REPLACED.test(value))) return wanted
  const shown = await showVariables(app, id, now ?? [])
  return wanted.map(([name, value]) => {
    if (!REPLACED.test(value)) return [name, value]
    const at = shown.findIndex((one) => one[0] === name && one[1] === value)
    const real = now?.[at]
    if (!real) throw placeholder(`${name}=${value}`)
    return real
  })
}

const HOOK_LINES = { preLaunch: strings.hookBefore, wrapper: strings.hookWrapper, postExit: strings.hookAfter }

export function launchLines(next: Partial<LaunchSettings>, now: LaunchSettings): string[] {
  const { environment } = next
  const left = new Set(environment?.map(([name]) => name))
  return [
    ...HOOKS.flatMap((key) => (next[key] === undefined ? [] : [HOOK_LINES[key]({ value: next[key] ?? strings.javaDefault })])),
    ...(environment === undefined ? [] : environment?.length ? environment.map((one) => strings.variable({ value: one.join('=') })) : [strings.variables({ value: environment ? strings.javaNone : strings.javaDefault })]),
    ...(environment === undefined ? [] : (now.environment ?? []).filter(([name]) => !left.has(name)).map(([value]) => strings.variableGone({ value }))),
  ]
}

function sandboxNote(mode: string | null | undefined): string[] {
  if (mode === 'always') return ['The app starts this instance in its sandbox, and there it does not start a game with a wrapper at all. The user has to choose one: no wrapper, or no sandbox, in the settings of the instance.']
  if (mode === 'unrecognized') return ['The app starts this instance in its sandbox as soon as it has a mod that is not from Modrinth, and then it does not start a game with a wrapper at all.']
  return []
}

export async function launchNotes(app: App, instance: AppInstance, next: Partial<LaunchSettings>, repaired: readonly string[]): Promise<string[]> {
  if (!LAUNCH_SETTINGS.some((key) => next[key] !== undefined)) return []
  const settings = await app.call<AppSettings>('settings')
  const { environment } = next
  const ofApp = settings.custom_env_vars ?? []
  const notes = repaired.length ? [REPAIRED] : []
  for (const key of HOOKS) {
    const command = next[key]
    const all = settings.hooks?.[FIELDS[key]]
    if (command) notes.push(NOTES[key], ...(key === 'preLaunch' && /robocopy/i.test(command) ? [ROBOCOPY] : []), ...(key === 'wrapper' ? sandboxNote(instance.sandbox?.mode ?? settings.sandbox?.mode) : []))
    else if (command === null && all) notes.push(`The user has set a command for all instances here, and that one runs from now on: ${await showLaunch(app, instance.id, all)}. An instance cannot say "nothing" against it. Only the user can take it out, in the settings of the app.`)
  }
  if (environment && instance.custom_env_vars == null && ofApp.length) notes.push(`The variables that the user has set for all instances do not count in this one any more: ${ofApp.map(([name]) => name).join(', ')}. Name them too if they are still needed.`)
  if (environment?.some(([, value]) => /\s/.test(value))) notes.push('A value has a space. It works, but the settings page of the app cuts it at the space when the user changes the variables there.')
  return notes
}

export const isSameLaunch = (a: unknown, b: unknown): boolean => mark(a) === mark(b)
