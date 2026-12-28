import { isRecord } from '../loader/src/settings.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { textOf, type App } from './app.ts'
import { keepGoing } from './going.ts'
import { isAwaited } from './guards.ts'
import { ANYWAY, ensureDone, OnlineRefusal, openModrinth, type Modrinth } from './online.ts'
import { REPLACED } from './secrets.ts'
import { strings } from './ui/strings.ts'

interface Collection {
  id: string
  user: string
  name: string
  description: string | null
  status: string
  projects: string[]
}

interface Project {
  id: string
  slug: string
  title: string
  project_type: string
}

type Fields = Pick<Collection, 'name' | 'description' | 'status' | 'projects'>

interface Wish {
  do: 'create' | 'edit' | 'add' | 'remove' | 'delete'
  id: string
  name?: string
  description?: string | null
  visibility?: Visibility
  projects: string[]
}

interface Plan {
  was: Collection | null
  now: Fields | null
  moved: Array<Pick<Project, 'id' | 'title'>>
  notes: string[]
}

interface Notification {
  type?: string | null
  read: boolean
  created: string
  body?: { type?: string; project_id?: string; version_id?: string } | null
}

const ONLINE = Symbol('modrinth')
const ID = /^[A-Za-z0-9]{8}$/
const DOES = ['create', 'edit', 'add', 'remove', 'delete']
const SEEN_BY = { private: strings.collectionPrivate, unlisted: strings.collectionUnlisted, listed: strings.collectionListed }
type Visibility = keyof typeof SEEN_BY
const SHORTEST = 3
const LONGEST_NAME = 64
const LONGEST_ABOUT = 255
const MOST_PROJECTS = 1024
const MOST_UPDATES = 50
const STILL_GOING = 'Modrinth still works on this. Make the same call again to get the result, the user is not asked twice.'

const isVisibility = (value: unknown): value is Visibility => typeof value === 'string' && Object.hasOwn(SEEN_BY, value)
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')
const strange = () => new Refusal('CHANGED', 'Modrinth answered in a form the MCP server does not know, so nothing was changed.')

function asCollection(answer: unknown): Collection {
  if (!isRecord(answer)) throw strange()
  const { id, user, name, description, status, projects } = answer
  if (typeof id !== 'string' || typeof user !== 'string' || typeof name !== 'string' || typeof status !== 'string' || !isStrings(projects)) throw strange()
  return { id, user, name, description: typeof description === 'string' && description ? description : null, status, projects }
}

function idOf(args: Args): string {
  const id = textOf(args, 'id')
  if (!ID.test(id)) throw new Refusal('NOT_FOUND', `There is no collection with the id "${id}".`)
  return id
}

function textIn(args: Args, key: string, most: number): string | undefined {
  const value = args[key] ?? undefined
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Refusal('BAD_REQUEST', `"${key}" is a text.`)
  const text = value.trim()
  const { length } = [...text]
  if (REPLACED.test(text)) throw new Refusal('REFUSED', `"${key}" holds a word that stands for something private. It is not sent to Modrinth.`)
  if ((length || key === 'name') && (length < SHORTEST || length > most)) throw new Refusal('BAD_REQUEST', `"${key}" has ${SHORTEST} to ${most} characters.`)
  return text
}

function readWish(args: Args): Wish {
  const act = args.do as Wish['do']
  if (!DOES.includes(act)) throw new Refusal('BAD_REQUEST', `"do" is one of ${DOES.join(', ')}.`)
  const name = textIn(args, 'name', LONGEST_NAME)
  const description = textIn(args, 'description', LONGEST_ABOUT)
  const visibility = args.visibility ?? undefined
  const projects = args.projects ?? []
  if (visibility !== undefined && !isVisibility(visibility)) throw new Refusal('BAD_REQUEST', `"visibility" is one of ${Object.keys(SEEN_BY).join(', ')}.`)
  if (!isStrings(projects)) throw new Refusal('BAD_REQUEST', '"projects" is a list of ids or slugs of Modrinth.')
  if (act === 'create' && !name) throw new Refusal('BAD_REQUEST', '"name" is missing.')
  if ((act === 'add' || act === 'remove') && !projects.length) throw new Refusal('BAD_REQUEST', '"projects" is missing.')
  if (act === 'edit' && name === undefined && description === undefined && visibility === undefined) throw new Refusal('BAD_REQUEST', 'Say what to change: "name", "description" or "visibility".')
  return { do: act, id: act === 'create' ? '' : idOf(args), projects, ...(name !== undefined && { name }), ...(description !== undefined && { description: description || null }), ...(visibility !== undefined && { visibility }) }
}

