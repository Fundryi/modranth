import { build, type Plugin } from 'esbuild'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHANGES, CLIENT_CHANGES, CLIENT_READS, CLIENT_REQUESTS, COMMANDS } from './ai/commands.ts'
import { compile, ENGLISH } from './loader/src/texts.ts'

type Flavor = 'normal' | 'break-pin' | 'break-all' | 'break-new' | 'break-features' | 'ask-stale'

const root = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }
const ANCHOR_KINDS: Record<string, string[]> = {
  ipc: ['command'],
  i18n: ['id'],
  route: ['path'],
  component: ['name'],
  selector: ['css'],
  text: ['value'],
  provide: ['key', 'fields'],
  media: ['query'],
}
const MODULE_PLACES = ['own', 'extras']
const PICTURE_COLOURS = ['deep', 'page', 'raised', 'control', 'line', 'strong', 'text', 'quiet', 'brand', 'on-brand'].map((name) => `--m-${name}`)
const CHUNK_KINDS = ['ipc', 'component', 'text']
const BREAK_NEW = ['plus-upsell', 'hosting-promo', 'nags', 'news']
const P2_MODULES = ['ads', ...BREAK_NEW]
const BROKEN_PROVIDE_KEY = 'modrinth:pageContextBroken'
const BROKEN_LAYOUT_TEXT = 'sidebar-teleport-target-broken'
const SEED_STALE_ASK = `try {
  if (window === window.top && ['http://tauri.localhost', 'tauri://localhost'].includes(location.origin) && !localStorage.getItem('modranth:testSeeded')) {
    localStorage.setItem('modranth:testSeeded', '1')
    localStorage.setItem('modranth:mode', 'ask')
    localStorage.setItem('modranth:approvedAppVersion', '0.0.1')
  }
} catch {}
`

interface RawAnchor { kind: string; [field: string]: unknown }
interface RawStrategy { id: string; when?: { option?: unknown; is?: unknown }; anchors: RawAnchor[]; stylesheet?: string; usesIpc: boolean; usesInternals: boolean; needsAppBeforeMount?: unknown }
interface RawManifest { id: string; strategies: RawStrategy[]; [field: string]: unknown }

const MODULE_COMMANDS = new Set([
  'plugin:cache|get_version',
  'plugin:cache|get_version_many',
  'plugin:cache|get_project_versions',
  'plugin:cache|purge_cache_types:project_versions',
  'plugin:cache|get_search_results_v3',
  'plugin:files|file_list',
  'plugin:files|file_read',
  'plugin:files|file_write',
  'plugin:files|file_delete',
  'plugin:settings|settings_get',
  'plugin:worlds|get_instance_worlds',
  'plugin:worlds|backup_world',
  'plugin:worlds|rename_world',
  'plugin:logs|logs_get_live_log_buffer',
  'plugin:install|install_duplicate_instance',
  'plugin:install|install_existing_instance',
  'plugin:install|install_bulk_update_content',
  'plugin:install|install_job_list',
  'plugin:install|install_job_get',
  'plugin:metadata|metadata_get_loader_versions',
  'plugin:jre|jre_get_jre',
  'plugin:jre|jre_auto_install_java',
  'plugin:process|process_get_by_instance_id',
  'plugin:process|process_get_all',
])
const PROGRAM_JOBS = ['space', 'restore', 'sweep', 'backups', 'crash', 'mods', 'graphics', 'names', 'kept']

