export interface AutoUpdate {
  on: boolean
  set(on: boolean): Promise<boolean>
}

export const autoUpdate = (_win: Window, _facts: unknown): AutoUpdate | null => null
