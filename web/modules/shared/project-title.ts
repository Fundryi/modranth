export const PAGE_TITLE = 'h1.text-2xl.font-semibold'

export const pageTitles = (): Element[] => [...document.querySelectorAll(PAGE_TITLE)]

export const projectTitle = (name: string): Element | null => pageTitles().find((title) => title.textContent?.trim() === name.trim()) ?? null
