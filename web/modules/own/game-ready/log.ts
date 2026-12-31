const QUIET_MS = 2000
const LONGEST_REST_MS = 8000
const ENTERS_WORLD = /Connecting to \S+, \d+\.?\s*$|Starting integrated minecraft server/

export type Heard = 'loading' | 'nearly' | 'playing'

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
  return {
    hear(line, at) {
      lastLine = at
      if (line.includes('Reloading ResourceManager')) {
        hasBlocks = false
        hasParticles = false
      } else if (line.includes('Created: ') && line.includes('textures/atlas/')) {
        lastPicture = at
        hasBlocks ||= line.includes('textures/atlas/blocks')
        hasParticles ||= line.includes('textures/atlas/particles')
      } else if (ENTERS_WORLD.test(line)) {
        return 'playing'
      }
      return hasBlocks && hasParticles ? 'nearly' : 'loading'
    },
    readyAt(now) {
      if (!hasBlocks || !hasParticles) return null
      if (now - lastLine >= QUIET_MS) return lastLine
      return now - lastPicture >= LONGEST_REST_MS ? now : null
    },
  }
}
