import type { Preset } from '../api.ts'
import type { FeatureGroup, FeatureInfo } from '../modules.ts'
import type { OptionValue } from '../settings.ts'
import { hasProblem, SKIPPED_TEXT } from '../status.ts'
import { el } from './dom.ts'
import type { PanelActions, PanelModel, PanelModule } from './panel.ts'
import { button, chooseWithArrows, firstSentence, glyph, pictureOf, setChosen, setText, troubleCard, type Trouble, type View } from './parts.ts'
import { colourAppTile, themeTile, THEMES_OFF } from './tile.ts'

export type StartsOn = (preset: Preset, module: string) => boolean

const THEMES = 'themes'
const FEW_THEMES = ['none', 'nord', 'dracula', 'gruvbox-dark', 'catppuccin-mocha', 'cherry-grove']

const STARTS: Array<{ preset: Preset; title: string; text: string }> = [
  { preset: 'no-ads', title: 'Default', text: 'No ads, offers, surveys or news. Most extras are on.' },
  { preset: 'keep-ads', title: 'Default, with ads', text: 'The same, but the ads stay. They pay mod authors too.' },
  { preset: 'nothing', title: 'Everything off', text: 'The app stays as it is. You switch on what you want.' },
]

const KEEP_ADS_ON_LINUX = 'The same for now. The app has no paid ads on Linux.'

const optionOf = (model: PanelModel, id: string) => model.modules.find((m) => m.id === THEMES)?.options.find((o) => o.spec.id === id)?.value

const switches = (count: number) => (count === 1 ? '1 switch' : `${count} switches`)

export const isStopped = (model: PanelModel) => model.status.warn && !model.modules.some((m) => m.run.kind === 'skipped' || hasProblem(m.run))

export function stoppedTrouble(doc: Document, model: PanelModel, actions: PanelActions): Trouble {
  const [title, text] = firstSentence(model.status.text)
  return { key: title, title, text, controls: () => (model.primary ? [button(doc, model.primary, () => actions.primary(), 'btn primary')] : []) }
}

interface OverviewSpec {
  actions: PanelActions
  features: Record<string, FeatureInfo>
  groups: FeatureGroup[]
  pictures: Record<string, string>
  startsOn: StartsOn
  note: string | null
  os: string
  open(id: string): void
  refresh(): void
}

