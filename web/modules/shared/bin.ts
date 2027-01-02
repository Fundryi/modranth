import type { ReadyApi } from '../../loader/src/api.ts'

let isOn = false
const kept = new Set<string>()

export const hasNothingToKeep = (stage: string, worlds: number): boolean => stage.endsWith('installing') && worlds === 0

export const isBinOn = (): boolean => isOn
export const isInBin = (instance: string): boolean => kept.has(instance)
export const noteInBin = (instance: string): void => void kept.add(instance)

export function useBin(api: ReadyApi): void {
  isOn = true
  api.onDispose(() => {
    isOn = false
  })
}
