import assert from 'node:assert/strict'
import test from 'node:test'
import { allOff, allOn, answer, asSearch, begin, changes, dependents, find, missing, type Search } from '../../modules/shared/crash-search.ts'

interface Mod {
  file_name: string
  project_type: string
  enabled: boolean
  project?: { id: string; title: string }
  needs: string[]
}

const mod = (id: number, needs: number[] = [], enabled = true): Mod => ({ file_name: `m${id}.jar${enabled ? '' : '.disabled'}`, project_type: 'mod', enabled, project: { id: `p${id}`, title: `Mod ${id}` }, needs: needs.map((n) => `p${n}`) })
const list = (count: number, needs: (i: number) => number[] = () => []) => Array.from({ length: count }, (_, i) => mod(i, needs(i)))
const start = (items: Mod[]) => begin(items, (item, other) => !!other.project && item.needs.includes(other.project.id))
const apply = (search: Search, items: Mod[]) => {
  const { on, off } = changes(search, items)
  for (const item of [...on, ...off]) {
    item.enabled = on.includes(item)
    item.file_name = item.enabled ? item.file_name.replace('.disabled', '') : `${item.file_name}.disabled`
  }
}
const isOn = (items: Mod[], id: number) => items.some((item) => item.project?.id === `p${id}` && item.enabled)

function play(items: Mod[], crashes: () => boolean, during: (round: number) => void = () => {}): Search {
  const before = new Map(items.map((item) => [item, item.enabled]))
  let search = start(items)
  while (!search.end) {
    apply(search, items)
    for (const item of items.filter((item) => item.enabled)) {
      for (const need of item.needs) assert.ok(!items.some((other) => other.project?.id === need) || isOn(items, Number(need.slice(1))), `${item.file_name} runs without ${need}`)
    }
    during(search.round)
    search = JSON.parse(JSON.stringify(answer(search, crashes(), items))) as Search
    assert.ok(search.round < 15)
  }
  apply({ ...search, back: [] }, items)
  for (const item of items) assert.equal(item.enabled, before.get(item) ?? true, item.file_name)
  return search
}

const titles = (search: Search) => search.suspects.map((i) => search.mods[i]?.title)

test('one bad mod is found wherever it is, and everything is on again', () => {
  for (const count of [1, 2, 7, 73, 200]) {
    for (let bad = 0; bad < count; bad++) {
      const items = list(count)
      const search = play(items, () => isOn(items, bad))
      assert.deepEqual([search.end, titles(search)], ['found', [`Mod ${bad}`]])
      assert.ok(search.round <= Math.max(2, Math.ceil(Math.log2(count)) + 1) + 2)
    }
  }
})

test('mods run only with what they need, and a bad library is found', () => {
  for (const [count, needs] of [
    [73, (i: number) => (i ? [0] : [])],
    [73, (i: number) => (i ? [i - 1] : [])],
    [200, (i: number) => (i < 190 ? [190 + (i % 10)] : i < 199 ? [199] : [])],
  ] as Array<[number, (i: number) => number[]]>) {
    for (let bad = 0; bad < count; bad++) {
      const items = list(count, needs)
      assert.deepEqual(titles(play(items, () => isOn(items, bad))), [`Mod ${bad}`])
    }
  }
  const items = list(5, (i) => (i ? [i - 1] : []))
  assert.deepEqual(dependents(play(items, () => isOn(items, 2))), [3, 4])
})

test('mods that need each other stay together', () => {
  const items = list(9, (i) => (i === 3 ? [4] : i === 4 ? [3] : []))
  assert.deepEqual(titles(play(items, () => isOn(items, 3))), ['Mod 3', 'Mod 4'])
})

test('two mods that crash only together: one of them is found', () => {
  const items = list(73)
  assert.ok(['Mod 5', 'Mod 60'].includes(titles(play(items, () => isOn(items, 5) && isOn(items, 60)))[0] ?? ''))
})

test('no mod is named without a crash with it and a start without it', () => {
  const never = play(list(73), () => false)
  assert.equal(never.end, 'never')
  const none = play(list(73), () => true)
  assert.deepEqual([none.end, none.round], ['none', 3])

  let search = start(list(4))
  while (!allOn(search)) search = answer(search, false, list(4))
  search = answer(search, true, list(4))
  assert.deepEqual([search.end, search.check], [null, 'without'])
  search = answer(search, false, list(4))
  assert.deepEqual([search.end, search.check], [null, 'with'])
  assert.equal(answer(search, true, list(4)).end, 'found')
  assert.equal(answer(search, false, list(4)).end, 'unclear')
})