export function createOverview(doc: Document, { actions, features, groups, pictures, startsOn, note, os, open, refresh }: OverviewSpec): View {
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
        el(doc, 'span', { class: 'name' }, [el(doc, 'span', { class: 'radio' }), el(doc, 'b', { text: title })]),
        el(doc, 'span', { class: 'small quiet', text: hasNoAds ? KEEP_ADS_ON_LINUX : text }),
      ]),
    ])
    return { preset, title, node }
  })
  const startBox = el(doc, 'div', { class: 'starts', attrs: { role: 'radiogroup', 'aria-label': 'Starting point' } }, starts.map((s) => s.node))
  chooseWithArrows(startBox, starts.map((s) => s.node))
  const lineText = el(doc, 'span')
  const back = button(doc, 'Undo', () => {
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
  const tileBox = el(doc, 'div', { class: 'tiles one', attrs: { role: 'radiogroup', 'aria-label': 'Theme' } }, tiles.map((t) => t.button))
  chooseWithArrows(tileBox, tiles.map((t) => t.button))
  const themesOff = el(doc, 'p', { class: 'quiet', text: THEMES_OFF })
  const themes = el(doc, 'section', { class: 'part' }, [
    el(doc, 'div', { class: 'top' }, [el(doc, 'h2', { text: 'Worth setting first: a theme' }), button(doc, `All ${choices.length - 1} themes`, () => open(THEMES))]),
    tileBox,
    themesOff,
  ])
  themes.hidden = tiles.length === 0

  const also = el(doc, 'p', { class: 'also' })
  const named = groups.filter((g) => !g.major).flatMap((g) => g.features)

  const trouble = (list: PanelModule[], title: (name: string) => string, one: string, more: string): Trouble | null => {
    const [only] = list
    if (!only) return null
    const key = list.map((m) => m.id).join()
    if (list.length === 1) return { key, title: title(`${only.title} is`), text: one, controls: () => [button(doc, 'Show it', () => open(only.id))] }
    return { key, title: title(`${list.length} features are`), text: more, controls: () => list.map((m) => button(doc, m.title, () => open(m.id))) }
  }

  const element = el(doc, 'div', { class: 'inner' }, [
    el(doc, 'header', { class: 'head main' }, [el(doc, 'div', { class: 'titles' }, [heading, versions, ...(note ? [el(doc, 'p', { class: 'small quiet', text: note })] : [])]), status]),
    ...(first.readable ? [] : [el(doc, 'p', { class: 'quiet', text: 'Settings cannot be read or saved right now. You see the defaults.' })]),
    checked,
    notRunning.element,
    problems.element,
    el(doc, 'section', { class: 'part' }, [startBox, line]),
    themes,
    also,
  ])

  return {
    element,
    heading,
    update(model) {
      const stopped = isStopped(model)
      setText(versions, model.versions.replace(/, loader .*, in /, ' in '))
      status.className = model.status.warn ? 'state warn' : 'status'
      status.hidden = stopped
      good.style.display = model.status.warn ? 'none' : ''
      dot.hidden = !model.status.warn
      setText(statusText, model.status.text)
      checked.hidden = model.checked === null
      setText(checked, model.checked ?? '')

      const skipped = model.modules.filter((m) => m.on && m.run.kind === 'skipped')
      const appChanged = skipped.every((m) => m.run.kind === 'skipped' && m.run.text === SKIPPED_TEXT)
      const [only] = skipped
      notRunning.show(stopped ? stoppedTrouble(doc, model, actions) : trouble(
        skipped,
        (name) => `${name} on, but not running`,
        appChanged || only?.run.kind !== 'skipped' ? 'This version of the Modrinth App changed something it needs. Everything else works.' : only.run.text,
        appChanged ? 'This version of the Modrinth App changed something they need. Everything else works.' : 'Each of them says what happened. Everything else works.',
      ))
      const parts = 'It is running, but something did not go as planned. Parts of it may be missing.'
      problems.show(trouble(model.modules.filter((m) => m.on && hasProblem(m.run)), (name) => `${name} on, with a problem`, parts, 'They are running, but something did not go as planned. Parts of them may be missing.'))

      const now = starts.find((s) => model.modules.every((m) => !sets(s.preset, m.id) || m.on === startsOn(s.preset, m.id)))
      if (undo && (undo.preset !== now?.preset || undo.themeAfter !== themeState(model) || changed(model).length === 0)) undo = null
      setChosen(starts.map((s) => s.node), now?.node)
      back.hidden = undo === null
      setText(lineText, undo ? `“${now?.title}” changed ${switches(changed(model).length)}.` : now ? '' : 'Your own setup. A starting point sets the switches for you, and you can undo it.')
      line.hidden = lineText.textContent === ''

      const module = model.modules.find((m) => m.id === THEMES)
      const theme = module?.on ? optionOf(model, 'theme') : 'none'
      const at = tiles.findIndex((t) => t.value === theme)
      const buttons = tiles.map((t) => t.button)
      setChosen(buttons, buttons[at])
      for (const tile of tiles) if (tile.value === 'none') colourAppTile(tile, theme !== 'none')
      themesOff.hidden = module?.on !== false

      const running = named.flatMap((id) => model.modules.find((m) => m.id === id && m.run.kind === 'active' && m.on) ?? [])
      also.hidden = running.length === 0
      const key = running.map((m) => m.id).join()
      if (also.dataset.ids === key) return
      also.dataset.ids = key
      const links = running.map((m) => button(doc, features[m.id]?.about.inText ?? m.title, () => open(m.id), ''))
      also.replaceChildren('Also on: ', ...links.flatMap((link, i) => {
        const left = links.length - 1 - i
        return [el(doc, 'span', {}, [link, left === 0 ? '.' : left > 1 ? ',' : '']), left === 0 ? '' : left === 1 ? ' and ' : ' ']
      }))
    },
  }
}
