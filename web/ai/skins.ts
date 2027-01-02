import { IS_SEEN } from './accounts.ts'
import { quoted, Refusal, type Args, type Hand } from './api.ts'
import { keep, MODULE, readStored, sleep, textOf, type App } from './app.ts'
import { refusalOf } from './commands.ts'
import { keepGoing } from './going.ts'
import { ensureInTime } from './guards.ts'
import { runningIds } from './instances.ts'
import { ANYWAY, ensureLogin } from './online.ts'
import { strings } from './ui/strings.ts'

interface Skin {
  texture_key: string
  name?: string | null
  section?: string | null
  variant: 'CLASSIC' | 'SLIM' | 'UNKNOWN'
  cape_id?: string | null
  texture: string
  source: 'default' | 'custom_external' | 'custom'
  is_equipped: boolean
}

interface Cape {
  id: string
  name: string
  is_equipped: boolean
}

interface Seen {
  who: string
  account: string
  skins: Skin[]
  capes: Cape[]
  worn: Skin | null
}

interface Wish {
  do: 'use' | 'add' | 'cape' | 'remove' | 'default'
  id: string
  path: string
  variant?: 'classic' | 'slim'
  cape?: string | null
}

interface Look {
  skin: string
  variant: string | null
  cape: string | null
}

const SKINS = Symbol('skins')
const KEPT = 'kept.skins'
const MOST_KEPT = 5
const DOES = ['use', 'add', 'cape', 'remove', 'default']
const VARIANTS = ['classic', 'slim']
const KEY_LETTERS = 12
const CAPE_LETTERS = 8
const CHANGE_TAKES_MS = 10 * 60 * 1000
const MOJANG_FRESH_MS = 6000
const WHOLE_PNG = /^(?:[A-Za-z]:[\\/]|\/(?!\/)).*\.png$/i
const PAGE = '/skins'
const NOT_SEEN = 'Mojang does not answer for this account right now, so it is not known which skin is worn.'
const STILL_GOING = 'Mojang still works on the skin. Make the same call again to get the result, the user is not asked twice.'

const variantOf = ({ variant }: Skin): string => (variant === 'SLIM' ? 'slim' : 'classic')
const capeIdOf = (id: string) => id.replaceAll('-', '').slice(0, CAPE_LETTERS)
const idOf = (skin: Skin) => `${skin.texture_key.replace(/^local-/, '').slice(0, KEY_LETTERS)}-${variantOf(skin)}`
const keptIdOf = (skin: Skin) => `${idOf(skin)}-${skin.cape_id ? capeIdOf(skin.cape_id) : 'none'}`
const isSame = (a: Skin, b: Skin) => a.texture_key === b.texture_key && a.variant === b.variant && (a.cape_id ?? null) === (b.cape_id ?? null)

function readWish(args: Args): Wish {
  const act = args.do as Wish['do']
  const { variant, cape } = args
  if (!DOES.includes(act)) throw new Refusal('BAD_REQUEST', `"do" is one of ${DOES.join(', ')}.`)
  if (variant !== undefined && variant !== null && !VARIANTS.includes(String(variant))) throw new Refusal('BAD_REQUEST', '"variant" is classic (wide arms) or slim.')
  if (cape !== undefined && cape !== null && typeof cape !== 'string') throw new Refusal('BAD_REQUEST', '"cape" is the id of a cape.')
  if (act === 'cape' && cape === undefined) throw new Refusal('BAD_REQUEST', '"cape" is missing.')
  const path = act === 'add' ? textOf(args, 'path') : ''
  if (path && !WHOLE_PNG.test(path)) throw new Refusal('BAD_REQUEST', '"path" is the whole path of a .png on this computer.')
  return { do: act, id: act === 'use' || act === 'remove' ? textOf(args, 'id') : '', path, ...(variant ? { variant: variant as 'classic' | 'slim' } : {}), ...(cape !== undefined && { cape }) }
}

function armsOf(app: App, texture: string): Promise<'CLASSIC' | 'SLIM'> {
  const unknown = () => new Refusal('BAD_REQUEST', 'It could not be seen whether this skin has wide or slim arms. Say it with "variant": classic or slim.')
  return new Promise((resolve, reject) => {
    const image = app.win.document.createElement('img')
    image.crossOrigin = 'anonymous'
    image.onerror = () => reject(unknown())
    image.onload = () => {
      try {
        const canvas = app.win.document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d')
        if (!context) throw unknown()
        context.drawImage(image, 0, 0)
        const { data } = context.getImageData(54, 20, 2, 12)
        resolve(data.some((value, i) => i % 4 === 3 && value !== 0) ? 'CLASSIC' : 'SLIM')
      } catch {
        reject(unknown())
      }
    }
    image.src = texture
  })
}

