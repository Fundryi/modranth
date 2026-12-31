import { defineTexts } from '../../../loader/src/texts.ts'

export interface SpeedMod {
  project: string
  names: string[]
  loaders: string[]
  safe: boolean
  before?: string
  text: keyof typeof mods
  clashes: string[]
  helper?: { project: string; name: string; before: string }
}

export const mods = defineTexts('make-faster.mod', {
  sodium: 'Draws the world much faster. This one helps most.',
  lithium: 'Mobs, blocks and hoppers slow the game down less.',
  radium: 'Less slowdown from mobs. Can crash with Supplementaries, Ender IO and Valkyrien Skies.',
  immediatelyFast: 'Faster maps, signs, texts and menus.',
  ferriteCore: 'Needs less memory.',
  modernFix: 'Starts faster and needs less memory.',
  entityCulling: 'Skips what you cannot see. Can hide beacon beams and big moving parts.',
  c2me: 'Loads new land faster. Can break mods that make land. Back up your worlds first.',
  starlight: 'Works out light much faster. Can break other mods that change light.',
})

const OPTIFINE = ['optifine', 'optifabric', 'optiforge']
const RENDERERS = ['canvas', 'vulkanmod', ...OPTIFINE]

export const SPEED_MODS: SpeedMod[] = [
  { project: 'AANobbMI', names: ['sodium'], loaders: ['fabric', 'quilt', 'neoforge'], safe: true, text: 'sodium', clashes: ['embeddium', 'rubidium', 'magnesium', 'xenon', ...RENDERERS], helper: { project: 'Orvt0mRa', name: 'Indium', before: '1.21' } },
  { project: 'sk9rgfiA', names: ['embeddium'], loaders: ['neoforge', 'forge'], safe: true, text: 'sodium', clashes: ['sodium', 'rubidium', 'magnesium', 'reforgium', 'xenon', 'indium', ...RENDERERS] },
  { project: 'gvQqBUqZ', names: ['lithium'], loaders: ['fabric', 'quilt', 'neoforge'], safe: true, text: 'lithium', clashes: ['radium', 'canary', ...OPTIFINE] },
  { project: '2gvRmQXx', names: ['radium'], loaders: ['neoforge', 'forge'], safe: false, text: 'radium', clashes: ['lithium', 'canary', ...OPTIFINE] },
  { project: '5ZwdcRci', names: ['immediatelyfast'], loaders: ['fabric', 'quilt', 'neoforge', 'forge'], safe: true, text: 'immediatelyFast', clashes: ['vulkanmod', ...OPTIFINE] },
  { project: 'uXXizFIs', names: ['ferritecore'], loaders: ['fabric', 'quilt', 'neoforge', 'forge'], safe: true, text: 'ferriteCore', clashes: ['hydrogen'] },
  { project: 'nmDcB62a', names: ['modernfix'], loaders: ['fabric', 'quilt', 'neoforge', 'forge'], safe: true, text: 'modernFix', clashes: ['modernfixmvus', 'dashloader', ...OPTIFINE] },
  { project: 'TjSm1wrD', names: ['modernfixmvus', 'modernfix'], loaders: ['fabric', 'quilt', 'neoforge'], safe: true, text: 'modernFix', clashes: ['modernfix', 'dashloader', ...OPTIFINE] },
  { project: 'NNAgCjsB', names: ['entityculling'], loaders: ['fabric', 'quilt', 'neoforge', 'forge'], safe: false, text: 'entityCulling', clashes: ['tlskincape', ...OPTIFINE] },
  { project: 'VSNURh3q', names: ['c2me', 'c2mefabric'], loaders: ['fabric', 'quilt'], safe: false, text: 'c2me', clashes: ['tictacs', ...OPTIFINE] },
  { project: 'COlSi5iR', names: ['c2me', 'c2meneoforge'], loaders: ['neoforge'], safe: false, text: 'c2me', clashes: ['dynview', 'betterchunkloading', ...OPTIFINE] },
  { project: 'H8CaAYZC', names: ['starlight', 'starlightfabric'], loaders: ['fabric', 'quilt'], safe: false, before: '1.20', text: 'starlight', clashes: ['phosphor', ...OPTIFINE] },
  { project: 'iRfIGC1s', names: ['starlight', 'starlightforge'], loaders: ['forge'], safe: false, before: '1.20', text: 'starlight', clashes: ['phosphor', ...OPTIFINE] },
]

export const LOW_VIDEO = { renderDistance: 10 }
