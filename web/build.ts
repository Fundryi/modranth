import { build, type Plugin } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

type Flavor = 'normal' | 'break-pin' | 'break-all'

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
const BROKEN_PROVIDE_KEY = 'modrinth:pageContextBroken'
const BROKEN_LAYOUT_TEXT = 'sidebar-teleport-target-broken'

interface RawAnchor { kind: string; [field: string]: unknown }
interface RawStrategy { id: string; anchors: RawAnchor[]; stylesheet?: string; usesIpc: boolean; usesInternals: boolean }
interface RawManifest { id: string; strategies: RawStrategy[]; [field: string]: unknown }

function validate(manifest: RawManifest, file: string): void {
  const fail = (why: string): never => {
    throw new Error(`${file}: ${why}`)
  }
  for (const field of ['id', 'title', 'description']) if (typeof manifest[field] !== 'string') fail(`${field} must be a string`)
  if (manifest.default !== 'on' && manifest.default !== 'off') fail('default must be on or off')
  if (!Array.isArray(manifest.verifiedOn) || !manifest.verifiedOn.every((v) => typeof v === 'string')) fail('verifiedOn must be a string list')
  if (!Array.isArray(manifest.strategies) || manifest.strategies.length === 0) fail('strategies must be a non-empty list')
  const ids = new Set<string>()
  for (const strategy of manifest.strategies) {
    if (typeof strategy.id !== 'string' || ids.has(strategy.id)) fail('strategy ids must be unique strings')
    ids.add(strategy.id)
    if (typeof strategy.usesIpc !== 'boolean' || typeof strategy.usesInternals !== 'boolean') fail(`${strategy.id}: usesIpc and usesInternals must be booleans`)
    if (strategy.stylesheet !== undefined && !existsSync(join(dirname(file), strategy.stylesheet))) fail(`${strategy.id}: stylesheet ${strategy.stylesheet} missing`)
    for (const anchor of strategy.anchors) {
      const fields = ANCHOR_KINDS[anchor.kind]
      if (!fields) fail(`${strategy.id}: unknown anchor kind ${anchor.kind}`)
      for (const field of fields ?? []) if (anchor[field] === undefined) fail(`${strategy.id}: anchor ${anchor.kind} needs ${field}`)
    }
  }
}

function breakManifest(manifest: RawManifest, flavor: Flavor): void {
  if (manifest.id !== 'ads' || flavor === 'normal') return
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
      b.onLoad({ filter: /[\\/]modules[\\/][^\\/]+[\\/]manifest\.json$/ }, (args) => {
        const manifest = JSON.parse(readFileSync(args.path, 'utf8')) as RawManifest
        validate(manifest, args.path)
        breakManifest(manifest, flavor)
        return { contents: JSON.stringify(manifest), loader: 'json' }
      })
    },
  }
}

async function bundle(flavor: Flavor): Promise<string> {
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
    loader: { '.css': 'text' },
    define: { MODRANTH_BUNDLE_VERSION: JSON.stringify(version) },
    plugins: [manifests(flavor)],
    logLevel: 'warning',
  })
  const file = result.outputFiles[0]
  if (!file) throw new Error('no output')
  const code = file.text.trim().replace(/;$/, '')
  const source = `function (__modranthFacts) {\n${code}\n}\n`
  for (const banned of ['sourceMappingURL', 'eval(', 'import(', 'new Function']) {
    if (source.includes(banned)) throw new Error(`${flavor}: output contains ${banned}`)
  }
  const fn: unknown = new Function('return ' + source)()
  if (typeof fn !== 'function') throw new Error(`${flavor}: output is not a function expression`)
  return source
}

const flavors: Flavor[] = process.argv.includes('--test-builds') ? ['normal', 'break-pin', 'break-all'] : ['normal']
const out = join(root, 'dist')
mkdirSync(out, { recursive: true })
for (const flavor of flavors) {
  const source = await bundle(flavor)
  const name = flavor === 'normal' ? 'modranth.js' : `modranth-${flavor}.js`
  writeFileSync(join(out, name), source)
  console.log(`${name} ${source.length} bytes`)
}
