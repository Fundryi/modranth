import assert from 'node:assert/strict'
import test from 'node:test'
import { findProblems, type InstalledItem, type Project } from '../../modules/own/mod-problems/problems.ts'
import type { Item, Version } from '../../modules/shared/content.ts'
import type { ModFile } from '../../modules/shared/mod-files.ts'
import { findClashes, type Need } from '../../modules/shared/needs.ts'

interface Mod {
  project?: string
  version?: string
  file?: string
  name?: string
  hash?: string
  type?: string
  off?: boolean
  loaders?: string[]
  games?: string[]
  date?: string
  needs?: Array<[type: string, project: string, version?: string]>
  asks?: string[]
  holds?: string[]
}

const library: Project = { id: 'lib', slug: 'cloud-library', title: 'Cloud Library (CL)' }

const LIBRARY_ID = 'cloud_library'

function contents(mod: Mod, i: number): [string, ModFile] {
  const file = (mod.file ?? `file${i}.jar`).replace('.disabled', '')
  const isLibrary = mod.project === 'lib' || /cloud.library/i.test(`${mod.file} ${mod.name}`)
  const asks = mod.asks ?? (mod.needs ?? []).flatMap(([type, project]) => (type === 'required' ? [project === 'lib' ? LIBRARY_ID : project] : []))
  return [file, { file, enabled: !mod.off, size: 1, changed: 1, loaders: [], ids: [isLibrary ? LIBRARY_ID : (mod.project ?? `id${i}`)], needs: { Fabric: asks }, holds: mod.holds ?? [], complete: true }]
}

function find(mods: Mod[], { ignored = [] as string[], loader = 'fabric', project = library as Project | null } = {}) {
  const versions = new Map<string, Version>()
  const needs = new Map<string, Need[]>()
  const items = mods.map((mod, i): InstalledItem => {
    const id = mod.version ?? `v${i}`
    const type = mod.type ?? 'mod'
    const item: InstalledItem = { id: `file${i}`, project_type: type, file_name: mod.file ?? `file${i}.jar`, enabled: !mod.off, hash: mod.hash ?? `hash${i}`, embedded_metadata: mod.name ? { name: mod.name } : null }
    if (!mod.project) return item
    versions.set(id, { id, project_id: mod.project, name: id, version_number: id, version_type: 'release', date_published: mod.date ?? '2026-01-01', game_versions: mod.games ?? ['26.4'], loaders: mod.loaders ?? (type === 'mod' ? ['fabric'] : ['minecraft']) })
    needs.set(id, (mod.needs ?? []).map(([kind, target, version]) => ({ type: kind, project: target, version: version ?? null })))
    return { ...item, project: { id: mod.project, title: mod.project }, version: { id, version_number: id } }
  })
  const found = findProblems({ items, versions, needs, has: (item, wanted) => item.project?.id === wanted || (item.project?.id === 'fork' && wanted === 'lib') }, { loader, gameVersion: '26.4' }, new Map([['lib', project]]), (key) => ignored.includes(key), new Map(mods.map(contents)))
  return found.map((problem) => {
    if (problem.kind === 'missing') return `${problem.by.map((item) => item.project?.id).join('+')} misses ${problem.project.id}`
    if (problem.kind === 'off') return `${problem.by.map((item) => item.project?.id).join('+')} needs ${problem.item.id}`
    if (problem.kind === 'double') return `keep ${problem.keep.id}, drop ${problem.drop.map((item) => item.id).join('+')}${problem.older ? ', older' : ''}`
    if (problem.kind === 'loader') return `${problem.item.id} is for ${problem.loaders.join('+')}${problem.twice ? ', twice' : ''}`
    if (problem.kind === 'twin') return `${problem.items.map((item) => item.id).join('+')} are one mod`
    if (problem.kind === 'shader') return `${problem.by.map((item) => item.id).join('+')} without shader mod`
    return `${problem.by.id} against ${problem.other.id}`
  })
}

const needsLibrary: Mod = { project: 'a', needs: [['required', 'lib']] }

test('a missing mod is one problem, however many need it', () => {
  assert.deepEqual(find([needsLibrary]), ['a misses lib'])
  assert.deepEqual(find([needsLibrary, { ...needsLibrary, project: 'b' }]), ['a+b misses lib'])
  assert.deepEqual(find([needsLibrary, { ...needsLibrary, project: 'b' }], { ignored: ['need:a:lib'] }), ['b misses lib'])
  assert.deepEqual(find([{ ...needsLibrary, type: 'resourcepack' }]), ['a misses lib'])
  assert.deepEqual(find([needsLibrary], { loader: 'quilt' }), ['a misses lib'])
})

test('nothing is missing when it is there in another form, or when it is not certain', () => {
  assert.deepEqual(find([needsLibrary, { project: 'lib' }]), [])
  assert.deepEqual(find([needsLibrary, { project: 'fork' }]), [])
  assert.deepEqual(find([needsLibrary, { project: 'b', needs: [['embedded', 'lib']] }]), [])
  assert.deepEqual(find([needsLibrary, { file: 'cloud-library-fabric-1.2.jar' }]), [])
  assert.deepEqual(find([needsLibrary, { file: 'x.jar', name: 'Cloud Library' }]), [])
  assert.deepEqual(find([{ ...needsLibrary, off: true }]), [])
  assert.deepEqual(find([{ ...needsLibrary, type: 'shader' }]), [])
  assert.deepEqual(find([{ ...needsLibrary, needs: [['optional', 'lib']] }]), [])
  assert.deepEqual(find([{ ...needsLibrary, loaders: ['neoforge'] }]), [])
  assert.deepEqual(find([needsLibrary], { project: null }), [])
  assert.deepEqual(find([{ ...needsLibrary, asks: [] }]), [])
  assert.deepEqual(find([{ ...needsLibrary, holds: ['cloud-library-1.2.jar'] }]), [])
})

