import type { ReadyApi } from '../../loader/src/api.ts'
import { isSearching, isSwitching } from './crash-search.ts'
import { words } from './words.ts'

const PROCESSES = 'plugin:process|process_get_by_instance_id'

async function whyNotWhilePlaying(api: ReadyApi, instance: string): Promise<string> {
  const running = await api.appCommand<unknown>(PROCESSES, { instanceId: instance }).catch(() => null)
  const launch = api.rootProvide<{ isStarting?(id: string): boolean }>('modrinth:instanceLaunchState')
  if (!Array.isArray(running) || typeof launch?.isStarting !== 'function') return words.unclear
  return running.length || launch.isStarting(instance) ? words.playing : ''
}

export async function whyNotNow(api: ReadyApi, instance: string, mayPlay = false): Promise<string> {
  const reason = mayPlay ? '' : await whyNotWhilePlaying(api, instance)
  if (reason) return reason
  if (isSwitching(instance)) return words.changing
  if (isSearching(instance)) return words.searching
  const own = api.contentQuery<Array<{ id: string; install_stage?: string }>>(['instances', 'list'])?.find(({ id }) => id === instance)
  return own && own.install_stage !== 'installed' ? words.changing : ''
}
