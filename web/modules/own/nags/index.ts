import type { ModuleCode, StrategyHooks } from '../../../loader/src/api.ts'
import { createChecks, visibility, visibleCount } from '../../shared/checks.ts'
import intercomCss from './intercom.css'

const SURVEYS = 'https://api.modrinth.com/v2/surveys'
const CAMPAIGN = 'section[aria-label="Open Pride fundraiser"]'
const CHAT_LAUNCHER = ".intercom-lightweight-app-launcher,.intercom-launcher-frame,iframe[name='intercom-launcher-frame']"
const TALLY_POPUP = 'iframe[src*="tally.so"]'

const seen = { tallyLoaded: false, popupsSuppressed: 0 }

function suppressPopup(): void {
  seen.popupsSuppressed++
}

function quietTally(real: unknown): unknown {
  if (typeof real !== 'object' || real === null) return real
  seen.tallyLoaded = true
  return Object.create(real, {
    openPopup: { configurable: true, enumerable: true, get: () => suppressPopup, set: () => undefined },
  })
}

const quiet: StrategyHooks = {
  documentStart(api) {
    api.answerHttp(SURVEYS, [])
    api.wrapGlobal('Tally', quietTally)
    if (api.option('intercom')) api.addStyle(intercomCss)
  },
  snapshot(api, stats) {
    const { add, result } = createChecks()
    const answered = stats.httpAnswered[SURVEYS] ?? 0
    if (stats.strategy === 'quiet') {
      const popups = visibleCount(TALLY_POPUP)
      add('tallyPopups', popups, 0, popups === 0)
      const campaign = visibility(document.querySelector(CAMPAIGN))
      add('campaignBanner', campaign, 'absent or hidden', campaign !== 'visible')
      const chat = visibleCount(CHAT_LAUNCHER)
      add('chatLauncher', chat, api.option('intercom') ? 0 : 'any', api.option('intercom') ? chat === 0 : null)
      add('surveysAnswered', answered, 'at least 1 on Windows', answered > 0 ? true : null)
    }
    return { mode: stats.strategy, answered: { [SURVEYS]: answered }, options: { intercom: api.option('intercom') }, ...seen, ...result() }
  },
}

const code: ModuleCode = { quiet }

export default code
