import type { AiHelper } from '../../../ai/api.ts'
import type { Preset } from '../api.ts'
import type { AutoUpdate } from '../auto-update.ts'
import type { OptionValue } from '../settings.ts'
import { hasProblem, type OffReason } from '../status.ts'
import { defineTexts } from '../texts.ts'
import { el } from './dom.ts'
import { createGeneral } from './general.ts'
import type { PanelActions, PanelModel, PanelModule } from './panel.ts'
import { button, chooseWithArrows, glyph, pictureOf, setChosen, setText, troubleCard, type OpenLink, type Trouble, type View } from './parts.ts'
import { colourAppTile, themeTile, tileStrings } from './tile.ts'
import type { Updater } from '../updater.ts'
import { updateNotice, type UpdateUi } from './update.ts'

export interface Updates {
  updater: Updater
  ui: UpdateUi
}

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
  startChanged: '“{start}” changed {count, plural, one {# feature} other {# features}}.',
  custom: 'Custom',
  customText: 'Your own setup. {count, plural, one {# feature is} other {# features are}} different from “{start}”.',
  replace: 'Replace your own setup with “{start}”?',
  replaceText: '{count, plural, one {# feature changes} other {# features change}}.',
  replaceIt: 'Use “{start}”',
  keepIt: 'Keep my setup',
  undo: 'Undo',
  theme: 'Theme',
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
  show: 'Show',
})

const STARTS = [
  { preset: 'no-ads', title: 'startDefault', text: 'startDefaultText' },
  { preset: 'keep-ads', title: 'startWithAds', text: 'startWithAdsText' },
  { preset: 'nothing', title: 'startNothing', text: 'startNothingText' },
] as const satisfies Array<{ preset: Preset; title: keyof typeof strings; text: keyof typeof strings }>

const oneOff = { 'app changed': 'oneAppChanged', requests: 'oneRequestsHidden', error: 'oneStopped' } as const satisfies Record<OffReason, keyof typeof strings>

const optionOf = (model: PanelModel, id: string) => model.modules.find((m) => m.id === THEMES)?.options.find((o) => o.spec.id === id)?.value

type Setup = Map<string, OptionValue>

const isHere = (m: PanelModule) => m.run.kind !== 'needless'
const ownOptions = (m: PanelModule) => m.options.filter((o) => o.value !== o.spec.default)

const different = (model: PanelModel, startsOn: StartsOn, preset: Preset) =>
  model.modules.filter((m) => isHere(m) && (m.on !== startsOn(preset, m.id) || (m.on && ownOptions(m).length > 0)))

const chosen = (model: PanelModel, startsOn: StartsOn) => STARTS.find((s) => different(model, startsOn, s.preset).length === 0)

export function setupOf(model: PanelModel, startsOn: StartsOn): { name: string; isOwn: boolean } {
  const start = chosen(model, startsOn)
  return { name: strings[start?.title ?? 'custom'], isOwn: !start }
}

const setupNow = (model: PanelModel): Setup => new Map(model.modules.flatMap((m): Array<[string, OptionValue]> => [[m.id, m.on], ...m.options.map((o): [string, OptionValue] => [`${m.id} ${o.spec.id}`, o.value])]))

const changedIn = (model: PanelModel, before: Setup) =>
  model.modules.filter((m) => before.get(m.id) !== m.on || (m.on && m.options.some((o) => before.get(`${m.id} ${o.spec.id}`) !== o.value))).length

export const isStopped = (model: PanelModel) => model.status.warn && !model.modules.some((m) => m.run.kind === 'skipped' || hasProblem(m.run))

export function stoppedTrouble(doc: Document, model: PanelModel, actions: PanelActions): Trouble {
  const { text: title, more: text = '' } = model.status
  return { key: title, title, text, controls: () => (model.primary ? [button(doc, model.primary, () => actions.primary(), 'btn primary')] : []) }
}

interface OverviewSpec {
  actions: PanelActions
  pictures: Record<string, string>
  startsOn: StartsOn
  updatedTo: string | null
  os: string
  autoUpdate: AutoUpdate | null
  updates: Updates | null
  ai?: AiHelper | null
  openLink: OpenLink
  report(): string
  open(id: string): void
  refresh(): void
}

