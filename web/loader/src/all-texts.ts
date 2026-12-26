import './modules.ts'
import './main.ts'
import './ui/page.ts'
import { allEnglish } from './texts.ts'

export const texts = Object.fromEntries([...allEnglish()].sort(([a], [b]) => (a < b ? -1 : 1)))
