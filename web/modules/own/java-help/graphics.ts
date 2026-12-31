import type { ReadyApi } from '../../../loader/src/api.ts'
import { askProgram, type Told } from '../../shared/jobs.ts'

export type Choice = 'none' | '0' | '1' | '2' | 'own'
export type Variables = Array<[name: string, value: string]>

export interface Cards {
  strong: string
  weak: string
  way: 'windows' | 'nvidia' | 'prime'
}

export interface State {
  program: string
  choice: Choice
  value: string | null
  before: string | null
}

export interface Answer {
  cards: Cards | null
  state: State | null
}

const VARIABLES: Record<Exclude<Cards['way'], 'windows'>, Variables> = {
  nvidia: [
    ['__NV_PRIME_RENDER_OFFLOAD', '1'],
    ['__GLX_VENDOR_LIBRARY_NAME', 'nvidia'],
    ['__VK_LAYER_NV_optimus', 'NVIDIA_only'],
  ],
  prime: [['DRI_PRIME', '1']],
}

const plain = (name: string) => name.replace(/\((?:R|TM|C)\)/gi, ' ').replace(/ Laptop GPU$/, '').replace(/\s+/g, ' ').trim()

export async function askGraphics(api: ReadyApi, question: Record<string, unknown>): Promise<Answer> {
  const { cards, program, choice, value, before } = await askProgram<Told & Partial<State> & { cards?: Cards | null }>(api, 'graphics', '', question)
  return {
    cards: cards ? { ...cards, strong: plain(cards.strong), weak: plain(cards.weak) } : null,
    state: choice ? { program: program ?? '', choice, value: value ?? null, before: before ?? null } : null,
  }
}

export function inVariables(now: Variables, way: 'nvidia' | 'prime'): 'on' | 'off' | 'own' {
  const known = new Map(now)
  const wanted = VARIABLES[way]
  if (wanted.every(([name, value]) => known.get(name) === value)) return 'on'
  return wanted.some(([name, value]) => known.has(name) && known.get(name) !== value) ? 'own' : 'off'
}

export const missingVariables = (now: Variables, way: 'nvidia' | 'prime'): Variables => VARIABLES[way].filter(([name]) => !now.some(([known]) => known === name))

export const namesFor = (way: 'nvidia' | 'prime'): string[] => VARIABLES[way].map(([name]) => name)
