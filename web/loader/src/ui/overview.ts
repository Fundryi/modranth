import type { AiHelper } from '../../../ai/api.ts'
import { strings as aiStrings } from '../../../ai/ui/strings.ts'
import type { Preset } from '../api.ts'
import type { FeatureGroup, FeatureInfo } from '../modules.ts'
import type { OptionValue } from '../settings.ts'
import { hasProblem, type OffReason } from '../status.ts'
import { defineTexts, forIntl } from '../texts.ts'
import { el } from './dom.ts'
import type { PanelActions, PanelModel, PanelModule } from './panel.ts'
import { button, chooseWithArrows, glyph, pictureOf, setChosen, setText, troubleCard, type Trouble, type View } from './parts.ts'
import { colourAppTile, themeTile, tileStrings } from './tile.ts'

export type StartsOn = (preset: Preset, module: string) => boolean

const THEMES = 'themes'
const FEW_THEMES = ['none', 'nord', 'dracula', 'gruvbox-dark', 'catppuccin-mocha', 'cherry-grove']

const strings = defineTexts('overview', {
  versions: '{version} in Modrinth App {app}',
  updatedTo: 'Updated to {version}',
  notReadable: 'Settings cannot be read or saved right now. You see the defaults.',
  startingPoint: 'Starting point',
  startDefault: 'Default',
  startDefaultText: 'No ads, offers, surveys or news. Most extras are on.',
  startWithAds: 'Default, with ads',
  startWithAdsText: 'The same, but the ads stay. They pay mod authors too.',
  startWithAdsOnLinux: 'The same for now. The app has no paid ads on Linux.',
  startNothing: 'Everything off',
  startNothingText: 'The app stays as it is. You switch on what you want.',
  startChanged: '“{start}” changed {count, plural, one {# switch} other {# switches}}.',
  ownSetup: 'Your own setup. A starting point sets the switches for you, and you can undo it.',
  undo: 'Undo',
  theme: 'Theme',
  chooseTheme: 'Worth setting first: a theme',
  allThemes: 'All {count, plural, one {# theme} other {# themes}}',
  oneNotRunning: '{feature} is on, but not running',
  someNotRunning: '{count, plural, one {# feature is} other {# features are}} on, but not running',
  oneAppChanged: 'This version of the Modrinth App changed something it needs. Everything else works.',
  someAppChanged: 'This version of the Modrinth App changed something they need. Everything else works.',
  oneRequestsHidden: 'This feature has to see the requests of the app, and that does not work right now. Restart the app to try again.',
  oneStopped: 'This feature stopped after an error. The rest of the app is not affected.',
  someStopped: 'Each of them says what happened. Everything else works.',
  oneProblem: '{feature} is on, with a problem',
  someProblems: '{count, plural, one {# feature is} other {# features are}} on, with a problem',
  oneProblemText: 'It is running, but something did not go as planned. Parts of it may be missing.',
  someProblemsText: 'They are running, but something did not go as planned. Parts of them may be missing.',
  show: 'Show it',
  alsoOn: 'Also on: {features}.',
})

const STARTS = [
  { preset: 'no-ads', title: 'startDefault', text: 'startDefaultText' },
  { preset: 'keep-ads', title: 'startWithAds', text: 'startWithAdsText' },
  { preset: 'nothing', title: 'startNothing', text: 'startNothingText' },
] as const satisfies Array<{ preset: Preset; title: keyof typeof strings; text: keyof typeof strings }>

const oneOff = { 'app changed': 'oneAppChanged', requests: 'oneRequestsHidden', error: 'oneStopped' } as const satisfies Record<OffReason, keyof typeof strings>

const optionOf = (model: PanelModel, id: string) => model.modules.find((m) => m.id === THEMES)?.options.find((o) => o.spec.id === id)?.value

export const isStopped = (model: PanelModel) => model.status.warn && !model.modules.some((m) => m.run.kind === 'skipped' || hasProblem(m.run))

export function stoppedTrouble(doc: Document, model: PanelModel, actions: PanelActions): Trouble {
  const { text: title, more: text = '' } = model.status
  return { key: title, title, text, controls: () => (model.primary ? [button(doc, model.primary, () => actions.primary(), 'btn primary')] : []) }
}

interface OverviewSpec {
  actions: PanelActions
  features: Record<string, FeatureInfo>
  groups: FeatureGroup[]
  pictures: Record<string, string>
  startsOn: StartsOn
  updatedTo: string | null
  os: string
  ai?: AiHelper | null
  open(id: string): void
  openAi(): void
  refresh(): void
}

