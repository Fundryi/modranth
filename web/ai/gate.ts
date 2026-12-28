import { Refusal, type Args } from './api.ts'
import type { App } from './app.ts'
import { CHANGES, type ChangingCommand } from './commands.ts'
import { ensureClosed, ensureInTime } from './guards.ts'
import type { AppInstance } from './instances.ts'

export const GOES_ON = { copy: {}, java: {}, undo: {}, world: {}, export: {} } satisfies Record<string, Args>

export function ensureWanted(request: Args, isOn: () => boolean): void {
  if (Object.values(GOES_ON).includes(request)) {
    if (!isOn()) throw new Refusal('SWITCHED_OFF', 'The MCP server is switched off.')
    return
  }
  if (typeof request.until !== 'number' && !(request.signal instanceof AbortSignal)) throw new Refusal('APP_ERROR', 'It is not known who wants this change, so it was not made.')
  ensureInTime(request)
}

export async function passGate(app: App, command: ChangingCommand, sent: Record<string, unknown>, request: Args, isOn: () => boolean): Promise<void> {
  ensureWanted(request, isOn)
  const isFromAi = request.until !== Infinity && !Object.values(GOES_ON).includes(request)
  if (isFromAi) app.consent.ensureStillMay(request)
  const id = CHANGES[command](sent)
  if (id !== null) {
    if (typeof id !== 'string') throw new Refusal('APP_ERROR', 'It is not known which instance this changes, so it was not made.')
    const nameless = { id, name: id } as AppInstance
    await ensureClosed(app, nameless).catch(async () => ensureClosed(app, await app.call<AppInstance>('instance', { instanceId: id }).catch(() => nameless)))
  }
  ensureWanted(request, isOn)
  if (isFromAi) app.consent.ensureStillMay(request)
}
