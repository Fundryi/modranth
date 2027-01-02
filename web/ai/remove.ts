import { hasNothingToKeep, isBinOn, isInBin } from '../modules/shared/bin.ts'
import { quoted, Refusal, type Args, type Hand, type Once } from './api.ts'
import { textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { list } from './files.ts'
import { ensureInTime, ensureUnused, holdWhile } from './guards.ts'
import { readInstance, type AppInstance } from './instances.ts'
import { whileAwaited } from './jobs.ts'
import { forget } from './kept.ts'
import { strings } from './ui/strings.ts'
import { readWorlds } from './worlds.ts'

interface Removal {
  work: Promise<unknown>
  name: string
}

const DELETE_WAIT_MS = 100 * 1000
const DELETE_KNOWN_MS = 2 * 60 * 1000

export function removeHands(app: App): Record<string, Hand> {
  const removals = new Map<string, Removal>()

  const look = async (args: Args) => {
    const instance = await readInstance(app, args)
    const { id, name, last_played: lastPlayed = null } = instance
    await ensureUnused(app, instance)
    const { worlds } = await readWorlds(app, id)
    const top = await list(app, id, '').catch(() => [])
    const saves = top.some((one) => one.name === 'saves' && one.type === 'directory') ? await list(app, id, 'saves') : []
    const others = saves.filter((one) => one.type !== 'file' && !worlds.some(({ folder }) => folder === one.name)).map((one) => one.name)
    const names = [...worlds.map((world) => world.name), ...others]
    const toBin = isBinOn() && !hasNothingToKeep(instance.install_stage, names.length)
    const once: Once = {
      action: 'deleteInstance',
      toBin,
      target: JSON.stringify([id, name, lastPlayed, worlds, others]),
      name,
      lines: names.length ? names.map((world) => strings.deleteWorld({ name: world })) : [strings.deleteNoWorlds],
    }
    return { instance, names, lastPlayed, once }
  }

  const begin = ({ id, name }: AppInstance, args: Args): Removal => {
    let isSent = false
    const drop = () => {
      if (removals.get(id) === removal) removals.delete(id)
    }
    const work = app.change('deleteInstance', { instanceId: id }, args, () => {
      isSent = true
      holdWhile(id, work)
    }).then(() => {
      try {
        forget(app, id)
      } catch {}
    }, (e) => {
      if (!isSent) throw e
      const { code, message } = refusalOf(e)
      throw new Refusal(code, `The app could not delete ${quoted(name)} completely, and some of its files may be gone: ${message}`)
    })
    const removal = { work, name }
    const later = () => void app.win.setTimeout(drop, DELETE_KNOWN_MS)
    removals.set(id, removal)
    work.then(later, () => (isSent ? later() : drop()))
    return removal
  }

  const finish = async (id: string, removal: Removal, args: Args) => {
    const told = await whileAwaited(app, args, removal.work.then(() => null, (e: unknown) => ({ e })), DELETE_WAIT_MS)
    if (!told) throw new Refusal('NOT_READY', `The app is still deleting ${quoted(removal.name)}. Call again, it goes on.`)
    if (!told.result) return { deleted: true, inBin: isInBin(id) }
    if (removals.get(id) === removal) removals.delete(id)
    throw told.result.e
  }

  return {
    async deleteInstance(args) {
      const id = textOf(args, 'id')
      const known = removals.get(id)
      if (known) return finish(id, known, args)
      for (;;) {
        const { names, lastPlayed, once } = await look(args)
        app.consent.ensureMay(['deleteInstance'], args)
        if (args.apply !== true) return { name: once.name, worlds: names, lastPlayed, toBin: once.toBin }
        await app.consent.allowOnce(once, args)
        const begun = await app.alone(id, async () => {
          const other = removals.get(id)
          if (other) return other
          const now = await look(args)
          ensureInTime(args)
          return now.once.target === once.target ? begin(now.instance, args) : null
        })
        if (begun) return finish(id, begun, args)
      }
    },
  }
}
