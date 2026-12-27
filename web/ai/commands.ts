import { isOutage } from '../loader/src/public-api.ts'
import { Refusal } from './api.ts'
import { hideText } from './private.ts'

export const COMMANDS = {
  instances: 'plugin:instance|instance_list',
  instance: 'plugin:instance|instance_get',
  folder: 'plugin:instance|instance_get_full_path',
  content: 'plugin:instance|instance_get_content_items',
  packContent: 'plugin:instance|instance_get_linked_modpack_content',
  java: 'plugin:instance|instance_get_optimal_jre_key',
  toggle: 'plugin:instance|instance_toggle_disable_project',
  remove: 'plugin:instance|instance_remove_project',
  switchVersion: 'plugin:instance|instance_switch_project_version_with_dependencies',
  addVersion: 'plugin:instance|instance_add_project_from_version',
  run: 'plugin:instance|instance_run',
  processes: 'plugin:process|process_get_all',
  kill: 'plugin:process|process_kill',
  log: 'plugin:logs|logs_get_output_by_filename',
  launcherLog: 'plugin:logs|logs_get_latest_log_cursor',
  files: 'plugin:files|file_list',
  file: 'plugin:files|file_read',
  writeFile: 'plugin:files|file_write',
  removeFile: 'plugin:files|file_delete',
  create: 'plugin:install|install_create_instance',
  createPack: 'plugin:install|install_create_modpack_instance',
  copy: 'plugin:install|install_duplicate_instance',
  install: 'plugin:install|install_existing_instance',
  jobs: 'plugin:install|install_job_list',
  job: 'plugin:install|install_job_get',
  edit: 'plugin:instance|instance_edit',
  packInfo: 'plugin:instance|instance_get_linked_modpack_info',
  updatePack: 'plugin:instance|instance_update_managed_modrinth_version',
  repairPack: 'plugin:instance|instance_repair_managed_modrinth',
  refresh: 'plugin:instance|instance_refresh_content_updates',
  freeze: 'plugin:instance|instance_set_project_locked',
  shared: 'plugin:instance|instance_get_global_synced_options',
  sharing: 'plugin:instance|instance_get_synced_options_overview',
  linkShared: 'plugin:instance|instance_rebuild_synced_options',
  games: 'plugin:metadata|metadata_get_game_versions',
  loaders: 'plugin:metadata|metadata_get_loader_versions',
  neededJava: 'plugin:instance|instance_get_recommended_java_version',
  testJava: 'plugin:jre|jre_test_jre',
  installJava: 'plugin:jre|jre_auto_install_java',
  readJava: 'plugin:jre|jre_get_jre',
  useJava: 'plugin:jre|set_java_version',
  computerMemory: 'plugin:jre|jre_get_max_memory',
  worlds: 'plugin:worlds|get_instance_worlds',
  backupWorld: 'plugin:worlds|backup_world',
  runWorld: 'plugin:worlds|start_join_singleplayer_world',
  runServer: 'plugin:worlds|start_join_server',
  settings: 'plugin:settings|settings_get',
} as const

export type Command = keyof typeof COMMANDS

type Sent = Record<string, unknown>
const inInstance = ({ instanceId }: Sent) => instanceId
const anytime = () => null

export const CHANGES = {
  toggle: inInstance,
  remove: inInstance,
  switchVersion: inInstance,
  addVersion: inInstance,
  freeze: inInstance,
  writeFile: inInstance,
  removeFile: inInstance,
  install: inInstance,
  edit: inInstance,
  updatePack: inInstance,
  repairPack: inInstance,
  linkShared: inInstance,
  copy: ({ request }: Sent) => (request as Sent).sourceInstanceId,
  backupWorld: ({ instance }: Sent) => instance,
  create: anytime,
  createPack: anytime,
  run: anytime,
  runWorld: anytime,
  runServer: anytime,
  kill: anytime,
  installJava: anytime,
  useJava: anytime,
} satisfies Partial<Record<Command, (sent: Sent) => unknown>>

export type ChangingCommand = keyof typeof CHANGES
export type ReadingCommand = Exclude<Command, ChangingCommand>

const UNKNOWN_COMMAND = /command [\w|:]+ not found|command not found|plugin [\w-]+ not found|not allowed by ACL|invalid args `|commands of the app not reachable/i

export function refusalOf(e: unknown): Refusal {
  if (e instanceof Refusal) return e
  const { message, code } = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown }
  const said = typeof message === 'string' && message ? message : typeof e === 'string' ? e : 'The app gave no reason.'
  const text = hideText(said)
  if (code === 'not_logged_in') return new Refusal('SIGNED_OUT', 'No Minecraft account is signed in. The user has to sign in, in the Modrinth App.')
  if (UNKNOWN_COMMAND.test(text)) return new Refusal('CHANGED', `This version of the Modrinth App does not work with the MCP server here: ${text}`)
  if (isOutage(e)) return new Refusal('APP_ERROR', `Modrinth does not answer right now: ${text}`)
  return new Refusal('APP_ERROR', text)
}
