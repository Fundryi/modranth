import { isOutage } from '../loader/src/public-api.ts'
import { Refusal } from './api.ts'
import { whyNoLogin } from './logins.ts'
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
  minecraftReachable: 'plugin:auth|check_reachable',
  minecraftAccounts: 'plugin:auth|get_users',
  signInMinecraft: 'plugin:auth|login',
  switchMinecraft: 'plugin:auth|set_default_user',
  signOutMinecraft: 'plugin:auth|remove_user',
  modrinthAccounts: 'plugin:mr-auth|get_all',
  signInModrinth: 'plugin:mr-auth|modrinth_login',
  stopModrinthSignIn: 'plugin:mr-auth|cancel_modrinth_login',
  switchModrinth: 'plugin:mr-auth|set_active',
  signOutModrinth: 'plugin:mr-auth|remove_account',
  deleteInstance: 'plugin:instance|instance_remove',
  addFile: 'plugin:instance|instance_add_project_from_path',
  readFolder: 'plugin:instance|instance_sync_content_files',
  exportable: 'plugin:instance|instance_get_pack_export_candidates',
  exportPack: 'plugin:instance|instance_export_mrpack',
  launcherFolder: 'plugin:import|get_default_launcher_path',
  importable: 'plugin:import|get_importable_instances',
  importInstance: 'plugin:install|install_import_instance',
  renameWorld: 'plugin:worlds|rename_world',
  deleteWorld: 'plugin:worlds|delete_world',
  makeFolder: 'plugin:files|file_create_directory',
  moveFile: 'plugin:files|file_rename',
  unpackFile: 'plugin:files|file_extract_zip',
  protocol: 'plugin:worlds|get_instance_protocol_version',
  serverStatus: 'plugin:worlds|get_server_status',
  addServer: 'plugin:worlds|add_server_to_instance',
  editServer: 'plugin:worlds|edit_server_in_instance',
  removeServer: 'plugin:worlds|remove_server_from_instance',
  desyncServer: 'plugin:worlds|desync_server',
  javas: 'plugin:jre|get_java_versions',
  findJavas: 'plugin:jre|jre_find_filtered_jres',
  saveSettings: 'plugin:settings|settings_set',
  noSandbox: 'plugin:settings|settings_sandbox_unavailable_reason',
  storeUsage: 'plugin:settings|store_usage',
  limitStore: 'plugin:settings|store_set_cache_limit',
  icon: 'plugin:instance|instance_edit_icon',
  groups: 'plugin:instance|instance_list_groups',
  makeGroup: 'plugin:instance|instance_create_group',
  joining: 'plugin:instance|instance_get_synced_option_join_preview',
  share: 'plugin:instance|instance_set_synced_option',
  everShared: 'plugin:instance|instance_get_initialized_synced_options',
  shareAll: 'plugin:instance|instance_set_global_synced_option',
  cancelJob: 'plugin:install|install_job_cancel',
  retryJob: 'plugin:install|install_job_retry',
  openPath: 'plugin:utils|open_path',
  makeShortcut: 'plugin:shortcuts|create_instance_shortcut',
  logFiles: 'plugin:logs|logs_get_logs',
  deleteLog: 'plugin:logs|logs_delete_logs_by_filename',
  sharedPacks: 'plugin:instance|instance_list_synced_packs',
  sharePreview: 'plugin:instance|instance_get_pack_sync_preview',
  sharePack: 'plugin:instance|instance_sync_pack',
  unsharePack: 'plugin:instance|instance_desync_pack',
  removeShared: 'plugin:instance|instance_remove_synced_pack',
  availableSkins: 'plugin:minecraft-skins|get_available_skins',
  availableCapes: 'plugin:minecraft-skins|get_available_capes',
  skinFile: 'plugin:minecraft-skins|get_dragged_skin_data',
  wearSkin: 'plugin:minecraft-skins|equip_skin',
  defaultSkin: 'plugin:minecraft-skins|unequip_skin',
  removeSkin: 'plugin:minecraft-skins|remove_custom_skin',
  sendSkin: 'plugin:minecraft-skins|flush_pending_skin_change_for_profile',
} as const

export type Command = keyof typeof COMMANDS

export const CLIENT_READS = ['collections.get', 'notifications_v2.getUserNotifications', 'users_v2.getCollections', 'users_v2.getFollowedProjects'] as const
export const CLIENT_CHANGES = ['collections.create', 'collections.delete', 'collections.edit'] as const
export const CLIENT_REQUESTS = ['POST /project/{id}/follow', 'DELETE /project/{id}/follow'] as const

