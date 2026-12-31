import type { Version } from '../../shared/content.ts'

interface Listed {
  versions: string[]
  optional: boolean
}

export interface Contents {
  projects: Map<string, Listed>
  files: string[]
  complete: boolean
}

export interface Update {
  project: string
  from: string
  to: string
}

export interface Difference {
  added: string[]
  gone: string[]
  updated: Update[]
  filesAdded: number
  filesGone: number
}

export function contentsOf({ dependencies }: Version): Contents {
  const listed = (dependencies ?? []).filter(({ dependency_type }) => dependency_type !== 'incompatible')
  const projects = new Map<string, Listed>()
  const files: string[] = []
  for (const { project_id, version_id, file_name, dependency_type } of listed) {
    if (!project_id) {
      files.push(file_name ?? '')
      continue
    }
    const entry = projects.get(project_id) ?? { versions: [], optional: true }
    if (version_id && !entry.versions.includes(version_id)) entry.versions.push(version_id)
    entry.optional &&= dependency_type === 'optional'
    projects.set(project_id, entry)
  }
  return { projects, files, complete: listed.some(({ dependency_type }) => dependency_type === 'embedded') }
}

const without = <T>(all: Iterable<T>, others: { has(one: T): boolean }): T[] => [...all].filter((one) => !others.has(one))

function countWithout(files: string[], others: string[]): number {
  const left = [...others]
  return files.filter((file) => {
    const at = left.indexOf(file)
    if (at >= 0) left.splice(at, 1)
    return at < 0
  }).length
}

export function compare(before: Contents, after: Contents): Difference {
  const updated = [...after.projects].flatMap(([project, { versions }]): Update[] => {
    const old = before.projects.get(project)?.versions ?? []
    const [from] = without(old, new Set(versions))
    const [to] = without(versions, new Set(old))
    return from && to ? [{ project, from, to }] : []
  })
  return {
    added: without(after.projects.keys(), before.projects),
    gone: without(before.projects.keys(), after.projects),
    updated,
    filesAdded: countWithout(after.files, before.files),
    filesGone: countWithout(before.files, after.files),
  }
}
