import { strings } from './strings.ts'

export interface User {
  id: string
  username: string
  avatar_url?: string | null
}

export interface Works {
  total_hits: number
  hits: Array<{ author: string; title: string; downloads: number }>
}

export interface Creator {
  id: string
  name: string
  picture: string | null
  made: string
}

const MIN_LENGTH = 3
const MAX_CREATORS = 2
const MAX_WORKS = 100

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export const mayNameCreator = (text: string) => text.length >= MIN_LENGTH

export const startsWith = (name: string, text: string) => name.toLowerCase().startsWith(text.toLowerCase())

export const usersPath = (text: string) => `/v3/users/search?${new URLSearchParams({ query: text })}`

export function worksPath(users: readonly User[]): string | null {
  const authors = users.filter(({ username }) => !/["\\]/.test(username)).map(({ username }) => `author:"${username}"`)
  return authors.length ? `/v2/search?${new URLSearchParams({ limit: String(MAX_WORKS), index: 'downloads', facets: JSON.stringify([authors]) })}` : null
}

export function creatorsFrom(text: string, users: readonly User[], works: Works): Creator[] {
  const areAll = works.total_hits <= works.hits.length
  return users
    .map((user) => {
      const own = works.hits.filter(({ author }) => same(author, user.username))
      return { user, own, isExact: same(user.username, text), downloads: own.reduce((sum, hit) => sum + hit.downloads, 0) }
    })
    .filter(({ own }) => own.length)
    .sort((a, b) => Number(b.isExact) - Number(a.isExact) || b.downloads - a.downloads)
    .slice(0, MAX_CREATORS)
    .map(({ user, own }) => {
      const project = own[0]!.title
      const more = own.length - 1
      return { id: user.id, name: user.username, picture: user.avatar_url ?? null, made: areAll && more ? strings.creatorOfMore({ project, count: more }) : strings.creatorOf({ project }) }
    })
}
