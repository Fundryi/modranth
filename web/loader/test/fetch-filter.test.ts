import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LoaderStats } from '../src/api.ts'
import { installFetchFilter, Refused } from '../src/fetch-filter.ts'

const COMMAND = 'plugin:cache|get_project'
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function app(answer: () => Response | Promise<Response> = () => told('ok', 'from the app')) {
  const reports: string[] = []
  const events: string[] = []
  const realFetch = async () => {
    events.push('asked')
    return answer()
  }
  const win = { fetch: realFetch, setTimeout, clearTimeout } as unknown as Window & { fetch: typeof fetch }
  const stats = { ipcSeen: 0, ipcAnswered: {}, ipcPassedThrough: {}, httpAnswered: {}, fallbackWarningSeen: false, errors: [] as string[] } as unknown as LoaderStats
  const filter = installFetchFilter(win, stats, (line) => reports.push(line))
  assert.ok(filter)
  const send = (args: unknown = { id: 'a' }) => win.fetch(`http://ipc.localhost/${encodeURIComponent(COMMAND)}`, { method: 'POST', body: JSON.stringify(args) })
  return { win, realFetch, filter, reports, events, stats, send }
}

const told = (kind: 'ok' | 'error', value: unknown) => new Response(JSON.stringify(value), { headers: { 'Tauri-Response': kind } })

test('a command is held, then answered, then followed', async () => {
  const { filter, events, send } = app()
  filter.followIpc(COMMAND, () => {
    events.push('sent')
    return (value) => events.push(`followed ${value}`)
  }, 'a')
  filter.answerIpc(COMMAND, () => {
    events.push('answered')
    return { value: 'ours' }
  }, 'a')
  filter.holdIpc(COMMAND, () => wait(5).then(() => events.push('held')), 'a')
  assert.equal(await (await send()).json(), 'ours')
  await wait(1)
  assert.deepEqual(events, ['held', 'answered', 'sent', 'followed ours'])
})

test('a gate waits as long as it needs, can refuse, and hears how it ended', async () => {
  const { filter, events, reports, send } = app()
  const stop = filter.gateIpc(COMMAND, async () => {
    await wait(5)
    events.push('ready')
    return (isDone) => void events.push(`done ${isDone}`)
  }, 'a')
  filter.gateIpc(COMMAND, async () => {
    throw new Error('a fault of ours')
  }, 'b')
  assert.equal(await (await send()).json(), 'from the app')
  filter.gateIpc(COMMAND, async () => {
    throw new Refused('not with this account')
  }, 'c')
  const refused = await send()
  assert.deepEqual([refused.headers.get('Tauri-Response'), await refused.json()], ['error', { message: 'not with this account', code: 'modranth_refused' }])
  assert.deepEqual(events, ['ready', 'asked', 'done true', 'ready', 'done false'])
  assert.equal(reports.length, 2)
  stop()
})

test('the first later answer with a value counts and is taken once', async () => {
  const { filter, events, send } = app()
  let taken = 0
  let followed: unknown
  filter.answerLater(COMMAND, async () => null, 'a')
  filter.answerLater(COMMAND, async () => () => ({ taken: ++taken }), 'b')
  filter.followIpc(COMMAND, () => (value) => (followed = value), 'c')
  const value = await (await send()).json()
  await wait(1)
  assert.deepEqual([value, followed, taken, events], [{ taken: 1 }, { taken: 1 }, 1, []])
  assert.notEqual(value, followed)
})

test('an error of the app stays an error when a later answer fails', async () => {
  const { filter, reports, send } = app(() => told('error', 'database locked'))
  filter.answerLater(COMMAND, async () => () => {
    throw new Error('old')
  }, 'a/later')
  const response = await send()
  assert.equal(response.headers.get('Tauri-Response'), 'error')
  assert.equal(await response.json(), 'database locked')
  assert.deepEqual(reports, [`a/later: later answer to ${COMMAND} threw (old)`])
})

test('a later answer that takes too long does not keep the app waiting', async () => {
  const { filter, events, send } = app()
  filter.answerLater(COMMAND, () => new Promise(() => {}), 'a')
  assert.equal(await (await send()).json(), 'from the app')
  assert.deepEqual(events, ['asked'])
})

test('a fault of one handler touches neither the others nor the app', async () => {
  const { filter, events, reports, stats, send } = app()
  const fail = () => {
    throw new Error('bad')
  }
  for (const add of [filter.holdIpc, filter.answerIpc, filter.answerLater, filter.followIpc]) add(COMMAND, fail, 'bad/one')
  filter.onIpc(fail)
  filter.holdIpc(COMMAND, async () => events.push('held'), 'good')
  filter.answerIpc(COMMAND, () => void events.push('heard'), 'good')
  filter.followIpc(COMMAND, () => (value) => events.push(`followed ${value}`), 'good')
  assert.equal(await (await send()).json(), 'from the app')
  await wait(1)
  assert.deepEqual(events, ['held', 'heard', 'asked', 'followed from the app'])
  assert.equal(reports.length, 4)
  assert.equal(stats.errors.length, 1)
})

test('what was asked early is not asked again, also when the app is held meanwhile', async () => {
  const { filter, events, send, win } = app()
  const invoke = (_: string, args: unknown) => win.fetch(`http://ipc.localhost/${encodeURIComponent(COMMAND)}`, { body: JSON.stringify(args) }).then((r) => r.json())
  filter.holdIpc(COMMAND, () => wait(5), 'a')
  const early = filter.askEarly(COMMAND, { id: 'a' }, true, invoke)
  const response = await send()
  assert.deepEqual([await early, await response.json(), events], ['from the app', 'from the app', ['asked']])
})

test('a handler may take itself away while it runs, and at the end the app has its own fetch again', async () => {
  const { filter, events, send, win, realFetch } = app()
  const stop = filter.followIpc(COMMAND, () => stop(), 'a')
  filter.followIpc(COMMAND, () => void events.push('second'), 'b')
  await send()
  filter.uninstall()
  assert.deepEqual(events, ['asked', 'second'])
  assert.equal(win.fetch, realFetch)
})
