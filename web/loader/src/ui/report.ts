import type { Os } from '../api.ts'
import { stateLine } from '../status.ts'
import type { PanelModel } from './panel.ts'

export const REPORT_COPIED = 'Report copied. Paste it into your issue on GitHub.'

const SYSTEM: Record<Os, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' }
const KNOWN_PART = /^(v[23]|_internal|projects?|versions?|users?|members|dependencies|notifications|follows|collections?|organizations?|teams?|tag|loader|category|game_version|search|browse|hosting|manage|instance|gallery)$/

export function withoutPrivate(line: string): string {
  if (/^[\w-]+: strategy [\w-]+ skipped, (?!.*failed)/.test(line)) return line
  return line
    .replace(/(\bfile:|\b[A-Za-z]:[\\/]|\\\\|\/(home|Users|root|tmp|var|mnt|media|run)\/)[\s\S]*$/, '[path]')
    .replace(/(https?:\/\/[^\s/]+)?(\/[^\s)'",]*)/g, (_all, host: string | undefined, path: string) => (host ?? '') + path.replace(/[?#].*$/, '').split('/').map((part) => (part === '' || KNOWN_PART.test(part) ? part : '…')).join('/'))
}

export function createReport(model: PanelModel, os: Os): string {
  const features = model.modules.flatMap((module) => {
    const { run } = module
    const details = run.kind === 'active' || run.kind === 'skipped' ? run.details : run.kind === 'unavailable' ? [run.reason] : []
    return [`- ${module.title}: ${stateLine(module.on, run).text}`, ...(module.on ? details.map((line) => `    ${withoutPrivate(line)}`) : [])]
  })
  return [`modranth: ${model.versions}`, `System: ${SYSTEM[os]}`, `Status: ${model.status.text}`, ...(model.checked ? [model.checked] : []), '', ...features].join('\n')
}