test('another mod from outside does not hide a missing one', () => {
  assert.deepEqual(find([needsLibrary, { file: 'fabric-1.0.jar' }, { file: 'river-stones-2.1.jar', name: 'River Stones' }]), ['a misses lib'])
  assert.deepEqual(find([needsLibrary, { file: 'cloud-library-1.2.jar.disabled', off: true }]), ['a misses lib'])
})

test('a mod that is turned off is offered, the newest one that fits', () => {
  assert.deepEqual(find([needsLibrary, { project: 'lib', off: true }]), ['a needs file1'])
  assert.deepEqual(find([needsLibrary, { project: 'lib', off: true, date: '2026-02-01', games: ['26.5'] }, { project: 'lib', off: true }]), ['a needs file2'])
  assert.deepEqual(find([needsLibrary, { project: 'lib', off: true }, { file: 'cloud-library-2.jar' }]), [])
  assert.deepEqual(find([{ ...needsLibrary, type: 'datapack' }, { project: 'lib', type: 'datapack', loaders: ['datapack'], off: true }]), ['a needs file1'])
})

test('of two copies the one that fits stays, then the newer one', () => {
  const old: Mod = { project: 'a', date: '2026-01-01' }
  const fresh: Mod = { project: 'a', date: '2026-02-01' }
  assert.deepEqual(find([old, fresh]), ['keep file1, drop file0, older'])
  assert.deepEqual(find([old, { ...fresh, games: ['26.5'] }]), ['keep file0, drop file1'])
  assert.deepEqual(find([old, { ...fresh, off: true }]), [])
  assert.deepEqual(find([old, { ...fresh, loaders: ['neoforge'] }]), [])
  assert.deepEqual(find([old, { ...fresh, type: 'resourcepack' }]), [])
  assert.deepEqual(find([old, fresh], { ignored: ['double:a'] }), [])
})

test('a second file of the same version is only a copy when it is the same file', () => {
  const mod: Mod = { project: 'a', version: 'one' }
  assert.deepEqual(find([{ ...mod, hash: 'x' }, { ...mod, hash: 'y' }]), [])
  assert.deepEqual(find([{ ...mod, hash: 'x' }, { ...mod, hash: 'x' }]), ['keep file0, drop file1'])
})

test('mods that exclude each other are one problem, a named version counts only for that version', () => {
  const a: Mod = { project: 'a', needs: [['incompatible', 'b']] }
  assert.deepEqual(find([a, { project: 'b', needs: [['incompatible', 'a']] }]), ['file0 against file1'])
  assert.deepEqual(find([a, { project: 'b', off: true }]), [])
  assert.deepEqual(find([{ project: 'a', needs: [['incompatible', 'b', 'bad']] }, { project: 'b', version: 'good' }]), [])
  assert.deepEqual(find([{ project: 'a', needs: [['incompatible', 'b', 'bad']] }, { project: 'b', version: 'bad' }]), ['file0 against file1'])
  assert.deepEqual(find([{ project: 'a', needs: [['incompatible', 'b'], ['optional', 'b']] }, { project: 'b' }]), [])
})

test('mods that exclude each other are known before they are added', () => {
  const against = (here: Mod[], coming: Mod[]) => {
    const all = [...here, ...coming].map((mod) => ({ ...mod, project: mod.project ?? '', version: mod.version ?? `v-${mod.project}` }))
    const needs = new Map(all.map(({ version, needs = [] }) => [version, needs.map(([type, project, pin]) => ({ type, project, version: pin ?? null }))]))
    const items = all.slice(0, here.length).map(({ project, version, off, type = 'mod' }) => ({ id: project, file_name: project, project_type: type, enabled: !off, project: { id: project, title: project }, version: { id: version, version_number: version } }) satisfies Item)
    const found = findClashes({ items, needs }, all.slice(here.length).map(({ project, version }) => ({ id: version, project_id: project }) as Version))
    return [...found].map(([project, { here, coming }]) => `${project}: ${here.join('+')} / ${coming.join('+')}`)
  }
  const a: Mod = { project: 'a', needs: [['incompatible', 'b']] }
  const b: Mod = { project: 'b' }
  assert.deepEqual(against([], [a, b]), ['a:  / b', 'b:  / a'])
  assert.deepEqual(against([a], [b]), ['b: a / '])
  assert.deepEqual(against([b], [a]), ['a: b / '])
  assert.deepEqual(against([{ ...a, off: true }], [b]), [])
  assert.deepEqual(against([{ ...b, type: 'resourcepack' }], [a]), [])
  assert.deepEqual(against([{ project: 'a', version: 'old', needs: [['incompatible', 'a']] }], [{ project: 'a', version: 'new' }]), [])
  assert.deepEqual(against([{ project: 'a', needs: [['incompatible', 'b', 'bad']] }], [{ project: 'b', version: 'good' }]), [])
  assert.deepEqual(against([{ project: 'a', needs: [['incompatible', 'b', 'bad']] }], [{ project: 'b', version: 'bad' }]), ['b: a / '])
  assert.deepEqual(against([], [a, { project: 'b', needs: [['incompatible', 'c']] }, { project: 'c' }]), ['a:  / b', 'b:  / a+c', 'c:  / b'])
})
