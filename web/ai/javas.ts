import { quoted, Refusal, type Args, type Hand } from './api.ts'
import type { App } from './app.ts'
import { goingOn } from './gate.ts'
import type { AppInstance } from './instances.ts'
import { hiddenAlready } from './private.ts'

export interface Java {
  parsed_version: number
  version: string
  architecture?: string
  path: string
}

type Known = Record<string, Java>

export const JAVA_MAJORS = [8, 17, 21, 25]
const TELLS_WHICH = /java|jdk|jre|zulu|temurin|semeru|corretto|graal|liberica|^\d[\d._+-]*$/i
const NOT_A_NAME = /^(?:bin|home|contents|jre)$/i

export const readKnownJavas = (app: App): Promise<Known> => app.call<Known>('javas')

export const samePath = (app: App, a: string, b: string): boolean => (app.api().facts.os === 'windows' ? a.replaceAll('/', '\\').toLowerCase() === b.replaceAll('/', '\\').toLowerCase() : a === b)

export function nameOfJava({ parsed_version: major, path }: Pick<Java, 'parsed_version' | 'path'>): string {
  const folder = path.split(/[\\/]/).slice(0, -1).reverse().find((part) => part && !NOT_A_NAME.test(part)) ?? ''
  return TELLS_WHICH.test(folder) ? `Java ${major} (${folder})` : `Java ${major}`
}

export async function readJavas(app: App): Promise<Array<Java & { name: string }>> {
  const [known, found] = await Promise.all([readKnownJavas(app), app.call<Java[]>('findJavas', { version: null })])
  const all: Java[] = []
  for (const java of [...Object.values(known), ...found]) if (!all.some(({ path }) => samePath(app, path, java.path))) all.push(java)
  const names = new Map<string, number>()
  return all.sort((a, b) => b.parsed_version - a.parsed_version || a.path.localeCompare(b.path)).map((java) => {
    const name = nameOfJava(java)
    const count = (names.get(name) ?? 0) + 1
    names.set(name, count)
    return { ...java, name: count > 1 ? `${name} ${count}` : name }
  })
}

export async function installJava(app: App, major: number, args: Args): Promise<void> {
  const path = await app.change<string>('installJava', { javaVersion: major }, args)
  const java = await app.call<Java>('readJava', { path })
  if (java.parsed_version !== major) throw new Refusal('APP_ERROR', `The app loaded Java ${java.version}, but Java ${major} is needed.`)
  await app.change('useJava', { javaVersion: java }, goingOn(args))
  app.api().refreshQuery(['system', 'java-versions'])
}

export function readMajor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 6 || value > 99) throw new Refusal('BAD_REQUEST', '"major" is the number of a Java version, like 8, 17, 21 or 25.')
  return value
}

export const javaHands = (app: App): Record<string, Hand> => ({
  async javas() {
    const [all, known, instances] = await Promise.all([readJavas(app), readKnownJavas(app), app.call<AppInstance[]>('instances')])
    return {
      javas: all.map((java) => hiddenAlready({
        major: java.parsed_version,
        version: java.version,
        name: java.name,
        used_for: [
          ...Object.entries(known).flatMap(([major, { path }]) => (samePath(app, path, java.path) ? [`every instance that needs Java ${major}`] : [])),
          ...instances.flatMap(({ name, java_path: path }) => (path && samePath(app, path, java.path) ? [`only ${quoted(name)}`] : [])),
        ],
        path: java.path,
      }, 'path')),
    }
  },
})