test('one wrong answer, a second bad mod or a changed list never names an innocent mod', () => {
  const needs = (i: number) => (i > 3 ? [i % 4] : [])
  for (let bad = 0; bad < 16; bad++) {
    for (let wrong = 1; wrong < 6; wrong++) {
      const items = list(16, needs)
      let round = 0
      const search = play(items, () => (++round === wrong) !== isOn(items, bad))
      if (search.end === 'found') assert.deepEqual(titles(search), [`Mod ${bad}`])
    }
    const more = list(16)
    const added = play(more, () => isOn(more, bad) || isOn(more, 30), (round) => {
      if (round === 2) more.push(mod(30))
    })
    if (added.end === 'found') assert.deepEqual(titles(added), [`Mod ${bad}`])
    const items = list(16)
    const search = play(items, () => isOn(items, bad), (round) => {
      const at = items.findIndex((item) => item.project?.id === `p${bad}`)
      if (round === 2 && at >= 0) items.splice(at, 1)
    })
    assert.notEqual(search.end, 'found')
  }
  const items = list(16)
  assert.equal(play(items, () => isOn(items, 2) || isOn(items, 9)).end, 'unclear')
})

test('a resource pack with the name of a mod is not touched', () => {
  const items = list(4)
  const search = start(items)
  const pack = { ...mod(3), project_type: 'resourcepack', enabled: false }
  assert.deepEqual(changes({ ...search, back: [] }, [...items, pack]), { on: [], off: [] })
  assert.equal(find(search, [...items, pack]).get(3), items[3])
})

test('with all mods off, a library stays on for a mod that cannot be turned off', () => {
  const locked = mod(50, [0])
  const items = list(9)
  let search = begin(items, (item, other) => !!other.project && item.needs.includes(other.project.id), [locked])
  while (!allOff(search)) search = answer(search, true, items)
  assert.deepEqual([search.round, search.on], [3, [0]])
})

test('mods that were off stay off, and removed, added and updated mods lose nothing', () => {
  const items = [...list(20), mod(20, [], false)]
  const search = play(
    items,
    () => isOn(items, 9),
    (round) => {
      if (round === 1) items.push(mod(30))
      if (round === 2) items.splice(items.findIndex((item) => item.project?.id === 'p2'), 1)
      const updated = items.find((item) => item.project?.id === 'p4')
      if (round === 2 && updated) updated.file_name = updated.enabled ? 'new.jar' : 'new.jar.disabled'
    },
  )
  assert.deepEqual(titles(search), ['Mod 9'])
  assert.deepEqual(missing(search, items).map((gone) => gone.title), ['Mod 2'])
  assert.equal(isOn(items, 20), false)
  assert.equal(isOn(items, 4), true)

  const all = list(8)
  const running = start(all)
  apply(running, all)
  assert.equal(answer(running, true, all.filter((_, i) => !running.on.includes(i))).end, 'gone')
})

test('an updated copy is not mixed up with an older copy that was off', () => {
  const copy = (file_name: string, enabled: boolean): Mod => ({ ...mod(1), file_name, enabled })
  const search = start([copy('a-1.jar.disabled', false), copy('a-2.jar', true)])
  assert.equal(find(search, [copy('a-1.jar.disabled', false), copy('a-3.jar.disabled', false)]).get(1)?.file_name, 'a-3.jar.disabled')
})

test('a search of 1.6.0 that is not over only puts everything back', () => {
  const items = list(8)
  const { pack: _, ...old } = start(items)
  apply(old as Search, items)
  const search = asSearch(old as Search) as Search
  assert.deepEqual(search.back, [])
  apply(search, items)
  assert.ok(items.every((item) => item.enabled))
  assert.equal(asSearch({ ...old, end: 'found' } as Search)?.back, null)
  assert.deepEqual(asSearch({ ...old, end: 'found', by: 'ai' } as Search)?.back, [])
})

test('after everything was put back, a mod the user turns off stays off', () => {
  const items = list(8)
  const search: Search = { ...start(items), back: [], isDone: true }
  items[3] = mod(3, [], false)
  assert.deepEqual(changes(search, items), { on: [], off: [] })
})
