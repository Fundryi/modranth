import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { createChecks, visibility } from '../../shared/checks.ts'
import { trackBottomFade } from '../../shared/sidebar-fade.ts'

const FEED = 'https://modrinth.com/news/feed/articles.json'
const NEWS_LINK = '.sidebar-default-content>section a[href="https://modrinth.com/news"]'

function endsWithDivider(): boolean | null {
  const content = document.querySelector('.sidebar-default-content')
  if (!content || visibility(content) !== 'visible') return null
  const last = Array.from(content.children).filter((e) => visibility(e) === 'visible').pop()
  if (last) return last.classList.contains('sidebar-divider')
  const checklist = document.querySelector('#sidebar-teleport-target')?.previousElementSibling
  return !!checklist && parseFloat(getComputedStyle(checklist).borderBottomWidth) > 0
}

const emptyFeed: StrategyHooks = {
  documentStart(api) {
    api.answerHttp(FEED, { articles: [] })
    trackBottomFade(api, 'newsfade')
  },
  snapshot(_api, stats) {
    const { add, result } = createChecks()
    const answered = stats.httpAnswered[FEED] ?? 0
    if (stats.strategy === 'empty-feed') {
      const section = visibility(document.querySelector(NEWS_LINK))
      add('newsSection', section, 'absent', section !== 'visible')
      const dangling = endsWithDivider()
      add('danglingDivider', dangling ?? 'sidebar content not shown', false, dangling === null ? null : !dangling)
      add('feedAnswered', answered, 'at least 1', answered > 0 ? true : null)
    }
    return { mode: stats.strategy, answered: { [FEED]: answered }, ...result() }
  },
}

const code: ModuleCode = { 'empty-feed': emptyFeed }

export default code
