import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'

const NO_LINK_LAYERS = 'html a{will-change:auto;isolation:isolate}'
const OLD_CARDS = /^:(?:is|-webkit-any)\(\.universal-modal, ?\.universal-card\)( ?> ?.+)$/

const report = { linkRule: false, cardRules: 0 }
let undoLinks = () => {}

const appRules = (): CSSStyleRule[] => [...document.styleSheets].flatMap((sheet) => {
  if (!sheet.href) return []
  try {
    return [...sheet.cssRules].filter((rule) => rule instanceof CSSStyleRule)
  } catch {
    return []
  }
})

const content: StrategyHooks = {
  documentStart(api) {
    undoLinks = api.addStyle(NO_LINK_LAYERS)
  },
  ready(api) {
    const rules = appRules()
    report.linkRule = rules.some((rule) => rule.selectorText === 'a' && rule.style.willChange === 'filter')
    if (!report.linkRule) {
      undoLinks()
      api.report('the rule for links was not found in the styles of the app')
    }

    const changed: Array<{ rule: CSSStyleRule; selector: string }> = []
    for (const rule of rules) {
      const selector = rule.selectorText
      const rest = selector.match(OLD_CARDS)?.[1]
      if (!rest) continue
      rule.selectorText = `.universal-modal${rest}, .universal-card${rest}`
      if (rule.selectorText !== selector) changed.push({ rule, selector })
    }
    report.cardRules = changed.length
    if (changed.length === 0) api.report('the rules for old cards were not found in the styles of the app')
    api.onDispose(() => {
      for (const { rule, selector } of changed) rule.selectorText = selector
    })
  },
  snapshot: () => ({ ...report }),
}

const code: ModuleCode = { content }

export default code