export const isAboutAccounts = (command: Command) => /^plugin:(?:mr-)?auth\|/.test(COMMANDS[command])
export const isAboutSkins = (command: Command) => COMMANDS[command].startsWith('plugin:minecraft-skins|')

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
  renameWorld: ({ instance }: Sent) => instance,
  deleteWorld: ({ instance }: Sent) => instance,
  makeFolder: inInstance,
  moveFile: inInstance,
  unpackFile: inInstance,
  addFile: inInstance,
  deleteInstance: inInstance,
  sharePack: inInstance,
  unsharePack: inInstance,
  removeShared: anytime,
  create: anytime,
  createPack: anytime,
  run: anytime,
  runWorld: anytime,
  runServer: anytime,
  kill: anytime,
  installJava: anytime,
  useJava: anytime,
  exportPack: anytime,
  importInstance: anytime,
  signInMinecraft: anytime,
  switchMinecraft: anytime,
  signOutMinecraft: anytime,
  signInModrinth: anytime,
  switchModrinth: anytime,
  signOutModrinth: anytime,
  addServer: inInstance,
  editServer: inInstance,
  removeServer: inInstance,
  desyncServer: anytime,
  icon: inInstance,
  share: inInstance,
  deleteLog: inInstance,
  saveSettings: anytime,
  limitStore: anytime,
  makeGroup: anytime,
  shareAll: anytime,
  cancelJob: anytime,
  retryJob: anytime,
  openPath: anytime,
  makeShortcut: anytime,
  wearSkin: anytime,
  defaultSkin: anytime,
  removeSkin: anytime,
  sendSkin: anytime,
} satisfies Partial<Record<Command, (sent: Sent) => unknown>>

export type ChangingCommand = keyof typeof CHANGES
export type ReadingCommand = Exclude<Command, ChangingCommand>

const UNKNOWN_COMMAND = /command [\w|:]+ not found|command not found|plugin [\w-]+ not found|not allowed by ACL|invalid args `|commands of the app not reachable/i

export function refusalOf(e: unknown): Refusal {
  if (e instanceof Refusal) return e
  const { message, code } = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown }
  if (code === 'not_logged_in') return new Refusal('SIGNED_OUT', whyNoLogin(code) ?? '')
  if (String(code).startsWith('minecraft_auth_')) return new Refusal('APP_ERROR', whyNoLogin(code) ?? '')
  const said = typeof message === 'string' && message ? message : typeof e === 'string' ? e : 'The app gave no reason.'
  const text = hideText(said)
  if (UNKNOWN_COMMAND.test(text)) return new Refusal('CHANGED', `This version of the Modrinth App does not work with the MCP server here: ${text}`)
  if (isOutage(e)) return new Refusal('APP_ERROR', `Modrinth does not answer right now: ${text}`)
  return new Refusal('APP_ERROR', text)
}

export function accountRefusalOf(e: unknown): Refusal {
  if (e instanceof Refusal) return e
  const { message, code } = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown }
  if (UNKNOWN_COMMAND.test(String(message ?? e))) return new Refusal('CHANGED', 'This version of the Modrinth App does not work with the MCP server here. Only the user can look after his accounts, in the app.')
  const why = whyNoLogin(code)
  return new Refusal(code === 'not_logged_in' ? 'SIGNED_OUT' : 'APP_ERROR', why ?? 'The app could not do this with the account. What it said is left out, because it can hold a login key. The user can try it in the app and read it there.')
}

export function skinRefusalOf(e: unknown): Refusal {
  if (e instanceof Refusal) return e
  const { message, code } = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown }
  const said = String(message ?? e)
  if (UNKNOWN_COMMAND.test(said)) return new Refusal('CHANGED', 'This version of the Modrinth App does not work with the MCP server here. Only the user can change his skin, in the app.')
  if (code === 'network_error' && said.includes('429')) return new Refusal('APP_ERROR', 'Mojang takes no more changes for now, because there were too many. Wait some minutes, then try once.')
  if (code === 'network_error' && /\b40[13]\b/.test(said)) return new Refusal('APP_ERROR', 'Mojang did not accept the login of this Minecraft account. The user has to sign it out and in again in the app.')
  if (code === 'network_error' || /online profile for .* is not available/.test(said)) return new Refusal('APP_ERROR', 'Mojang does not answer for this account right now.')
  if (/invalid PNG|skin texture/i.test(said)) return new Refusal('BAD_REQUEST', 'This file is no skin. A skin is a readable .png of 64 x 64 or 64 x 32 pixels.')
  if (code === 'not_logged_in' || String(code).startsWith('minecraft_auth_')) return new Refusal(code === 'not_logged_in' ? 'SIGNED_OUT' : 'APP_ERROR', whyNoLogin(code) ?? '')
  return new Refusal('APP_ERROR', 'The app could not do this with the skin, for a reason it did not explain.')
}