const isSame = (a: Fields, b: Fields) => a.name === b.name && a.description === b.description && a.status === b.status && a.projects.length === b.projects.length && a.projects.every((id) => b.projects.includes(id))
const shown = ({ name, description, status, projects }: Fields) => ({ name, description, visibility: status, projects: projects.length })
const titles = (projects: Plan['moved']) => projects.map(({ title }) => quoted(title)).join(', ')

const matchIn = (projects: Project[], asked: string) => projects.find(({ id, slug }) => id === asked || slug.toLowerCase() === asked.toLowerCase())

export function collectionHands(app: App): Record<string, Hand> {
  const going = keepGoing<object>(app)

  const readProjects = (ids: string[]) => (ids.length ? app.api().publicApi.getMany<Project>('/v2/projects', ids) : Promise.resolve([]))

  const findProjects = async (asked: string[]): Promise<Project[]> => {
    const found = await readProjects(asked)
    const all = asked.map((one) => matchIn(found, one))
    const unknown = asked.filter((_, i) => !all[i])
    if (unknown.length) throw new Refusal('NOT_FOUND', `Modrinth has no public project ${unknown.map(quoted).join(', ')}. search_modrinth finds the right id.`)
    return [...new Set(all.flatMap((one) => one ?? []))]
  }

  const readAll = async (modrinth: Modrinth): Promise<Collection[]> => {
    const answer = await modrinth.read<unknown>('users_v2.getCollections', modrinth.id)
    if (!Array.isArray(answer)) throw strange()
    return answer.map(asCollection)
  }

  const readOne = async (modrinth: Modrinth, id: string) => asCollection(await modrinth.read<unknown>('collections.get', id))

  const readFollowed = async (modrinth: Modrinth): Promise<Project[]> => {
    const answer = await modrinth.read<unknown>('users_v2.getFollowedProjects', modrinth.id)
    if (!Array.isArray(answer) || !answer.every((one) => isRecord(one) && typeof one.id === 'string')) throw strange()
    return answer as Project[]
  }

  const makePlan = async (modrinth: Modrinth, wish: Wish): Promise<Plan> => {
    const { do: act, id, name, description, visibility } = wish
    if (act === 'create') {
      const moved = await findProjects(wish.projects)
      const isTaken = (await readAll(modrinth)).some((one) => one.name === name)
      const now = { name: name ?? '', description: description ?? null, status: visibility ?? 'private', projects: moved.map((one) => one.id) }
      return { was: null, now, moved, notes: [...(isTaken ? ['The user has a collection with this name already.'] : []), 'It is made empty, which only the user can see, and gets its projects and who may see it right after.'] }
    }
    const was = await readOne(modrinth, id)
    if (was.user !== modrinth.id) throw new Refusal('REFUSED', `The collection ${quoted(was.name)} belongs to somebody else.`)
    if (act === 'delete') return { was, now: null, moved: [], notes: ['This cannot be undone. A new collection with the same projects gets another link.'] }
    if (act === 'edit') {
      if (visibility && visibility !== was.status && !isVisibility(was.status)) throw new Refusal('REFUSED', 'The moderators of Modrinth have locked who can see this collection.')
      return { was, now: { ...was, name: name ?? was.name, description: description === undefined ? was.description : description, status: visibility ?? was.status }, moved: [], notes: ['The way back is do=edit with what is in "was".'] }
    }
    const there = act === 'remove' ? wish.projects.filter((one) => was.projects.includes(one)) : []
    const known = await readProjects(there)
    const asked = [...there.map((one) => known.find((project) => project.id === one) ?? { id: one, title: one }), ...(await findProjects(wish.projects.filter((one) => !there.includes(one))))]
    const moved = asked.filter((one, i) => was.projects.includes(one.id) === (act === 'remove') && asked.findIndex((other) => other.id === one.id) === i)
    const ids = moved.map((one) => one.id)
    const projects = act === 'add' ? [...was.projects, ...ids] : was.projects.filter((one) => !ids.includes(one))
    if (projects.length > MOST_PROJECTS) throw new Refusal('REFUSED', `A collection holds at most ${MOST_PROJECTS} projects.`)
    return { was, now: { ...was, projects }, moved, notes: [`The way back is do=${act === 'add' ? 'remove' : 'add'} with the same projects.`] }
  }

  const linesOf = ({ do: act }: Wish, { was, now, moved }: Plan): string[] => {
    const name = quoted((was ?? now)?.name ?? '')
    const projects = titles(moved)
    if (act === 'delete') return [strings.collectionDelete({ name })]
    if (act === 'add') return [strings.collectionAdd({ name, projects })]
    if (act === 'remove') return [strings.collectionRemove({ name, projects })]
    const about = now?.description ? strings.collectionAbout({ value: now.description }) : strings.collectionAboutNone
    const seen = isVisibility(now?.status) ? SEEN_BY[now.status] : ''
    if (!was) return [strings.collectionCreate({ name }), ...(now?.description ? [about] : []), seen, ...(projects ? [strings.collectionProjects({ projects })] : [])]
    return [strings.collectionEdit({ name }), ...(now && now.name !== was.name ? [strings.collectionName({ value: now.name })] : []), ...(now?.description !== was.description ? [about] : []), ...(now?.status !== was.status ? [seen] : [])]
  }

  const answerOf = ({ was, now, moved, notes }: Plan) => ({
    ...(was && { id: was.id }),
    was: was && { ...shown(was), ...(!now && { project_ids: was.projects }) },
    now: now && shown(now),
    ...(moved.length && { moved: moved.map(({ id, title }) => ({ id, title })) }),
    notes,
  })

  const refresh = (modrinth: Modrinth, id: string) => {
    for (const key of [['user', modrinth.id, 'collections'], ['collection', id], ['collection-projects']]) app.api().refreshQuery(key)
  }

  const create = async (modrinth: Modrinth, plan: Plan, now: Fields, args: Args) => {
    const before = new Set((await readAll(modrinth)).map(({ id }) => id))
    const made = await modrinth.change<unknown>('collections.create', args, { name: now.name, ...(now.description && { description: now.description }), projects: [] }).then(asCollection, async (e) => {
      if (!(e instanceof OnlineRefusal) || !e.isUnsure) throw e
      const all = await readAll(modrinth).catch(() => {
        throw new Refusal('LOST', 'Modrinth stopped answering, so it is not known whether the collection was made. Look at the list before you repeat it.')
      })
      const found = all.find(({ id, name }) => !before.has(id) && name === now.name)
      if (!found) throw e
      return found
    })
    const answer = { ...answerOf(plan), applied: true, id: made.id }
    try {
      if (isSame(made, now)) return answer
      await ensureDone(() => modrinth.change('collections.edit', ANYWAY, made.id, { status: now.status, ...(now.projects.length && { new_projects: now.projects }) }), async () => isSame(await readOne(modrinth, made.id), now))
      return answer
    } catch (e) {
      return { ...answer, now: shown(made), notes: [`The collection is made, but it may still be empty and public: ${e instanceof Refusal ? e.message : 'the rest failed.'} Look at it, then finish it with do=edit and do=add.`] }
    } finally {
      refresh(modrinth, made.id)
    }
  }

  const carryOut = async (modrinth: Modrinth, wish: Wish, asked: Plan, args: Args) => {
    const plan = await makePlan(modrinth, wish)
    const { was, now, moved } = plan
    if (!was) return create(modrinth, plan, now ?? { name: '', description: null, status: '', projects: [] }, args)
    const { id } = was
    if (!now) {
      if (!asked.was || !isSame(asked.was, was)) throw new Refusal('NOT_READY', 'The collection was changed after the user was asked, so it was not deleted. Look at it again.')
      await ensureDone(() => modrinth.change('collections.delete', args, id), async () => !(await readAll(modrinth)).some((one) => one.id === id))
    } else if (!isSame(was, now)) {
      const body = {
        ...(now.name !== was.name && { name: now.name }),
        ...(now.description !== was.description && { description: now.description }),
        ...(now.status !== was.status && { status: now.status }),
        ...(moved.length && { new_projects: now.projects }),
      }
      await ensureDone(() => modrinth.change('collections.edit', args, id, body), async () => {
        const after = await readOne(modrinth, id)
        return after.name === now.name && after.description === now.description && after.status === now.status && moved.every((one) => after.projects.includes(one.id) === (wish.do === 'add'))
      })
    }
    refresh(modrinth, id)
    return { ...answerOf(plan), applied: true }
  }

  const once = async (modrinth: Modrinth, about: string, name: string, lines: string[], args: Args, work: () => Promise<object>) => {
    await app.consent.allowOnce({ action: 'collections', target: about, name, lines }, args)
    if (!going.find(about)) going.begin(about, about, () => app.alone(ONLINE, work))
    return going.join(about, args, STILL_GOING)
  }

  return {
    async collections(args) {
      const modrinth = await openModrinth(app, args)
      const [all, followed] = await Promise.all([readAll(modrinth), readFollowed(modrinth)])
      return { collections: all.map(({ id, name, status, projects }) => ({ id, name, visibility: status, projects: projects.length })), followed: followed.length }
    },
    async collection(args) {
      const id = idOf(args)
      const { name, description, status, projects } = await readOne(await openModrinth(app, args), id)
      const known = new Map((await readProjects(projects)).map((one) => [one.id, one]))
      return { id, name, description, visibility: status, projects: projects.map((one) => ({ id: one, title: known.get(one)?.title ?? null, type: known.get(one)?.project_type ?? null })) }
    },
    async changeCollection(args) {
      const wish = readWish(args)
      const modrinth = await openModrinth(app, args)
      const about = `${modrinth.id}\n${JSON.stringify(wish)}`
      if (args.apply === true && going.find(about)) return going.join(about, args, STILL_GOING)
      const plan = await makePlan(modrinth, wish)
      if (plan.was && plan.now && isSame(plan.was, plan.now)) return { ...answerOf(plan), applied: args.apply === true, notes: ['It is like this already, so there is nothing to change.'] }
      if (args.apply !== true) return { ...answerOf(plan), applied: false }
      return once(modrinth, about, (plan.was ?? plan.now)?.name ?? '', linesOf(wish, plan), args, () => carryOut(modrinth, wish, plan, args))
    },
    async follows(args) {
      const all = await readFollowed(await openModrinth(app, args))
      return { projects: all.map(({ id, title, project_type }) => ({ id, title, type: project_type })) }
    },
    async follow(args) {
      const { on, projects: asked } = args
      if (typeof on !== 'boolean') throw new Refusal('BAD_REQUEST', '"on" is true or false.')
      if (!isStrings(asked) || !asked.length) throw new Refusal('BAD_REQUEST', '"projects" is a list of ids or slugs of Modrinth.')
      const modrinth = await openModrinth(app, args)
      const about = `${modrinth.id}\nfollow ${on} ${JSON.stringify(asked)}`
      if (going.find(about)) return going.join(about, args, STILL_GOING)
      const followed = await readFollowed(modrinth)
      const all = [...followed, ...(await readProjects(asked.filter((one) => !matchIn(followed, one))))]
      const wanted = [...new Map(asked.flatMap((one) => matchIn(all, one) ?? []).map(({ id, title }) => [id, { id, title }])).values()]
      const unknown = asked.filter((one) => !matchIn(all, one)).map((id) => ({ id, why: 'Modrinth has no public project with this id or slug.' }))
      const split = (now: Project[]) => {
        const isSo = ({ id }: Pick<Project, 'id'>) => now.some((one) => one.id === id) === on
        return { already: wanted.filter(isSo), open: wanted.filter((one) => !isSo(one)) }
      }
      const { already, open } = split(followed)
      if (!open.length) return { done: [], already, failed: unknown }
      const lines = open.map(({ title }) => (on ? strings.followProject : strings.unfollowProject)({ name: quoted(title) }))
      return once(modrinth, about, '', lines, args, async () => {
        const late = split(await readFollowed(modrinth))
        const whys = new Map<string, Refusal>()
        for (const { id } of late.open) {
          await modrinth.follow(id, on, args).catch((e) => {
            if (!isAwaited(args) || !(e instanceof Refusal)) throw e
            whys.set(id, e)
          })
        }
        const after = await readFollowed(modrinth).then(split, () => null)
        const isDone = ({ id }: Pick<Project, 'id'>) => (after ? after.already.some((one) => one.id === id) : !whys.has(id))
        const whyOf = (why?: Refusal) => {
          if (!why) return 'Modrinth said yes, but the change is not there.'
          return !after && why instanceof OnlineRefusal && why.isUnsure ? 'Modrinth stopped answering, so it is not known whether this was changed. Look at the list before you repeat it.' : why.message
        }
        return { done: late.open.filter(isDone), already: late.already, failed: [...unknown, ...late.open.filter((one) => !isDone(one)).map(({ id }) => ({ id, why: whyOf(whys.get(id)) }))] }
      })
    },
    async notifications(args) {
      const modrinth = await openModrinth(app, args)
      const all = await modrinth.read<Notification[]>('notifications_v2.getUserNotifications', modrinth.id)
      if (!Array.isArray(all)) throw strange()
      const isUpdate = ({ type, body }: Notification) => (body?.type ?? type) === 'project_update' && !!body?.project_id
      const news = all.filter(isUpdate).sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
      const others = all.filter((one) => !isUpdate(one))
      const picked = news.slice(0, MOST_UPDATES)
      const versionIds = picked.flatMap(({ body }) => body?.version_id ?? [])
      const [projects, versions] = await Promise.all([
        readProjects(picked.flatMap(({ body }) => body?.project_id ?? [])),
        versionIds.length ? app.api().publicApi.getMany<{ id: string; version_number: string }>('/v2/versions?include_changelog=false', versionIds) : [],
      ])
      const titleOf = new Map(projects.map(({ id, title }) => [id, title]))
      const numberOf = new Map(versions.map(({ id, version_number }) => [id, version_number]))
      return {
        updates: picked.map(({ body, created, read }) => ({ project: body?.project_id, title: titleOf.get(body?.project_id ?? '') ?? null, version: numberOf.get(body?.version_id ?? '') ?? null, at: created, read })),
        ...(news.length > picked.length && { more: news.length - picked.length }),
        others: others.length,
        others_unread: others.filter(({ read }) => !read).length,
      }
    },
  }
}
