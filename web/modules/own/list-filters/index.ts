import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { contentPage } from '../../shared/content.ts'
import { listFilters } from '../../shared/filters.ts'
import { SPANS, spansOf, startsOf, type Span } from './spans.ts'
import { strings } from './strings.ts'

const report = { filters: false }

const content: StrategyHooks = {
  ready(api) {
    let starts = startsOf(new Date())
    const page = contentPage(api)
    const filters = listFilters(
      api,
      page,
      { key: 'author', label: () => strings.author, of: (item) => (item.owner?.name ? [item.owner.name] : []), name: (author) => author, searchable: true },
      { key: 'added', label: () => strings.added, of: (item) => spansOf(Date.parse(item.date_added ?? ''), starts), name: (span) => strings[span as Span], order: [...SPANS] },
    )
    api.onDomChange(() => {
      report.filters = filters.found()
      const now = startsOf(new Date())
      if (now.today === starts.today) return
      starts = now
      filters.refresh()
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