export function skinHands(app: App): Record<string, Hand> {
  const going = keepGoing<object>(app)

  const readKept = (): Skin[] => {
    const all = readStored<Skin[]>(app.store, MODULE, KEPT)
    return Array.isArray(all) ? all : []
  }

  const keepSkin = (skin: Skin, isInApp: boolean): string => {
    const id = keptIdOf(skin)
    const others = readKept().filter((one) => keptIdOf(one) !== id).slice(0, MOST_KEPT - 1)
    const isKept = keep(app.store, MODULE, KEPT, [skin, ...others]) || (isInApp && keep(app.store, MODULE, KEPT, [{ ...skin, texture: '' }, ...others]))
    if (!isKept) throw new Refusal('APP_ERROR', 'The old skin cannot be saved, so it could not be brought back later. Nothing was changed.')
    return id
  }

  const look = async (who?: string): Promise<Seen> => {
    const { id, name, [IS_SEEN]: isSeen } = await ensureLogin(app, 'minecraft', who)
    const skins = await app.call<Skin[]>('availableSkins')
    await ensureLogin(app, 'minecraft', id)
    const capes = await app.call<Cape[]>('availableCapes')
    return { who: id, account: name, skins, capes, worn: (isSeen && skins.find((skin) => skin.is_equipped)) || null }
  }

  const nameOf = (skin: Skin, { skins }: Seen): string => {
    if (skin.name) return skin.name
    const at = skins.filter(({ source }) => source === 'custom').findIndex((one) => one.texture_key === skin.texture_key)
    return at < 0 ? 'Own skin' : `Saved skin ${at + 1}`
  }
  const capeOf = (skin: Skin, { capes }: Seen) => capes.find(({ id }) => id === skin.cape_id)?.name ?? null
  const show = (skin: Skin, seen: Seen): Look => ({ skin: nameOf(skin, seen), variant: variantOf(skin), cape: capeOf(skin, seen) })

  const findSkin = (id: string, { skins }: Seen): Skin => {
    const own = skins.find((skin) => idOf(skin) === id)
    if (own) return own
    const kept = readKept().find((skin) => keptIdOf(skin) === id)
    const there = kept && skins.find(({ texture_key: key }) => key === kept.texture_key)
    if (!kept || (!there && !kept.texture)) throw new Refusal('NOT_FOUND', `There is no skin with the id "${id}".`)
    return there ? { ...there, variant: kept.variant, cape_id: kept.cape_id ?? null } : { ...kept, source: 'custom_external' }
  }

  const findCape = (id: string, { capes }: Seen): Cape => {
    const cape = capes.find((one) => capeIdOf(one.id) === id)
    if (!cape) throw new Refusal('NOT_FOUND', `This account has no cape with the id "${id}".`)
    return cape
  }

  const wornIn = ({ worn }: Seen): Skin => {
    if (!worn) throw new Refusal('APP_ERROR', `${NOT_SEEN} Nothing was changed. Try again later.`)
    return worn
  }

  const targetOf = (wish: Wish, seen: Seen, file?: Skin): Skin | null => {
    const worn = wornIn(seen)
    if (wish.do === 'default') return null
    const skin = file ?? (wish.do === 'use' ? findSkin(wish.id, seen) : worn)
    const cape = wish.cape === undefined ? (wish.do === 'add' ? worn.cape_id : skin.cape_id) : wish.cape && findCape(wish.cape, seen).id
    return { ...skin, cape_id: seen.capes.some(({ id }) => id === cape) ? cape : null, ...(wish.variant && { variant: wish.variant === 'slim' ? 'SLIM' : 'CLASSIC' }), is_equipped: false }
  }

  const readFile = async (path: string, args: Args): Promise<Skin> => {
    ensureInTime(args)
    app.consent.ensureStillMay(args)
    const bytes = new Uint8Array(await app.call<number[]>('skinFile', { path }))
    let text = ''
    for (const byte of bytes) text += String.fromCharCode(byte)
    return { texture_key: `modranth-${Date.now()}`, name: null, section: null, variant: 'UNKNOWN', cape_id: null, texture: `data:image/png;base64,${btoa(text)}`, source: 'custom_external', is_equipped: false }
  }

  const change = async (who: string, command: 'wearSkin' | 'defaultSkin' | 'removeSkin', sent: Record<string, unknown>, request: Args) => {
    await ensureLogin(app, 'minecraft', who, request === ANYWAY ? undefined : CHANGE_TAKES_MS)
    await app.change(command, sent, request)
  }
  const send = (who: string) => app.change('sendSkin', { profileId: who }, ANYWAY)

  const stopTrying = async (who: string, old: Skin): Promise<void> => {
    const nothing = { ...old, texture_key: `modranth-${Date.now()}`, is_equipped: false }
    await change(who, 'wearSkin', { skin: nothing }, ANYWAY)
    await change(who, 'removeSkin', { skin: nothing }, ANYWAY)
  }

  const bringBack = async (who: string, old: Skin, isThere: (worn: Skin) => boolean): Promise<string | null> => {
    const stuck = 'The app still tries to send the new skin again and again, and the game may not start until then. Ask the user to close the app and start it again.'
    const stop = () => stopTrying(who, old).then(() => true, () => false)
    if (!(await stop())) return stuck
    await sleep(app.win, MOJANG_FRESH_MS)
    const after = await look(who).catch(() => null)
    if (!after?.worn) return 'The app has stopped trying, so the game starts as before. Which skin is worn now is not known, because Mojang does not answer.'
    if (isSame(after.worn, old)) return 'The old skin is still worn, and the game starts as before.'
    if (isThere(after.worn)) return null
    try {
      await change(who, 'wearSkin', { skin: { ...old, is_equipped: false } }, ANYWAY)
      await send(who)
      return 'Only a part of it had arrived, so the old skin was put on again.'
    } catch {
      return (await stop()) ? `Only a part of it has arrived, and the old skin could not be put on again. The game starts as before. Now worn: ${JSON.stringify(show(after.worn, after))}.` : stuck
    }
  }

  const showInApp = () => {
    void Promise.resolve().then(() => app.api().rootProvide<{ value?: { refreshValues?(): Promise<void> } | null }>('modrinth:minecraftAccounts')?.value?.refreshValues?.()).catch(() => {})
  }

  const pageNotes = () => (app.api().route().path.startsWith(PAGE) ? ['The open page with the skins shows it after the user has left it and come back.'] : [])
  const notesNow = async (): Promise<string[]> => [
    ...((await runningIds(app)).size ? ['A game that runs already shows it only after the user has joined his world or server again.'] : []),
    ...pageNotes(),
  ]

  const remove = async (who: string, id: string, args: Args): Promise<object> => {
    ensureInTime(args)
    const seen = await look(who)
    const skin = removable(id, seen)
    const before = keepSkin(skin, false)
    await change(who, 'removeSkin', { skin }, args)
    const after = await look(who)
    if (after.skins.some(({ source, texture_key: key }) => source === 'custom' && key === skin.texture_key)) throw new Refusal('APP_ERROR', 'The app did not remove the skin.')
    return { applied: true, removed: nameOf(skin, seen), now: show(wornIn(after), after), before, notes: ['do=use with the id in "before" puts it on again, and it is saved in the app again then.', ...pageNotes()] }
  }

  const wear = async (who: string, wish: Wish, args: Args): Promise<object> => {
    ensureInTime(args)
    const seen = await look(who)
    const old = wornIn(seen)
    const target = targetOf(wish, seen, wish.path ? await readFile(wish.path, args) : undefined)
    if (target?.variant === 'UNKNOWN') target.variant = await armsOf(app, target.texture)
    const isThere = (worn: Skin) => (target ? worn.variant === target.variant && (worn.cape_id ?? null) === (target.cape_id ?? null) && (wish.path ? worn.texture_key !== old.texture_key : worn.texture_key === target.texture_key) : worn.source === 'default' && !worn.cape_id)
    const was = show(old, seen)
    if (target && isSame(old, target)) return { applied: true, was, now: was, notes: ['It is worn already, so nothing was sent.'] }
    const before = keepSkin(old, old.source !== 'custom_external')
    await change(who, target ? 'wearSkin' : 'defaultSkin', target ? { skin: target } : {}, args)
    try {
      await send(who)
    } catch (e) {
      const why = await bringBack(who, old, isThere)
      showInApp()
      if (why) throw new Refusal('APP_ERROR', `${refusalOf(e).message} ${why}`)
    }
    showInApp()
    const after = await look(who).catch(() => null)
    const notes = await notesNow().catch(() => [])
    return { applied: true, was, now: after?.worn ? show(after.worn, after) : target && show(target, seen), before, ...(notes.length && { notes }) }
  }

  const removable = (id: string, seen: Seen): Skin => {
    const skin = findSkin(id, seen)
    const worn = wornIn(seen)
    if (!seen.skins.includes(skin) || skin.source !== 'custom') throw new Refusal('REFUSED', 'Only a skin that is saved in the app can be removed.')
    if (skin.texture_key === worn.texture_key) throw new Refusal('REFUSED', 'This skin is worn right now. Put on another one first.')
    return skin
  }

  const linesOf = (wish: Wish, target: Skin | null, seen: Seen): string[] => {
    const account = strings.skinAccount({ name: seen.account })
    if (wish.do === 'remove') return [account, strings.skinRemove({ name: target ? nameOf(target, seen) : '' })]
    const cape = target && capeOf(target, seen)
    const last = cape ? strings.cape({ name: cape }) : strings.capeNone
    if (!target) return [account, strings.skinDefault, last]
    if (wish.path) return [account, strings.skinFile({ path: wish.path }), ...(wish.variant ? [wish.variant === 'slim' ? strings.skinSlim : strings.skinClassic] : []), last]
    return [account, strings.skinWear({ name: nameOf(target, seen) }), target.variant === 'SLIM' ? strings.skinSlim : strings.skinClassic, last]
  }

  return {
    async skins() {
      const seen = await look()
      const { skins, capes, worn } = seen
      return {
        skins: [
          ...skins.map((skin) => ({ id: idOf(skin), name: nameOf(skin, seen), variant: variantOf(skin), ...(worn && { in_use: skin === worn }) })),
          ...readKept().map((skin) => ({ id: keptIdOf(skin), name: `${nameOf(skin, seen)}, as it was before a change${capeOf(skin, seen) ? `, with the cape ${capeOf(skin, seen)}` : ''}`, variant: variantOf(skin), ...(worn && { in_use: false }) })),
        ],
        capes: capes.map(({ id, name, is_equipped: on }) => ({ id: capeIdOf(id), name, ...(worn && { in_use: on }) })),
        ...(!worn && { notes: [NOT_SEEN] }),
      }
    },
    async skin(args) {
      const wish = readWish(args)
      app.consent.ensureMay(['skins'], args)
      const { id: who } = await ensureLogin(app, 'minecraft')
      const about = `${who}\n${JSON.stringify(wish)}`
      if (args.apply === true && going.find(about)) return going.join(about, args, STILL_GOING)
      const seen = await look(who)
      const worn = wornIn(seen)
      const file: Skin | undefined = wish.path ? { ...worn, texture_key: '', name: 'the skin in this file', variant: 'UNKNOWN' } : undefined
      const target = wish.do === 'remove' ? removable(wish.id, seen) : targetOf(wish, seen, file)
      if (args.apply !== true) {
        const was = show(worn, seen)
        if (wish.do === 'remove') return { applied: false, removes: target && nameOf(target, seen), now: was, before: target && keptIdOf(target), notes: ['It goes only from the saved skins of the app.'] }
        const now = target ? { ...show(target, seen), ...(target.variant === 'UNKNOWN' && { variant: null }) } : { skin: 'the one Minecraft gives this account by itself', variant: null, cape: null }
        const isLost = wish.cape === undefined && was.cape && !now.cape
        return { applied: false, was, now, before: keptIdOf(worn), notes: ['Everyone who plays with the user sees it.', ...(isLost ? [`The cape ${quoted(was.cape ?? '')} comes off with it.`] : []), ...(await notesNow())] }
      }
      await app.consent.allowOnce({ action: 'skins', target: about, name: seen.account, lines: linesOf(wish, target, seen) }, args)
      if (!going.find(about)) going.begin(about, about, () => app.alone(SKINS, () => (wish.do === 'remove' ? remove(who, wish.id, args) : wear(who, wish, args))))
      return going.join(about, args, STILL_GOING)
    },
  }
}
