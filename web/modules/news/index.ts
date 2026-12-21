import type { ModuleCode, StrategyHooks } from '../../loader/src/api.ts'
import { createChecks, visibility } from '../shared/checks.ts'

const FEED = 'https://modrinth.com/news/feed/articles.json'
const NEWS_LINK = '.sidebar-default-content>section a[href="https://modrinth.com/news"]'

function lastVisibleIsDivider(): boolean | null {
  const content = document.querySelector('.sidebar-default-content')
  if (!content || visibility(content) !== 'visible') return null
  const last = Array.from(content.children).filter((e) => visibility(e) === 'visible').pop()
  return !!last && last.classList.contains('sidebar-divider')
}

const emptyFeed: StrategyHooks = {
  documentStart(api) {
    api.answerHttp(FEED, { articles: [] })
  },
  snapshot(_api, stats) {
    const { add, result } = createChecks()
    const answered = stats.httpAnswered[FEED] ?? 0
    if (stats.strategy === 'empty-feed') {
      const section = visibility(document.querySelector(NEWS_LINK))
      add('newsSection', section, 'absent', section !== 'visible')
      const dangling = lastVisibleIsDivider()
      add('danglingDivider', dangling ?? 'sidebar content not shown', false, dangling === null ? null : !dangling)
      add('feedAnswered', answered, 'at least 1', answered > 0 ? true : null)
    }
    return { mode: stats.strategy, answered: { [FEED]: answered }, ...result() }
  },
}

const code: ModuleCode = { 'empty-feed': emptyFeed }

export default code
