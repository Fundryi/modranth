import type { ReadyApi } from '../../loader/src/api.ts'

type Ask = (instance: string) => Promise<boolean>

let ask: Ask | null = null
const kept = new Set<string>()

export const goesToBin = async (instance: string): Promise<boolean> => (ask ? ask(instance) : false)
export const isInBin = (instance: string): boolean => kept.has(instance)
export const noteInBin = (instance: string): void => void kept.add(instance)

export function useBin(api: ReadyApi, mine: Ask): void {
  ask = mine
  api.onDispose(() => {
    ask = null
  })
}
