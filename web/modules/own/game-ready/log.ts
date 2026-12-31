const QUIET_MS = 2000
const LONGEST_REST_MS = 8000
const LONGEST_WAIT_MS = 60_000
const PICTURE = /^Created: \S+ \S+:textures\/atlas\/(\w+)/
const ENTERS_WORLD = /^(?:Connecting to \S+, \d+|Starting integrated minecraft server)/
const BROKE = /^(?:Cowardly refusing to |Unreported exception thrown!|Preparing crash report|(?:\[[^\]]*\]: )?---- Minecraft Crash Report ----)/
const MODERNFIX = /^Loaded configuration file for ModernFix/
const MODERNFIX_SILENT = /^Option 'mixin\.feature\.measure_time' .*'false'/
const MODERNFIX_DONE = /^Game took [\d.,]+ seconds to start/
const FANCYMENU = /^\[FANCYMENU\] (?:Minecraft resource reload: STARTING|Reloading AudioResourceHandler after)/
const FANCYMENU_DONE = /^\[FANCYMENU\] Minecraft resource reload: FINISHED/

export type Heard = 'loading' | 'nearly' | 'playing' | 'broke'

export interface LogReader {
  hear(line: string, at: number): Heard
  readyAt(now: number): number | null
}

export function canTell(game: string): boolean {
  const old = /^1\.(\d+)/.exec(game)
  if (old) return Number(old[1]) >= 16
  const year = /^(\d\d)[.w]/.exec(game)
  return !!year && Number(year[1]) >= 21
}

export function readLog(): LogReader {
  let hasBlocks = false
  let hasParticles = false
  let lastPicture = 0
  let lastLine = 0
  let menuAt: number | null = null
  let awaitsModernFix = false
  let awaitsFancyMenu = false
  return {
    hear(line, at) {
      lastLine = at
      const picture = PICTURE.exec(line)?.[1]
      if (picture) {
        lastPicture = at
        hasBlocks ||= picture === 'blocks'
        hasParticles ||= picture === 'particles'
      } else if (line.startsWith('Reloading ResourceManager')) {
        hasBlocks = false
        hasParticles = false
        menuAt = null
      } else if (ENTERS_WORLD.test(line)) return 'playing'
      else if (BROKE.test(line)) return 'broke'
      else if (MODERNFIX.test(line)) awaitsModernFix = true
      else if (MODERNFIX_SILENT.test(line)) awaitsModernFix = false
      else if (MODERNFIX_DONE.test(line)) menuAt = at
      else if (FANCYMENU.test(line)) awaitsFancyMenu = true
      else if (FANCYMENU_DONE.test(line)) awaitsFancyMenu = false
      return hasBlocks && hasParticles ? 'nearly' : 'loading'
    },
    readyAt(now) {
      if (!hasBlocks || !hasParticles) return null
      if (menuAt !== null) return menuAt
      if ((awaitsModernFix || awaitsFancyMenu) && now - lastPicture < LONGEST_WAIT_MS) return null
      if (now - lastLine >= QUIET_MS) return lastLine
      return now - lastPicture >= LONGEST_REST_MS ? now : null
    },
  }
}