export function createOverview(doc: Document, { actions, features, groups, pictures, startsOn, updatedTo, os, ai, open, openAi, refresh }: OverviewSpec): View {
  const first = actions.model()
  const heading = el(doc, 'h1', { text: 'Modranth', attrs: { tabindex: '-1' } })
  const versions = el(doc, 'p', { class: 'quiet' })
  const statusText = el(doc, 'span')
  const dot = el(doc, 'span', { class: 'dot' })
  const good = glyph(doc, 'good')
  const status = el(doc, 'p', { attrs: { role: 'status' } }, [good, dot, statusText])
  const checked = el(doc, 'p', { class: 'quiet' })
  const notRunning = troubleCard(doc)
  const problems = troubleCard(doc)

  let undo: { preset: Preset; before: Map<string, boolean>; themeBefore: OptionValue | undefined; themeAfter: string } | null = null
  const sets = (preset: Preset, id: string) => id !== THEMES || preset === 'nothing'
  const themeState = (model: PanelModel) => `${model.modules.find((m) => m.id === THEMES)?.on} ${optionOf(model, 'theme')}`
  const changed = (model: PanelModel) => model.modules.filter((m) => undo?.before.has(m.id) && undo.before.get(m.id) !== m.on)
  const starts = STARTS.map(({ preset, title, text }) => {
    const hasNoAds = preset === 'keep-ads' && os === 'linux'
    const picture = pictures[`start-${hasNoAds ? 'no-ads' : preset}`]
    const drawn = picture ? pictureOf(doc, picture) : null
    const node = el(doc, 'button', {
      class: 'start',
      attrs: { type: 'button', role: 'radio' },
      onClick() {
        const model = actions.model()
        const before = undo?.before ?? new Map(model.modules.map((m) => [m.id, m.on]))
        const themeBefore = undo ? undo.themeBefore : optionOf(model, 'theme')
        for (const module of model.modules) if (sets(preset, module.id) && module.on !== startsOn(preset, module.id)) actions.setModule(module.id, !module.on)
        if (preset === 'nothing') actions.setOption(THEMES, 'theme', 'none')
        undo = { preset, before, themeBefore, themeAfter: themeState(actions.model()) }
        refresh()
      },
    }, [
      ...(drawn ? [el(doc, 'span', { class: 'thumb' }, [drawn])] : []),
      el(doc, 'span', { class: 'words' }, [
        el(doc, 'span', { class: 'name' }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: strings[title] })]),
        el(doc, 'span', { class: 'small quiet', text: hasNoAds ? strings.startWithAdsOnLinux : strings[text] }),
      ]),
    ])
    return { preset, title, node }
  })
  const startBox = el(doc, 'div', { class: 'starts', attrs: { role: 'radiogroup', 'aria-label': strings.startingPoint } }, starts.map((s) => s.node))
  chooseWithArrows(startBox, starts.map((s) => s.node))
  const lineText = el(doc, 'span')
  const back = button(doc, strings.undo, () => {
    const { before, themeBefore } = undo ?? {}
    undo = null
    if (themeBefore !== undefined && themeBefore !== optionOf(actions.model(), 'theme')) actions.setOption(THEMES, 'theme', themeBefore)
    for (const module of actions.model().modules) {
      const was = before?.get(module.id)
      if (was !== undefined && was !== module.on) actions.setModule(module.id, was)
    }
    refresh()
    starts.find((s) => s.node.tabIndex === 0)?.node.focus()
  }, 'link')
  const line = el(doc, 'p', { class: 'quiet', attrs: { role: 'status' } }, [lineText, ' ', back])

  const choices = first.modules.find((m) => m.id === THEMES)?.options.flatMap((o) => (o.spec.id === 'theme' && o.spec.kind === 'choice' ? o.spec.choices : [])) ?? []
  const tiles = FEW_THEMES.flatMap((value) => choices.find((c) => c.value === value) ?? []).map((choice) => themeTile(doc, choice, () => {
    const model = actions.model()
    const hasAccent = model.modules.find((m) => m.id === THEMES)?.on === true && optionOf(model, 'accent') !== ''
    actions.setOption(THEMES, 'theme', choice.value)
    actions.setModule(THEMES, choice.value !== 'none' || hasAccent)
    refresh()
  }))
  const tileBox = el(doc, 'div', { class: 'tiles one', attrs: { role: 'radiogroup', 'aria-label': strings.theme } }, tiles.map((t) => t.button))
  chooseWithArrows(tileBox, tiles.map((t) => t.button))
  const themesOff = el(doc, 'p', { class: 'quiet', text: tileStrings.themesOff })
  const themes = el(doc, 'section', { class: 'part' }, [
    el(doc, 'div', { class: 'top' }, [el(doc, 'h2', { text: strings.chooseTheme }), button(doc, strings.allThemes({ count: choices.length - 1 }), () => open(THEMES))]),
    tileBox,
    themesOff,
  ])
  themes.hidden = tiles.length === 0

  const helperText = el(doc, 'span')
  const helperLink = button(doc, '', openAi, 'link')
  const helper = el(doc, 'p', { class: 'quiet' }, [helperText, ' ', helperLink])

  const also = el(doc, 'p', { class: 'also' })
  const named = groups.filter((g) => !g.major).flatMap((g) => g.features)

  const trouble = (list: PanelModule[], oneTitle: 'oneNotRunning' | 'oneProblem', someTitle: 'someNotRunning' | 'someProblems', one: string, more: string): Trouble | null => {
    const [only] = list
    if (!only) return null
    const key = list.map((m) => m.id).join()
    if (list.length === 1) return { key, title: strings[oneTitle]({ feature: only.title }), text: one, controls: () => [button(doc, strings.show, () => open(only.id))] }
    return { key, title: strings[someTitle]({ count: list.length }), text: more, controls: () => list.map((m) => button(doc, m.title, () => open(m.id))) }
  }

  const element = el(doc, 'div', { class: 'inner' }, [
    el(doc, 'header', { class: 'head main' }, [el(doc, 'div', { class: 'titles' }, [heading, versions, ...(updatedTo !== null ? [el(doc, 'p', { class: 'small quiet', text: strings.updatedTo({ version: updatedTo }) })] : [])]), status]),
    ...(first.readable ? [] : [el(doc, 'p', { class: 'quiet', text: strings.notReadable })]),
    checked,
    notRunning.element,
    problems.element,
    el(doc, 'section', { class: 'part' }, [startBox, line]),
    themes,
    ...(ai ? [helper] : []),
    also,
  ])

  return {
    element,
    heading,
    update(model) {
      const stopped = isStopped(model)
      setText(versions, strings.versions({ version: model.versions.own, app: model.versions.app }))
      status.className = model.status.warn ? 'state warn' : 'status'
      status.hidden = stopped
      good.style.display = model.status.warn ? 'none' : ''
      dot.hidden = !model.status.warn
      setText(statusText, model.status.text)
      checked.hidden = model.checked === null
      setText(checked, model.checked ?? '')

      const skipped = model.modules.filter((m) => m.on && m.run.kind === 'skipped')
      const appChanged = skipped.every((m) => m.run.kind === 'skipped' && m.run.why === 'app changed')
      const [only] = skipped
      notRunning.show(stopped ? stoppedTrouble(doc, model, actions) : trouble(
        skipped,
        'oneNotRunning',
        'someNotRunning',
        strings[oneOff[only?.run.kind === 'skipped' ? only.run.why : 'app changed']],
        appChanged ? strings.someAppChanged : strings.someStopped,
      ))
      problems.show(trouble(model.modules.filter((m) => m.on && hasProblem(m.run)), 'oneProblem', 'someProblems', strings.oneProblemText, strings.someProblemsText))

      const now = starts.find((s) => model.modules.every((m) => !sets(s.preset, m.id) || m.on === startsOn(s.preset, m.id)))
      if (undo && (undo.preset !== now?.preset || undo.themeAfter !== themeState(model) || changed(model).length === 0)) undo = null
      setChosen(starts.map((s) => s.node), now?.node)
      back.hidden = undo === null
      setText(lineText, undo && now ? strings.startChanged({ start: strings[now.title], count: changed(model).length }) : now ? '' : strings.ownSetup)
      line.hidden = lineText.textContent === ''

      const module = model.modules.find((m) => m.id === THEMES)
      const theme = module?.on ? optionOf(model, 'theme') : 'none'
      const at = tiles.findIndex((t) => t.value === theme)
      const buttons = tiles.map((t) => t.button)
      setChosen(buttons, buttons[at])
      for (const tile of tiles) if (tile.value === 'none') colourAppTile(tile, theme !== 'none')
      themesOff.hidden = module?.on !== false
      setText(helperText, !ai?.on ? aiStrings.find : ai.asks ? aiStrings.isOn : aiStrings.isOnSkips)
      setText(helperLink, ai?.on ? aiStrings.settings : aiStrings.setUp)

      const running = named.flatMap((id) => model.modules.find((m) => m.id === id && m.run.kind === 'active' && m.on) ?? [])
      also.hidden = running.length === 0
      const key = running.map((m) => m.id).join()
      if (also.dataset.ids === key) return
      also.dataset.ids = key
      const links = running.map((m) => button(doc, features[m.id]?.about.inText ?? m.title, () => open(m.id), ''))
      const list = new Intl.ListFormat(forIntl(), { type: 'conjunction' }).formatToParts(links.map((_link, i) => String(i)))
      const pieces = strings.alsoOn.parts({ features: list.map(({ type, value }) => (type === 'element' ? links[Number(value)] ?? '' : value)) }).flat()
      const punctuation = (piece: Node | string | undefined) => (typeof piece === 'string' ? /^\S*/.exec(piece)?.[0] ?? '' : '')
      also.replaceChildren(...pieces.map((piece, i) => {
        if (typeof piece !== 'string') return el(doc, 'span', {}, [piece, punctuation(pieces[i + 1])])
        return typeof pieces[i - 1] === 'object' ? piece.slice(punctuation(piece).length) : piece
      }))
    },
  }
}
