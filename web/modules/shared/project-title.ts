import { perTurn } from './turn.ts'

export const PAGE_TITLE = 'h1.text-2xl.font-semibold'

export const pageTitles = perTurn((_: void): readonly Element[] => [...document.querySelectorAll(PAGE_TITLE)])

export const projectTitle = (name: string): Element | null => pageTitles().find((title) => title.textContent?.trim() === name.trim()) ?? null
