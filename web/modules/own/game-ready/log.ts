const QUIET_MS = 3000
const LONGEST_QUIET_MS = 12_000
const LAST_STEPS_MS = 30_000
const SILENT_MS = 90_000
const LONGEST_MS = 10 * 60_000
const PICTURE = /^Created: \S+ \S+:textures\/atlas\/(\w+)/
const NO_MENU = /^(?:Connecting to \S+, \d+|Starting integrated minecraft server|Cowardly refusing to |(?:Unr|R)eported exception thrown!|Preparing crash report|(?:\[[^\]]*\]: )?---- Minecraft Crash Report ----)/
const SIGNS = [
  [/^Loaded configuration file for ModernFix/, /^Game took [\d.,]+ seconds to start/],
  [/^\[FANCYMENU\] (?:Minecraft resource reload: STARTING|Reloading AudioResourceHandler after)/, /^\[FANCYMENU\] Minecraft resource reload: FINISHED/],
] as const

export interface LogReader {
  hear(line: string, at: number): void
  state(now: number): 'loading' | 'over' | { readyAt: number }
}

export function canTell(game: string): boolean {
  const old = /^1\.(\d+)/.exec(game)
  if (old) return Number(old[1]) >= 16
  const year = /^(\d\d)[.w]/.exec(game)
  return !!year && Number(year[1]) >= 21
}

export function readLog(from: number): LogReader {
  let hasBlocks = false
  let hasParticles = false
  let lastPicture = from
  let lastLine = from
  let awaited: RegExp | null = null
  let signAt: number | null = null
  let isOver = false
  return {
    hear(line, at) {
      lastLine = at
      const picture = PICTURE.exec(line)?.[1]
      if (picture) {
        lastPicture = at
        hasBlocks ||= picture === 'blocks'
        hasParticles ||= picture === 'particles'
      } else if (line.startsWith('Reloading ResourceManager')) {
        hasBlocks = hasParticles = false
        signAt = null
      } else if (NO_MENU.test(line)) isOver = true
      else if (awaited?.test(line)) {
        awaited = null
        signAt = at
      } else awaited ??= SIGNS.find(([begins]) => begins.test(line))?.[1] ?? null
    },
    state(now) {
      const isDrawn = hasBlocks && hasParticles
      const readyAt = signAt ?? lastLine
      const quiet = signAt === null ? Math.min(LONGEST_QUIET_MS, Math.max(QUIET_MS, (lastLine - from) / 8)) : QUIET_MS
      if (isOver || now - from > LONGEST_MS || (isDrawn ? now - lastPicture > LAST_STEPS_MS + quiet : now - lastLine > SILENT_MS)) return 'over'
      return isDrawn && !awaited && now - readyAt >= quiet ? { readyAt } : 'loading'
    },
  }
}
