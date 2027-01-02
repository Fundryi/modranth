import type { ReadyApi } from '../../../loader/src/api.ts'
import { ACCOUNT_COMMANDS } from '../../shared/accounts.ts'

const SIGN_IN = 'plugin:auth|login'
const CHANGES_ACCOUNT = [ACCOUNT_COMMANDS.use, 'plugin:auth|remove_user']
const SKINS = ['get_available_capes', 'get_available_skins', 'add_and_equip_custom_skin', 'equip_skin', 'remove_custom_skin', 'save_custom_skin', 'set_custom_skin_order', 'unequip_skin']
const USES_ACCOUNT = [...CHANGES_ACCOUNT, ACCOUNT_COMMANDS.list, SIGN_IN, 'plugin:auth|get_default_user', ...SKINS.map((name) => `plugin:minecraft-skins|${name}`)]

export const OURS = { by: 'modranth' }

const going = new Map<Promise<void>, string>()
let held: Promise<void> | null = null

const isGoing = (...commands: string[]) => [...going.values()].some((command) => commands.includes(command))

export const isSigningIn = () => isGoing(SIGN_IN)
export const isBeingChanged = () => isGoing(...CHANGES_ACCOUNT)

function open(): { end: Promise<void>; done(): void } {
  let done = () => {}
  const end = new Promise<void>((resolve) => {
    done = resolve
  })
  return { end, done }
}

export async function holdAccount(): Promise<() => void> {
  while (held) await held
  const { end, done } = open()
  held = end
  await Promise.all([...going].filter(([, command]) => command !== SIGN_IN).map(([other]) => other))
  return () => {
    held = null
    done()
  }
}

export function watchAccount(api: ReadyApi, onChosen: () => void): void {
  for (const command of USES_ACCOUNT) {
    const enter = async () => {
      while (held) await held
      const { end, done } = open()
      going.set(end, command)
      return (isDone: boolean) => {
        going.delete(end)
        if (isDone && command === ACCOUNT_COMMANDS.use) onChosen()
        done()
      }
    }
    api.gateCommand(command, (args) => ((args as Partial<typeof OURS> | undefined)?.by === OURS.by ? null : enter()))
  }
}