function validate(manifest: RawManifest, file: string): void {
  const fail = (why: string): never => {
    throw new Error(`${file}: ${why}`)
  }
  for (const field of ['id', 'title', 'description']) if (typeof manifest[field] !== 'string') fail(`${field} must be a string`)
  if (manifest.id !== basename(dirname(file))) fail('id must be the name of the folder')
  if (manifest.default !== 'on' && manifest.default !== 'off') fail('default must be on or off')
  if (manifest.startsLive !== undefined && typeof manifest.startsLive !== 'boolean') fail('startsLive must be true or false')
  if (manifest.experimental !== undefined && (typeof manifest.experimental !== 'boolean' || manifest.default !== 'off')) fail('experimental must be true or false, and needs default off')
  if (!Array.isArray(manifest.verifiedOn) || !manifest.verifiedOn.every((v) => typeof v === 'string')) fail('verifiedOn must be a string list')
  const calls = manifest.clientCalls ?? []
  if (!Array.isArray(calls) || !calls.every((c) => typeof c === 'string' && /^\w+\.\w+$/.test(c))) fail('clientCalls must be a list of module.method')
  const requests = manifest.clientRequests ?? []
  if (!Array.isArray(requests) || !requests.every((r) => typeof r === 'string' && /^(GET|POST|PUT|PATCH|DELETE) (\/([\w-]+|\{id\}))+$/.test(r))) fail('clientRequests must be a list of METHOD /path, with {id} for an id')
  const commands = manifest.appCommands ?? []
  if (!Array.isArray(commands) || !commands.every((c) => typeof c === 'string' && (/^plugin:instance\|instance_\w+$/.test(c) || MODULE_COMMANDS.has(c)))) fail('appCommands must be a list of plugin:instance|instance_name or of commands in MODULE_COMMANDS')
  const jobs = manifest.programJobs ?? []
  if (!Array.isArray(jobs) || !jobs.every((job) => PROGRAM_JOBS.includes(job))) fail(`programJobs must be a list of ${PROGRAM_JOBS.join(', ')}`)
  const early = manifest.earlyReads ?? []
  if (!Array.isArray(early) || !early.every((c) => typeof c === 'string' && /^plugin:cache\|get_\w+$/.test(c))) fail('earlyReads must be a list of plugin:cache|get_name')
  for (const option of (manifest.options ?? []) as Array<Record<string, unknown>>) {
    const kind = option.kind ?? 'toggle'
    const values = Array.isArray(option.choices) ? option.choices.map((c: { value?: unknown }) => c.value) : []
    const valid = kind === 'toggle' ? typeof option.default === 'boolean' : kind === 'choice' ? values.includes(option.default) : kind === 'colour' && /^(#[0-9a-f]{6})?$/i.test(String(option.default))
    if (typeof option.id !== 'string' || typeof option.title !== 'string' || !valid) fail(`option ${String(option.id)} has no title, an unknown kind or a wrong default`)
  }
  if (!Array.isArray(manifest.strategies) || manifest.strategies.length === 0) fail('strategies must be a non-empty list')
  const ids = new Set<string>()
  for (const strategy of manifest.strategies) {
    if (typeof strategy.id !== 'string' || ids.has(strategy.id)) fail('strategy ids must be unique strings')
    ids.add(strategy.id)
    if (typeof strategy.usesIpc !== 'boolean' || typeof strategy.usesInternals !== 'boolean') fail(`${strategy.id}: usesIpc and usesInternals must be booleans`)
    if (strategy.stylesheet !== undefined && !existsSync(join(dirname(file), strategy.stylesheet))) fail(`${strategy.id}: stylesheet ${strategy.stylesheet} missing`)
    if (strategy.when !== undefined && !((manifest.options ?? []) as Array<Record<string, unknown>>).some((o) => o.id === strategy.when?.option && typeof o.default === 'boolean' && typeof strategy.when?.is === 'boolean')) fail(`${strategy.id}: when needs a toggle option of this module and true or false`)
    if (strategy.needsAppBeforeMount !== undefined && typeof strategy.needsAppBeforeMount !== 'boolean') fail(`${strategy.id}: needsAppBeforeMount must be a boolean`)
    for (const anchor of strategy.anchors) {
      if (anchor.os !== undefined && !['windows', 'macos', 'linux'].includes(String(anchor.os))) fail(`${strategy.id}: unknown os ${String(anchor.os)}`)
      if (anchor.bundleOnly !== undefined && typeof anchor.bundleOnly !== 'boolean') fail(`${strategy.id}: bundleOnly must be a boolean`)
      if (anchor.chunk !== undefined && !(typeof anchor.chunk === 'string' && /^[\w-]+$/.test(anchor.chunk) && CHUNK_KINDS.includes(anchor.kind))) fail(`${strategy.id}: chunk must be a file name without hash, on ${CHUNK_KINDS.join(', ')}`)
      const fields = ANCHOR_KINDS[anchor.kind]
      if (!fields) fail(`${strategy.id}: unknown anchor kind ${anchor.kind}`)
      for (const field of fields ?? []) if (anchor[field] === undefined) fail(`${strategy.id}: anchor ${anchor.kind} needs ${field}`)
    }
  }
}

function validateAbout(about: Record<string, unknown>, file: string): void {
  const text = (value: unknown) => typeof value === 'string' && value !== ''
  const valid = [about.short, about.what, about.where, about.words].every(text) && (about.network === null || text(about.network)) && typeof about.login === 'boolean'
  if (!valid) throw new Error(`${file}: needs short, what, where, words, network (a text or null) and login (true or false)`)
}

function picture(name: string, file: string, viewBox: string, layers: string[]): [string, string] {
  const svg = readFileSync(file, 'utf8').trim()
  const fail = (why: string): never => {
    throw new Error(`${file}: ${why}`)
  }
  if (!svg.startsWith('<svg') || /<(script|foreignObject|image|style|a|animate\w*|set)\b|<[!?]|\s(on\w+|style|class)\s*=|href\s*=\s*["'](?!#)|url\((?!#)/i.test(svg)) fail('must be a plain drawing that starts with <svg and loads nothing')
  if (!svg.slice(0, svg.indexOf('>')).includes(` viewBox="${viewBox}"`)) fail(`needs viewBox="${viewBox}"`)
  const ids = [...svg.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1] ?? '')
  const foreign = ids.find((id) => !id.startsWith(`${name}-`))
  if (foreign !== undefined) fail(`id "${foreign}" must start with "${name}-", all pictures share one page`)
  if (new Set(ids).size !== ids.length) fail('has the same id twice')
  for (const layer of layers) if (!svg.includes(`<g id="${name}-${layer}"`)) fail(`needs a group with the id "${name}-${layer}"`)
  for (const [, id] of svg.matchAll(/(?:url\(|href=["'])#([^)"']+)/g)) if (!ids.includes(id ?? '')) fail(`points to "${id}", which is not there`)
  for (const [, colour] of svg.matchAll(/var\(([^)]*)\)/g)) if (!PICTURE_COLOURS.includes(colour ?? '')) fail(`"${colour}" is not a color for pictures`)
  return [name, svg]
}

const AI_READS = [
  'plugin:auth|check_reachable',
  'plugin:auth|get_users',
  'plugin:files|file_list',
  'plugin:files|file_read',
  'plugin:import|get_default_launcher_path',
  'plugin:import|get_importable_instances',
  'plugin:install|install_job_get',
  'plugin:install|install_job_list',
  'plugin:instance|instance_get',
  'plugin:instance|instance_get_content_items',
  'plugin:instance|instance_get_full_path',
  'plugin:instance|instance_get_global_synced_options',
  'plugin:instance|instance_get_initialized_synced_options',
  'plugin:instance|instance_get_linked_modpack_content',
  'plugin:instance|instance_get_linked_modpack_info',
  'plugin:instance|instance_get_optimal_jre_key',
  'plugin:instance|instance_get_pack_export_candidates',
  'plugin:instance|instance_get_recommended_java_version',
  'plugin:instance|instance_get_synced_option_join_preview',
  'plugin:instance|instance_get_pack_sync_preview',
  'plugin:instance|instance_get_synced_options_overview',
  'plugin:instance|instance_list',
  'plugin:instance|instance_list_groups',
  'plugin:instance|instance_list_synced_packs',
  'plugin:instance|instance_refresh_content_updates',
  'plugin:instance|instance_sync_content_files',
  'plugin:jre|get_java_versions',
  'plugin:jre|jre_find_filtered_jres',
  'plugin:jre|jre_get_jre',
  'plugin:jre|jre_get_max_memory',
  'plugin:jre|jre_test_jre',
  'plugin:logs|logs_get_latest_log_cursor',
  'plugin:logs|logs_get_logs',
  'plugin:logs|logs_get_output_by_filename',
  'plugin:metadata|metadata_get_game_versions',
  'plugin:metadata|metadata_get_loader_versions',
  'plugin:minecraft-skins|get_available_capes',
  'plugin:minecraft-skins|get_available_skins',
  'plugin:minecraft-skins|get_dragged_skin_data',
  'plugin:mr-auth|cancel_modrinth_login',
  'plugin:mr-auth|get_all',
  'plugin:process|process_get_all',
  'plugin:settings|settings_get',
  'plugin:settings|settings_sandbox_unavailable_reason',
  'plugin:settings|store_usage',
  'plugin:worlds|get_instance_protocol_version',
  'plugin:worlds|get_instance_worlds',
  'plugin:worlds|get_server_status',
]

const AI_CHANGES = [
  'plugin:auth|login',
  'plugin:auth|remove_user',
  'plugin:auth|set_default_user',
  'plugin:files|file_create_directory',
  'plugin:files|file_delete',
  'plugin:files|file_extract_zip',
  'plugin:files|file_rename',
  'plugin:files|file_write',
  'plugin:install|install_create_instance',
  'plugin:install|install_create_modpack_instance',
  'plugin:install|install_duplicate_instance',
  'plugin:install|install_existing_instance',
  'plugin:install|install_import_instance',
  'plugin:install|install_job_cancel',
  'plugin:install|install_job_retry',
  'plugin:instance|instance_add_project_from_path',
  'plugin:instance|instance_add_project_from_version',
  'plugin:instance|instance_create_group',
  'plugin:instance|instance_desync_pack',
  'plugin:instance|instance_edit',
  'plugin:instance|instance_edit_icon',
  'plugin:instance|instance_export_mrpack',
  'plugin:instance|instance_rebuild_synced_options',
  'plugin:instance|instance_remove',
  'plugin:instance|instance_remove_project',
  'plugin:instance|instance_remove_synced_pack',
  'plugin:instance|instance_repair_managed_modrinth',
  'plugin:instance|instance_run',
  'plugin:instance|instance_set_global_synced_option',
  'plugin:instance|instance_set_project_locked',
  'plugin:instance|instance_set_synced_option',
  'plugin:instance|instance_switch_project_version_with_dependencies',
  'plugin:instance|instance_sync_pack',
  'plugin:instance|instance_toggle_disable_project',
  'plugin:instance|instance_update_managed_modrinth_version',
  'plugin:jre|jre_auto_install_java',
  'plugin:jre|set_java_version',
  'plugin:logs|logs_delete_logs_by_filename',
  'plugin:minecraft-skins|equip_skin',
  'plugin:minecraft-skins|flush_pending_skin_change_for_profile',
  'plugin:minecraft-skins|remove_custom_skin',
  'plugin:minecraft-skins|unequip_skin',
  'plugin:mr-auth|modrinth_login',
  'plugin:mr-auth|remove_account',
  'plugin:mr-auth|set_active',
  'plugin:process|process_kill',
  'plugin:settings|settings_set',
  'plugin:settings|store_set_cache_limit',
  'plugin:shortcuts|create_instance_shortcut',
  'plugin:utils|open_path',
  'plugin:worlds|add_server_to_instance',
  'plugin:worlds|backup_world',
  'plugin:worlds|delete_world',
  'plugin:worlds|desync_server',
  'plugin:worlds|edit_server_in_instance',
  'plugin:worlds|remove_server_from_instance',
  'plugin:worlds|rename_world',
  'plugin:worlds|start_join_server',
  'plugin:worlds|start_join_singleplayer_world',
]

const AI_ONLINE = [
  'DELETE /project/{id}/follow',
  'POST /project/{id}/follow',
  'collections.create',
  'collections.delete',
  'collections.edit',
  'collections.get',
  'notifications_v2.getUserNotifications',
  'users_v2.getCollections',
  'users_v2.getFollowedProjects',
]

function checkAi(): void {
  const online = [...CLIENT_READS, ...CLIENT_CHANGES, ...CLIENT_REQUESTS].find((one) => !AI_ONLINE.includes(one))
  if (online) throw new Error(`web/ai/commands.ts: "${online}" is not a request to Modrinth the MCP server may use`)
  for (const [name, command] of Object.entries(COMMANDS)) {
    if (![...AI_READS, ...AI_CHANGES].includes(command)) throw new Error(`web/ai/commands.ts: "${command}" is not a command the MCP server may use`)
    if (AI_CHANGES.includes(command) !== name in CHANGES) throw new Error(`web/ai/commands.ts: "${name}" must be in CHANGES when it changes something, and only then`)
  }
  const folder = join(root, 'ai')
  for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((n) => n.endsWith('.ts'))) {
    const text = readFileSync(join(folder, name), 'utf8')
    if (name !== 'app.ts' && /\bappCommand\b/.test(text)) throw new Error(`web/ai/${name}: sends a command past the gate, use call or change of the app`)
    if (name !== 'online.ts' && /\b(?:callClient|requestClient)\b/.test(text)) throw new Error(`web/ai/${name}: sends something with the login of the user past the check in web/ai/online.ts`)
    if (name !== 'commands.ts' && text.includes('plugin:')) throw new Error(`web/ai/${name}: commands of the app belong into web/ai/commands.ts`)
    if (/['"][^'"]*\/modules\/(?!shared\/)/.test(text)) throw new Error(`web/ai/${name}: may import only from web/modules/shared`)
  }
}

function checkImports(): void {
  const folder = join(root, 'modules')
  for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((n) => n.endsWith('.ts'))) {
    const file = join(folder, name)
    for (const [, target] of readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const place = relative(folder, resolve(dirname(file), target ?? '')).split(sep)[0] ?? ''
      if (relative(root, resolve(dirname(file), target ?? '')).split(sep)[0] === 'ai') throw new Error(`${file}: modules must not import from web/ai`)
      if (MODULE_PLACES.includes(place) && place !== name.split(sep)[0]) throw new Error(`${file}: must not import from web/modules/${place}. Our own modules and those from modrinth-extras stay apart; what both need goes into web/modules/shared`)
    }
  }
}

function moduleFolders(): Array<{ id: string; folder: string }> {
  const found = MODULE_PLACES.flatMap((place) => readdirSync(join(root, 'modules', place)).map((id) => ({ id, folder: join(root, 'modules', place, id) }))).filter(({ folder }) => existsSync(join(folder, 'manifest.json')))
  const twice = found.find(({ id }, i) => found.findIndex((m) => m.id === id) !== i)
  if (twice) throw new Error(`The module "${twice.id}" is in web/modules/own and in web/modules/extras. Give one of them another id`)
  return found.sort((a, b) => (a.id < b.id ? -1 : 1))
}

function pictures(): Record<string, string> {
  const starts = join(root, 'loader', 'pictures')
  return Object.fromEntries([
    ...moduleFolders().filter(({ folder }) => existsSync(join(folder, 'preview.svg'))).map(({ id, folder }) => picture(id, join(folder, 'preview.svg'), '0 0 720 280', ['with', 'without'])),
    ...readdirSync(starts).map((file) => picture(file.replace('.svg', ''), join(starts, file), '0 0 272 96', [])),
  ])
}

function breakManifest(manifest: RawManifest, flavor: Flavor): void {
  if (flavor === 'break-features') {
    if (P2_MODULES.includes(manifest.id)) return
    for (const anchor of manifest.strategies.flatMap((s) => s.anchors)) {
      const field = ANCHOR_KINDS[anchor.kind]?.[0]
      if (!field) throw new Error(`break build: ${manifest.id} has an unknown anchor kind ${anchor.kind}`)
      anchor[field] = `${String(anchor[field])}${anchor.kind === 'selector' ? '.modranth-broken' : '-broken'}`
    }
    return
  }
  if (flavor === 'break-new' && BREAK_NEW.includes(manifest.id)) {
    for (const strategy of manifest.strategies) {
      const anchor = strategy.anchors.find((a) => a.kind === 'text' && a.os === undefined)
      if (!anchor) throw new Error(`break build: ${manifest.id}/${strategy.id} has no text anchor`)
      anchor.value = `${String(anchor.value)}-broken`
    }
    return
  }
  if (manifest.id !== 'ads' || (flavor !== 'break-pin' && flavor !== 'break-all')) return
  const pin = manifest.strategies.find((s) => s.id === 'pin')
  const provide = pin?.anchors.find((a) => a.kind === 'provide')
  if (!provide) throw new Error('break build: pin provide anchor not found')
  provide.key = BROKEN_PROVIDE_KEY
  if (flavor !== 'break-all') return
  const ipcCss = manifest.strategies.find((s) => s.id === 'ipc-css')
  const layout = ipcCss?.anchors.find((a) => a.kind === 'text' && a.value === 'sidebar-teleport-target')
  if (!layout) throw new Error('break build: ipc-css layout anchor not found')
  layout.value = BROKEN_LAYOUT_TEXT
}

function manifests(flavor: Flavor): Plugin {
  return {
    name: 'manifests',
    setup(b) {
      b.onLoad({ filter: /[\\/]modules[\\/].+[\\/]manifest\.json$/ }, (args) => {
        const manifest = JSON.parse(readFileSync(args.path, 'utf8')) as RawManifest
        validate(manifest, args.path)
        breakManifest(manifest, flavor)
        return { contents: JSON.stringify(manifest), loader: 'json' }
      })
      b.onLoad({ filter: /[\\/]modules[\\/].+[\\/]about\.json$/ }, (args) => {
        const contents = readFileSync(args.path, 'utf8')
        validateAbout(JSON.parse(contents) as Record<string, unknown>, args.path)
        return { contents, loader: 'json' }
      })
    },
  }
}

async function englishTexts(): Promise<Record<string, string>> {
  const result = await build({
    entryPoints: [join(root, 'loader', 'src', 'all-texts.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'result',
    charset: 'utf8',
    loader: { '.css': 'text' },
    define: { MODRANTH_BUNDLE_VERSION: '""', MODRANTH_LANGUAGES: '{}' },
    plugins: [manifests('normal')],
    logLevel: 'warning',
  })
  const { texts } = new Function(`${result.outputFiles[0]?.text}\nreturn result`)() as { texts: Record<string, string> }
  for (const [key, text] of Object.entries(texts)) compile(text, ENGLISH)
  return texts
}

function languages(english: Record<string, string>): Record<string, string> {
  const names = (text: string) => {
    const used = new Set<string>()
    compile(text, ENGLISH, used)
    return [...used].sort().join(', ')
  }
  const folder = join(root, 'locales')
  const wrong: string[] = []
  const all: Record<string, string> = {}
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json') && name !== `${ENGLISH}.json`)) {
    const texts = JSON.parse(readFileSync(join(folder, file), 'utf8')) as Record<string, string>
    const good = Object.entries(texts).filter(([key, text]) => {
      const source = english[key]
      if (source === undefined || text === '') return false
      try {
        if (names(text) !== names(source)) wrong.push(`${file}, ${key}: needs {${names(source)}}, has {${names(text)}}`)
      } catch (e) {
        wrong.push(`${file}, ${key}: ${e instanceof Error ? e.message : e}`)
      }
      return true
    })
    all[basename(file, '.json')] = JSON.stringify(Object.fromEntries(good))
    console.log(`${file} ${good.length} of ${Object.keys(english).length} texts`)
  }
  if (wrong.length) throw new Error(`Translations that do not fit:\n${wrong.join('\n')}`)
  return all
}

async function bundle(flavor: Flavor, pictureTexts: string, languageTexts: string): Promise<string> {
  const version = flavor === 'normal' ? pkg.version : `${pkg.version}-${flavor}`
  const result = await build({
    entryPoints: [join(root, 'loader', 'src', 'entry.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['chrome105'],
    charset: 'utf8',
    legalComments: 'none',
    sourcemap: false,
    minifyWhitespace: true,
    minifySyntax: true,
    loader: { '.css': 'text' },
    define: { MODRANTH_BUNDLE_VERSION: JSON.stringify(version), MODRANTH_PICTURES: pictureTexts, MODRANTH_LANGUAGES: languageTexts },
    plugins: [manifests(flavor)],
    logLevel: 'warning',
  })
  const file = result.outputFiles[0]
  if (!file) throw new Error('no output')
  const code = file.text.trim().replace(/;$/, '')
  const source = `function (__modranthFacts) {\n"use strict";\nvar BUNDLE_VERSION = "${version}";\n${flavor === 'ask-stale' ? SEED_STALE_ASK : ''}${code}\n}\n`
  if (source.split('BUNDLE_VERSION = "')[1]?.split('"')[0] !== version) throw new Error(`${flavor}: the hook and the installer cannot read the version of the output`)
  for (const banned of ['sourceMappingURL', 'eval(', 'import(', 'new Function']) {
    if (source.includes(banned)) throw new Error(`${flavor}: output contains ${banned}`)
  }
  const fn: unknown = new Function('return ' + source)()
  if (typeof fn !== 'function') throw new Error(`${flavor}: output is not a function expression`)
  return source
}

const flavors: Flavor[] = process.argv.includes('--test-builds') ? ['normal', 'break-pin', 'break-all', 'break-new', 'break-features', 'ask-stale'] : ['normal']
const out = join(root, 'dist')
checkImports()
checkAi()
const pictureTexts = JSON.stringify(pictures())
const english = await englishTexts()
writeFileSync(join(root, 'locales', `${ENGLISH}.json`), `${JSON.stringify(english, null, 2)}\n`)
const languageTexts = JSON.stringify(languages(english))
mkdirSync(out, { recursive: true })
for (const flavor of flavors) {
  const source = await bundle(flavor, pictureTexts, languageTexts)
  const name = flavor === 'normal' ? 'modranth.js' : `modranth-${flavor}.js`
  writeFileSync(join(out, name), source)
  console.log(`${name} ${source.length} bytes`)
}