export function createOverview(win: Window, { actions, pictures, startsOn, updatedTo, os, autoUpdate, updates, ai, openLink, report, open, refresh }: OverviewSpec): View {
  const doc = win.document
  const first = actions.model()
  const general = createGeneral(win, { actions, autoUpdate, updates, ai, openLink, report, refresh })
  const heading = el(doc, 'h1', { text: 'Modranth', attrs: { tabindex: '-1' } })
  const versions = el(doc, 'p', { class: 'quiet' })
  const statusText = el(doc, 'span')
  const dot = el(doc, 'span', { class: 'dot' })
  const good = glyph(doc, 'good')
  const status = el(doc, 'p', { attrs: { role: 'status' } }, [good, dot, statusText])
  const checked = el(doc, 'p', { class: 'quiet' })
  const news = troubleCard(doc, 'news')
  const notRunning = troubleCard(doc)
  const problems = troubleCard(doc)

  let undo: { preset: Preset; before: Setup } | null = null
  let asked: (typeof STARTS)[number] | null = null
  const question = troubleCard(doc)
  question.element.setAttribute('role', 'group')
  const ask = (start: typeof asked) => {
    asked = start
    refresh()
    if (start) question.element.querySelector<HTMLElement>('.btn:last-child')?.focus()
  }
  const starts = STARTS.map((start) => {
    const { preset, title, text } = start
    const hasNoAds = preset === 'keep-ads' && os === 'linux'
    const picture = pictures[`start-${hasNoAds ? 'no-ads' : preset}`]
    const drawn = picture ? pictureOf(doc, picture) : null
    const node = el(doc, 'button', {
      class: 'start',
      attrs: { type: 'button', role: 'radio' },
      onClick() {
        if (chosen(actions.model(), startsOn)) use()
        else ask(start)
      },
    }, [
      ...(drawn ? [el(doc, 'span', { class: 'thumb' }, [drawn])] : []),
      el(doc, 'span', { class: 'words' }, [
        el(doc, 'span', { class: 'name' }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: strings[title] })]),
        el(doc, 'span', { class: 'small quiet', text: hasNoAds ? strings.startWithAdsOnLinux : strings[text] }),
      ]),
    ])
    const use = () => {
      asked = null
      const model = actions.model()
      const before = undo?.before ?? setupNow(model)
      for (const module of model.modules.filter(isHere)) {
        const isOn = startsOn(preset, module.id)
        if (isOn) for (const { spec } of ownOptions(module)) actions.setOption(module.id, spec.id, spec.default)
        if (module.on !== isOn) actions.setModule(module.id, isOn)
      }
      undo = { preset, before }
      refresh()
    }
    return { preset, title, node, use }
  })
  const ownText = el(doc, 'span', { class: 'small quiet' })
  const own = el(doc, 'button', { class: 'start own', attrs: { type: 'button', role: 'radio' }, onClick: () => ask(null) }, [
    el(doc, 'span', { class: 'words' }, [el(doc, 'span', { class: 'name' }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: strings.custom })]), ownText]),
  ])
  const startBox = el(doc, 'div', { class: 'starts', attrs: { role: 'radiogroup', 'aria-label': strings.startingPoint } }, [...starts.map((s) => s.node), own])
  chooseWithArrows(startBox, [...starts.map((s) => s.node), own])
  const lineText = el(doc, 'span')
  const back = button(doc, strings.undo, () => {
    const before = undo?.before
    undo = null
    for (const module of actions.model().modules) {
      for (const { spec, value } of module.options) {
        const was = before?.get(`${module.id} ${spec.id}`)
        if (was !== undefined && was !== value) actions.setOption(module.id, spec.id, was)
      }
      const was = before?.get(module.id)
      if (typeof was === 'boolean' && was !== module.on) actions.setModule(module.id, was)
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
    el(doc, 'div', { class: 'top' }, [el(doc, 'h2', { text: strings.theme }), button(doc, strings.allThemes({ count: choices.length - 1 }), () => open(THEMES))]),
    tileBox,
    themesOff,
  ])
  themes.hidden = tiles.length === 0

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
    news.element,
    notRunning.element,
    problems.element,
    el(doc, 'section', { class: 'part' }, [startBox, question.element, line]),
    ...(general.server ? [general.server] : []),
    themes,
    ...general.sets,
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

      news.show(updates && updateNotice(doc, updates.updater, updates.ui))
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

      const now = starts.find((s) => s.preset === chosen(model, startsOn)?.preset)
      if (now) asked = null
      const changes = undo ? changedIn(model, undo.before) : 0
      if (undo?.preset !== now?.preset || changes === 0) undo = null
      own.hidden = now !== undefined
      setChosen([...starts.map((s) => s.node), own], now?.node ?? own)
      const nearest = starts.map((s) => ({ title: s.title, count: different(model, startsOn, s.preset).length })).sort((a, b) => a.count - b.count)[0]
      if (nearest) setText(ownText, strings.customText({ count: nearest.count, start: strings[nearest.title] }))
      const wanted = starts.find((s) => s.preset === asked?.preset)
      question.show(wanted ? {
        key: wanted.preset,
        title: strings.replace({ start: strings[wanted.title] }),
        text: strings.replaceText({ count: different(model, startsOn, wanted.preset).length }),
        controls: () => [button(doc, strings.replaceIt({ start: strings[wanted.title] }), () => {
          wanted.use()
          wanted.node.focus()
        }, 'btn primary'), button(doc, strings.keepIt, () => {
          ask(null)
          own.focus()
        })],
      } : null)
      back.hidden = undo === null
      setText(lineText, undo && now ? strings.startChanged({ start: strings[now.title], count: changes }) : '')
      line.hidden = lineText.textContent === ''

      const module = model.modules.find((m) => m.id === THEMES)
      const theme = module?.on ? optionOf(model, 'theme') : 'none'
      const at = tiles.findIndex((t) => t.value === theme)
      const buttons = tiles.map((t) => t.button)
      setChosen(buttons, buttons[at])
      for (const tile of tiles) if (tile.value === 'none') colourAppTile(tile, theme !== 'none')
      themesOff.hidden = module?.on !== false
      general.update(model)
    },
  }
}
