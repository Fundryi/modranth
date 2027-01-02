createApp.more = (core) => {
  const { box, find, all, icon, image, glyph, tick, plate, modCard, field, head, pills, kindLine, searchLine, searchTools, toolLine, itemList, item, content, mods, instances, lineUp, wanted, awake, asleep, patched, leaves, later, placeOf, hint } = core
  Object.assign(core.icons, {
    archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    write: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    unlock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    pickaxe: '<path d="M14.531 12.469 6.619 20.38a1 1 0 1 1-3-3l7.912-7.912"/><path d="M15.686 4.314A12.5 12.5 0 0 0 5.461 2.958 1 1 0 0 0 5.58 4.71a22 22 0 0 1 6.318 3.393"/><path d="M17.7 3.7a1 1 0 0 0-1.4 0l-4.6 4.6a1 1 0 0 0 0 1.4l2.6 2.6a1 1 0 0 0 1.4 0l4.6-4.6a1 1 0 0 0 0-1.4z"/><path d="M19.686 8.314a12.501 12.501 0 0 1 1.356 10.225 1 1 0 0 1-1.751-.119 22 22 0 0 0-3.393-6.319"/>',
    blocks: '<path d="M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2"/><rect x="14" y="2" width="8" height="8" rx="1"/>',
    brush: '<path d="m14.622 17.897-10.68-2.913"/><path d="M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"/><path d="M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15"/>',
    glasses: '<circle cx="6" cy="15" r="4"/><circle cx="18" cy="15" r="4"/><path d="M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M2.5 13 5 7c.7-1.3 1.4-2 3-2M21.5 13 19 7c-.7-1.3-1.5-2-3-2"/>',
    coffee: '<path d="M10 2v2M14 2v2M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    frame: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20M6 4v5M10 4v5"/>',
    clip: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M16 4h2a2 2 0 0 1 2 2v4M21 14H11M15 10l-4 4 4 4"/>',
    grab: '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
    stop: '<circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    done: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
    file: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5M8 13h8M8 17h8M8 9h2"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
    toggles: '<path d="M14 17H5M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    adduser2: '<path d="M2 21a8 8 0 0 1 13.292-6M19 16v6M22 19h-6"/><circle cx="10" cy="8" r="5"/>',
    copyuser: '<path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/><rect x="8" y="8" width="14" height="14" rx="2"/><circle cx="15" cy="13" r="2"/><path d="M11.5 19a3.5 3.5 0 0 1 7 0"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    seed: '<path d="M12 22v-9M12 13a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3M12 16a5 5 0 0 0-5-5H3v1a5 5 0 0 0 5 5h4"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
    hide: '<path d="M10.7 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    wrong: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    downup: '<path d="m3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16"/>',
  })

  const on = (name) => wanted.has(name)
  const LEAST = 512
  const MOST = 15872
  const spare = [['Sodium', 15, 'Draws the world much faster. This one helps most.', '0.9.4', 1700, 'CaffeineMC'], ['Lithium', 19, 'Mobs, blocks and hoppers slow the game down less.', '0.27.1', 820, 'CaffeineMC'], ['ImmediatelyFast', 42, 'Faster maps, signs, texts and menus.', '1.18.0', 420, 'RaphiMC'], ['FerriteCore', 13, 'Needs less memory.', '9.0.0', 73, 'malte0811'], ['ModernFix-mVUS', 5, 'Starts faster and needs less memory.', '5.27.21', 560, 'Coredex']]
  const day = (ago, how) => new Intl.DateTimeFormat('en-GB', how).format(Date.now() - ago * 864e5)
  const long = (ago) => `${day(ago, { weekday: 'long' })}, ${day(ago, { day: 'numeric', month: 'long' })}`
  const named = Object.fromEntries(instances.map(([id, name, version]) => [id, { name, version }]))
  const needs = { 'Acorn Lib': ['Page Turner', 'Warm Roofs'], 'Odd Compass': ['Moth Lamps'] }
  const sizes = { 'Lighthouse Bay': '86 MB', 'Winter Island': '1.4 GB', Skylands: '203 MB', 'Castle Adventure': '96 MB' }
  const holds = { lantern: ['4 worlds', '2.3 GB'], deep: ['2 worlds', '1.8 GB'], sky: ['3 worlds', '1.3 GB'], winter: ['1 world', '3.1 GB'], build: ['2 worlds', '940 MB'], test: ['1 world', '640 MB'] }
  const sizeOf = (name) => sizes[name.replace(/ \(\d+\)$/, '')] ?? '412 MB'
  const typed = 'lanternfox'
  const called = (name) => (name === typed ? `${name} (offline)` : name)
  const face = (name) => image('me.png', `class="m-${name}"`)
  const pieces = [['Mods, packs, settings and other files', 76], ['Worlds', 1200], ['Screenshots', 18], ['World backups', 210], ['Logs', 0.4]]
  const megabytes = (mb) => (mb < 1 ? `${mb * 1000} kB` : mb < 1000 ? `${Math.round(mb)} MB` : `${+(mb / 1000).toFixed(1)} GB`)
  const fresh = () => ({
    user: 'fernhollow', users: ['fernhollow', 'mapleowl', 'wrenfield'], own: { lantern: 'wrenfield' }, as: null, offline: '', joined: false,
    low: false, sel: 'test', keeps: true, bin: [], gone: [], asks: null, binSaid: '', pop: null,
    from: 'sky', what: [1, 0, 0, 0, 0], who: '', second: null, going: 0, job: null, seeded: null, ask: null,
    scene: null, win: null, menu: null, zoom: 100, crash: null, kept: null, version: '2.3.0', game: null, added: null, ticks: [1, 1, 1, 1, 1, 0],
    worlds: [['deep', 'Hollow Creek', '3 hours ago', 'Survival mode', 3, 'last one today'], ['build', 'Lighthouse Bay', '2 days ago', 'Creative mode'], ['winter', 'Winter Island', '16 days ago', 'Survival mode', 1, '3 weeks ago'], ['sky', 'Skylands', '8 weeks ago', 'Survival mode']],
    backups: [['Today', 412], [long(4), 398, 4], [long(11), 371, 11]], said: '',
    copy: null, take: [1, 1, 0], server: false, memory: 4096, java: 8, order: [0, 1, 2, 3], shader: 0, sorted: false, picks: new Set(), putting: null, file: 'Acorn Lib', typed: '', least: 0,
  })
  let st = fresh()

  const sky = [
    { name: 'Acorn Lib', sign: 'library', by: 0, on: true, size: 209, version: '2.1.2', next: '2.1.5', build: 'acorn-lib-*.jar' },
    { name: 'Carrot Stew', sign: 'carrot', by: 1, on: true, size: 1400, version: '1.6.0+26.3', next: '1.7.1+26.4.1', build: 'carrotstew-*.jar' },
    { name: 'Kite Mail', sign: 'globe', by: 2, on: true, size: 330, version: '2.0.4', build: 'kite-mail-*.jar' },
    { name: 'Moth Lamps', sign: 'bug', by: 2, on: true, size: 851, version: '26.3-0.8.8', next: '26.4.1-0.9.3', build: 'mothlamps-*.jar' },
    { name: 'Stone Duels', sign: 'swords', by: 2, on: true, size: 2100, version: '26.3-4.2', next: '26.4.1-4.3', build: 'stoneduels-*.jar' },
    { name: 'Warm Roofs', sign: 'house', by: 0, on: true, size: 540, version: '1.0.8', next: '1.0.8', build: 'warm-roofs-*.jar' },
  ]
  const packs = [
    { name: 'Clear Icons', sign: 'grid', by: 0, on: true, size: 640, version: '3.2', build: 'Clear-Icons-*.zip' },
    { name: 'Old Stones', sign: 'box', by: 1, on: true, size: 5300, version: '1.14', build: 'Old-Stones-*.zip' },
    { name: 'Soft Skies', sign: 'moon', by: 2, on: true, size: 8900, version: '26.4', build: 'Soft-Skies-*.zip' },
    { name: 'Tiny Flames', sign: 'bolt', by: 0, on: true, size: 43, version: '26.4', build: 'Tiny-Flames-*.zip' },
  ]
  const shaders = [
    { name: 'Golden Hour', sign: 'sun', by: 1, on: true, size: 710, version: '2.6', build: 'Golden-Hour-*.zip' },
    { name: 'Midnight Glow', sign: 'moon', by: 2, on: true, size: 1200, version: '1.4', build: 'Midnight-Glow-*.zip' },
  ]
  const inside = [['Fabric API', 25, '0.170.0+26.4.1', 'Lightweight and modular API providing common hooks and intercompatibility measures utilized by mods using the Fabric toolchain.'], ['Sodium', 15, 'mc26.4-0.9.4-fabric', 'A high-performance rendering engine replacement for Minecraft, which greatly improves frame rates and reduces micro-stutter.'], ['Iris Shaders', 26, '1.12.5+26.4.1-fabric', 'A modern shader pack loader for Minecraft intended to be compatible with existing OptiFine shader packs'], ['Entity Culling', 21, '1.12.3', 'Using async path-tracing to hide Block-/Entities that are not visible'], ['Cloth Config API', 11, '26.4.173+fabric', 'Configuration Library for Minecraft Mods'], ['FerriteCore', 13, '9.0.0-fabric', 'Memory usage optimizations'], ['Mod Menu', 28, '22.0.0-rc.3', 'Adds a mod menu to view the list of mods you have installed.'], ['Lithium', 19, 'mc26.4-0.27.1-fabric', 'No-compromises game logic optimization mod, useful for both single-player games and multi-player servers.'], ['ImmediatelyFast', 42, '1.18.0+26.4-fabric', 'Speed up immediate mode rendering in Minecraft']]
  const found = { deep: '0.8.15', build: '0.9.4', test: '0.9.4' }

  const until = () => {
    const end = new Date(Date.now() + 30 * 864e5)
    return day(-30, { day: 'numeric', month: 'long', ...(end.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
  }
  const isOn = (name) => (content.find((c) => c.name === name).on ? !asleep.has(name) : awake.has(name))
  const needing = (name) => (needs[name] ?? []).filter(isOn)
  const twinOf = (at) => {
    const first = st.worlds[at][1].replace(/ \(\d+\)$/, '')
    for (let n = 2; ; n++) if (!st.worlds.some(([, name]) => name === `${first} (${n})`)) return `${first} (${n})`
  }

  const button = (text, act, more = '') => `<span class="m-button ${more}" data-do="${act}">${text}</span>`
  const tile = (n, size) => `<i class="tile" data-n="${n}" data-size="${size}"></i>`
  const cap = (text) => `<div class="cap">${text}<span class="key close" data-do="shut">${icon('x')}</span></div>`
  const foot = (text, buttons) => `<div class="m-foot"><p>${text}</p>${buttons}</div>`

  const world = ([id, name, ago, mode, count, when], n) => `<div class="row m-world">${plate}${image(`i-${id}.webp`)}<div><b>${name}<small>${icon('user', 16)}Singleplayer</small></b><span>${ago}${on('world-tools') ? `<em><i></i>${st.job?.at === n && st.job.state === 'works' ? st.job.text : st.seeded === n ? 'Seed copied' : sizeOf(name)}</em>` : ''}${count && on('world-backups') ? `<em><i></i>${count} backup${count > 1 ? 's' : ''}${on('world-tools') ? '' : `, ${when}`}</em>` : ''}</span></div><span class="m-mode">${icon(mode[0] === 'C' ? 'blocks' : 'pickaxe', 16)}${mode}</span><span class="go">${icon('play')}Play</span><span class="dots" data-do="world:${n}">${icon('more')}</span></div>`
  const toml = () => {
    const name = st.file.toLowerCase().replace(/ /g, '-')
    const lines = [`# ${st.file}`, '[general]', 'enabled = true', 'language = "en_us"', '', '[look]', 'brightness = 12', 'animations = true', 'color = "amber"', '', '[limits]', 'perChunk = 3', 'range = 8']
    const paint = (line) => (line[0] === '#' ? `<i class="m-c">${line}</i>` : line[0] === '[' ? `<i class="m-h">${line}</i>` : line.replace(/^(\w+) = (.*)$/, (_, key, value) => `${key} = <i class="${value[0] === '"' ? 'm-s' : 'm-v'}">${value}</i>`))
    return `<div class="tools second m-path"><span class="ghost ball gear">${icon('house')}</span><b>Lantern Valley</b>${icon('right')}<b>config</b>${icon('right')}<b class="here">${name}.toml</b><span class="space"></span>${icon('search')}</div>
<div class="m-code">${plate}${lines.map((line, n) => `<div><s>${n + 1}</s>${paint(line)}</div>`).join('')}</div>`
  }
  const why = '<b>Warm Roofs</b> needs <b>Acorn Lib</b> 2.1.5 or later, but 2.1.4 is installed.'
  const proof = "- Mod 'Warm Roofs' (warm-roofs) 1.0.7 requires version 2.1.5 or later of 'Acorn Lib' (acorn-lib), but only the wrong version is present: 2.1.4!"
  const log = () => `${on('crash-reason') && st.crash === 'open' ? `<div class="m-card m-why">${plate}<div class="m-top"><i class="m-dot"></i><b>Why the game crashed here</b>${button('Show line 7', 'none')}${button('Update Acorn Lib', 'fix', 'prime')}</div><p>${why}</p></div>` : ''}
<div class="tools second">${field('Search logs')}<span class="pick m-pick">latest.log<span class="space"></span>${icon('down')}</span></div>
<div class="tools chosen m-logs"><span class="ghost small">Error</span><span class="ghost small">Warn</span><span class="ghost small">Info</span><span class="space"></span><span class="m-red">${icon('trash')}Delete</span><span>${icon('share')}Share</span><span>${icon('copy')}Copy</span><span>${icon('expand')}Expand</span></div>
<div class="m-log">${plate}${[['', '[20:41:07] [main/INFO]: Loading Minecraft 26.4.1 with Fabric Loader 0.20.1'], ['e', '[20:41:08] [main/ERROR]: Incompatible mods found!'], ['e', 'net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!'], ['e', 'A potential solution has been determined, this may resolve your problem:'], ['e in', "- Replace mod 'Acorn Lib' (acorn-lib) 2.1.4 with version 2.1.5 or later."], ['e', 'More details:'], ['e in line', proof], ['e in', 'at net.fabricmc.loader.impl.FormattedException.ofLocalized(FormattedException.java:51)'], ['e in', 'at net.fabricmc.loader.impl.FabricLoaderImpl.load(FabricLoaderImpl.java:191)'], ['e in', 'at net.fabricmc.loader.impl.launch.knot.Knot.init(Knot.java:138)']].map(([kind, text]) => `<p class="${kind.replace('line', on('crash-reason') && st.crash === 'open' ? 'struck' : '')}">${text}</p>`).join('')}</div>`
  const bringLine = () => `<div class="m-card m-shader" data-for="pack-order">${plate}${glyph(shaders[st.shader] ?? { sign: 'ban' }, 16)}<p>${shaders[st.shader] ? `Minecraft starts with <b>${shaders[st.shader].name}</b>` : 'Minecraft starts without a shader'}</p>${button(`Change${icon('down', 16)}`, 'shader')}</div>`

  const leaf = (name, inner) => `<div class="leaf" data-leaf="${name}">${inner}</div>`
  find('.main .page[data-page="instance"]').insertAdjacentHTML('beforeend', [
    leaf('packs', kindLine('Resource Packs', core.counts) + searchLine(`Search ${packs.length} resource packs...`, `<span class="pick m-order" data-do="tool:order" data-for="pack-order">${icon('downup')}<span>Pack order</span></span>`) + toolLine(['newer', 'faster']) + itemList(packs)),
    leaf('shaders', kindLine('Shaders', core.counts) + searchLine(`Search ${shaders.length} shaders...`) + toolLine(['newer', 'faster']) + '<div class="m-start"></div>' + itemList(shaders)),
    leaf('worlds', `<div class="tools second"><div class="tabs"><span>Servers</span><span class="now">Worlds</span></div><span class="space"></span><span class="ghost m-import" data-do="import">${icon('save')}Import world</span></div><div class="tools second">${field('Search 4 worlds...')}<span class="ghost ball">${icon('refresh')}</span></div><div class="m-worlds"></div>`),
    leaf('logs', ''),
    leaf('files', ''),
  ].join(''))
  find('.leaf[data-leaf="content"] .notice.done').insertAdjacentHTML('beforebegin', `<div class="m-card m-crash" hidden>${plate}<div class="m-top"><i class="m-dot"></i><b>Why the game just crashed</b>${button('Open the log', 'log')}<span class="quiet" data-do="crash:null">${icon('x', 16)}</span></div>
<div class="m-top"><p>${why}</p>${button('Update Acorn Lib', 'fix', 'prime')}</div><div class="m-proof"><small>Line 7 of latest.log</small>${proof.slice(2).replace('requires version 2.1.5 or later', '<mark>$&</mark>').replace(/2\.1\.4(?=!)/, '<mark>$&</mark>')}</div></div>
<div class="notice m-fixed" hidden>${plate}<i></i><p><b>Acorn Lib is updated to 2.1.5.</b> Start the game again to see if that was it.</p><span class="quiet" data-do="crash:null">${icon('x', 16)}</span></div>`)
  find('.story').insertAdjacentHTML('afterend', leaf('inside', `<div class="m-inside">${plate}<div class="m-in-top"><div class="m-in-head">${field('Search 43 projects...')}<div class="tabs"><span class="now">Mods<span class="many">41</span></span><span>Resource Packs<span class="many">2</span></span></div></div><p>This is version <b>16.1.0-alpha.2</b>, the newest one. It also has 1 file without a page on Modrinth.</p></div>${inside.map(([name, n, version, text]) => `<div class="m-in">${tile(n, 40)}<div><b>${name}</b><span>${text}</span></div><span>${version}</span></div>`).join('')}</div>`))
  const home = find('.main .page[data-page="home"]')
  const finder = home.querySelector('.finder')
  const finds = finder.innerHTML
  home.insertAdjacentHTML('beforeend', `<div class="m-cards">${instances.map(([id, name, version]) => `<div class="m-inst" data-inst="${id}" data-do="entry:${id}">${plate}${image(`i-${id}.webp`)}<b>${name}</b><span>${version}</span>${found[id] ? `<em>${tile(15, 20)}Sodium ${found[id]}</em>` : ''}</div>`).join('')}</div><div class="m-bin-line" hidden>${icon('trash')}<span></span><b data-do="bin-show">Show</b></div>`)

  const skyNames = { ready: 'Skyport 26.4.1', second: 'Skyport 2' }
  const skyPage = (kind) => {
    const copy = kind === 'ready'
    const list = copy ? sky.map((c) => ({ ...c, version: c.next ?? c.version, on: !!c.next, only: c.next ? '' : '26.3' })) : sky
    return `${head('sky', skyNames[kind] ?? 'Skyport', `Fabric ${copy ? '26.4.1' : '26.3'}`, '38 hours', kind ? 'Never played' : 'Last played 3 days ago')}${pills()}${kindLine('Mods', { Mods: sky.length })}${searchLine(`Search ${sky.length} mods...`)}${toolLine(copy ? ['newer', 'history'] : ['history'])}${itemList(list)}`
  }
  const winter = `${head('winter', 'Winter World', 'Forge 1.20.1', '41 hours', 'Last played 8 days ago')}${pills()}
<div class="m-pack">${plate}<div class="m-pack-top">${image('i-winter.webp')}<div><h2>Modpack content</h2><div class="counts">${icon('box')}<span>142 mods</span><i></i>${icon('brush')}<span>2 resource packs</span><i></i>${icon('glasses')}<span>1 shader</span></div></div><span class="pick">${icon('eye')}View content</span><span class="ghost ball gear">${icon('wrench')}</span></div><hr><div class="m-pack-low counts">${icon('lock')}<span>Provided by</span>${image('i-winter.webp')}<span>Frostpine</span><i></i><span class="m-now"></span><i></i>${icon('played')}<span class="m-ago"></span><span class="space"></span><span class="m-switch" data-do="switch">${icon('swap')}Switch version</span></div></div>
<h2 class="m-also">Additional content</h2>
${kindLine('Mods', { Mods: 3 })}${searchLine('Search 3 mods...')}${toolLine(['newer', 'faster', 'history'])}
<div class="notice m-keep" hidden>${plate}<i></i><p></p><span class="view" data-do="keep">Show</span><span class="quiet" data-do="kept:null">${icon('x', 16)}</span></div>
${itemList(sky.slice(3).map((c) => ({ ...c, version: c.version.replace('26.3', '1.20.1') })))}`
  const adds = `<div class="m-add-head"><span class="ghost ball gear" data-do="back">${icon('left', 24)}</span>${head('lantern', 'Lantern Valley', 'Fabric 26.4.1', '9 hours', 'Installing content')}</div>
<div class="tabs"><b>Mods</b><span>Resource Packs</span><span>Data Packs</span><span>Shaders</span></div>
${searchTools('Search mods...', 243)}
<div class="mods">${mods.map((m, n) => modCard(m, `<span class="add-to m-install"></span>`).replace('<div class="what">', `<span class="m-tick" data-do="pick:${n}">${icon('check', 16)}</span>$&`)).join('')}</div>
<div class="m-bar" data-for="several-at-once"></div>`

  const page = (name, inner) => `<div class="page" data-page="${name}" data-at="after">${inner}</div>`
  find('.main').insertAdjacentHTML('beforeend', page('add', adds) + page('sky', skyPage()) + page('winter', winter))
  const lockLine = (text) => `<div class="chips m-locked"><span class="chip">${plate}${icon('lock', 16)}${text}</span><em>${icon('unlock', 16)}Unlock</em></div>`
  find('.side .scroll').insertAdjacentHTML('beforeend', core.discoverSide().replace('data-page="discover"', 'data-page="add"').replace(/<h3>Game version[^]*?(?=<h3>Environment)/, `<h3 class="m-hide">Hide already installed<i class="flick"></i></h3><h3>Game version</h3>${lockLine('26.4.1')}<h3>Loader</h3>${lockLine('Fabric')}`))
  find('.over').insertAdjacentHTML('beforebegin', `<div class="m-menu" hidden></div><div class="m-toast" hidden>${plate}${icon('done')}<b>Lantern Valley is ready</b><span class="quiet" data-do="toast">${icon('x', 16)}</span><p>The main menu is open. It took 48 s.</p></div><div class="m-toast m-starts" hidden>${plate}${icon('info')}<b></b><p>Your usual account is back right after the start.</p><u><i></i></u>${button('Cancel', 'as-stop')}</div><div class="m-pop" hidden></div>`)
  for (const added of all('.page:is([data-page="add"], [data-page="sky"], [data-page="winter"])')) core.adopt(added)
  for (const name of ['packs', 'shaders']) core.adopt(find('.main .page[data-page="instance"]'), `.leaf[data-leaf="${name}"] .item > :not(.p)`)
  lineUp(box)

  const menu = find('.m-menu')
  const sheet = find('.win .sheet')
  const extra = spare.map(([name, tile, , version, size, by]) => ({ name, tile, by, on: true, size, version, build: `${name.toLowerCase()}-*.jar` }))
  const list = find('.leaf[data-leaf="content"] .items')
  const searches = find('.leaf[data-leaf="content"] .field')

  const windows = {
    size: () => {
      const nav = [['Display'], ['brush', 'Appearance', 1], ['bulb', 'Features'], ['toggles', 'Behavior'], ['globe', 'Language'], ['Account'], ['user', 'Profile'], ['chat', 'Social'], ['eye', 'Privacy'], ['Instance defaults'], ['shield', 'Sandboxing'], ['coffee', 'Java and memory']]
      const look = [['Dark', 'moon'], ['Light', 'sun'], ['OLED'], ['Sync with system']]
      const row = (name, text, end, more = '') => `<div class="m-row ${more}"><div><h3>${name}</h3><p>${text}</p></div>${end}</div>`
      return ['1144', `${cap('Settings')}<div class="m-two"><div class="m-nav">${nav.map(([sign, name, now]) => (name ? `<span class="${now ? 'now' : ''}">${icon(sign, 18)}${name}</span>` : `<small>${sign}</small>`)).join('')}</div><div class="m-set">
<h3>Color theme</h3><p>Select your preferred color theme across Modrinth.</p><div class="m-looks">${look.map(([name, sign], n) => `<div class="look-${n}"><span><i></i><u></u><u></u></span><b><s class="${n ? '' : 'now'}"></s>${name}${sign ? icon(sign, 16) : ''}</b></div>`).join('')}</div>
${row('Sync theme across devices', "Use this theme everywhere you're signed in. Turn this off to keep a separate theme on this device.", '<i class="flick"></i>')}<hr>
${on('app-size') ? row('Zoom', 'Adjust the size of the app interface. Changes are applied after 1s to avoid the UI jumping around.', `<div class="m-steps"><span data-do="zoom:-10">${icon('minus')}</span><b>${st.zoom}%</b><span data-do="zoom:10">${icon('plus')}</span></div>`, 'm-zoom') : ''}
${row('Advanced rendering', 'Enables advanced rendering such as blur effects that may cause performance issues without hardware-accelerated rendering.', '<i class="flick on"></i>')}
${row('System window frame', "Use your operating system's title bar and window controls. Requires an app restart.", '<i class="flick"></i>')}</div></div>`]
    },
    backups: () => ['704', `${cap('Backups of Hollow Creek')}<div class="m-intro">A backup comes back as a new world. Hollow Creek stays as it is.</div><div>${st.backups.map(([when, size, ago], n) => `<div class="m-line">${image('i-deep.webp')}<div><b>${when}</b><span>${size} MB</span></div>${button('Bring it back', `bring:${ago ?? 0}`)}<span class="m-bin" data-do="bin:${n}">${icon('trash', 18)}<em>Delete</em></span></div>`).join('')}</div>${foot(st.said, button('Back up now', 'backup', 'prime'))}`],
    faster: () => {
      const line = ([name, n, text], k) => `<div class="m-line m-tall" data-do="${st.added ? 'none' : `tick:${k}`}">${tick(st.ticks[k])}${tile(n, 28)}<div><b>${name}</b><span>${text}</span></div>${st.added > k && st.ticks[k] ? '<em class="m-good">Added</em>' : ''}</div>`
      const chosen = st.ticks.filter(Boolean).length
      const done = st.added >= 7
      return ['704', `${cap('Make this instance faster')}<div class="m-intro m-lead">Known speed mods, picked by us. You only see those that have a file for Fabric 26.4.1 and no known trouble with your mods.</div><div class="m-part"><b>Safe</b> and made for Fabric 26.4.1</div>${spare.map(line).join('')}<div class="m-risky"><div class="m-part"><b>With a risk</b></div>${line(['Entity Culling', 21, 'Skips what you cannot see. Can hide beacon beams and big moving parts.'], 5)}<div class="m-part"><b>In the game</b></div><div class="m-line m-cannot">${tick()}<span class="m-sign">${icon('monitor', 18)}</span><div><b>Fast video settings</b><span>The Modrinth App cannot change the settings of Minecraft 26.4.1 yet.</span></div></div></div>${foot(done ? `${chosen} mod${chosen > 1 ? 's' : ''} added.` : st.added ? 'Adding ...' : 'One click takes it back.', done ? button('Undo', 'unadd') + button('Close', 'shut') : button('Cancel', 'shut') + button(chosen ? `Add ${chosen} mod${chosen === 1 ? '' : 's'}` : 'Add mods', 'add-mods', `prime${chosen && !st.added ? '' : ' soft'}`))}`]
    },
    ready: () => {
      const row = (c, off) => `<div class="m-line m-ready">${glyph(c, 18)}<b>${c.name}${off ? '<i>Off</i>' : ''}</b><span>${c.version}</span>${off ? '<b></b>' : c.next === c.version ? '<span>Same version</span>' : `<b>${c.next ?? ''}</b>`}${c.next ? '<em class="m-good">Ready</em>' : '<em class="m-wait">Newest is for 26.3</em>'}</div>`
      const kite = sky.filter((c) => !c.next)
      const name = (line) => `<div class="m-line m-named">${image('i-sky.webp')}<div><b>Skyport 26.4.1</b><span>${line}</span></div></div>`
      if (st.copy === 'done') return ['1024', `${cap('Your copy on 26.4.1 is ready')}${name('5 mods moved to 26.4.1. 1 is off, because it has no version for it yet.')}${kite.map((c) => row(c, true)).join('')}${foot('Skyport is still on 26.3. Nothing in it was changed.<br>A world you open in the copy cannot go back to 26.3.', button('Close', 'shut') + button('Open the copy', 'open-copy', 'prime'))}`]
      if (st.copy) return ['1024', `${cap('Making your copy on 26.4.1')}${name('<span class="m-doing"></span>')}<div class="m-bar-line"><i></i></div>${foot('You can close this window, the copy goes on.<br>Nothing in Skyport is changed.', button('Close', 'shut'))}`]
      return ['1024', `${cap('Ready for a newer Minecraft?')}<div class="m-from"><b>From 26.3 to</b><span class="m-button">26.4.1${icon('down', 16)}</span><span class="space"></span><em class="m-good">5 ready</em><em class="m-wait">1 not yet</em><i></i></div>${kite.map((c) => row(c)).join('')}${sky.filter((c) => c.next).map((c) => row(c)).join('')}${foot('The mod that is not ready is turned off in the copy.<br>Skyport stays on 26.3, with all its worlds.', button('Open the version setting', 'none') + button('Make a copy on 26.4.1', 'copy', 'prime'))}`]
    },
    keep: () => {
      const files = [['Odd Compass', 'compass', 'config/odd-compass.toml', '6 lines differ'], ['Page Turner', 'book', 'config/page-turner.json', '4 lines differ'], ['Acorn Lib', 'library', 'config/acorn-lib.toml', '1 line differs']]
      const count = st.take.filter(Boolean).length
      return ['704', `${cap('Take your settings back?')}<div class="m-intro">The update to Frostpine 2.4.0 put its own files here. Yours were kept.</div>${files.map(([name, sign, path, lines], n) => `<div class="m-line">${`<span data-do="take:${n}">${tick(st.take[n])}</span>`}${glyph({ sign }, 18)}<div><b>${name}</b><span>${path}</span></div><p>${lines}${n === 2 ? '<br>The pack changed it too' : ''}</p>${button('Compare', 'none')}</div>`).join('')}${foot('', button('Keep the new ones', 'kept:null') + button(count ? `Take back ${count} file${count > 1 ? 's' : ''}` : 'Take back', 'kept:back', `prime${count ? '' : ' soft'}`))}`]
    },
    switch: () => {
      const versions = [['2.4.0'], ['2.3.1'], ['2.3.0'], ['2.2.0'], ['2.1.4', 1], ['2.1.3'], ['2.1.0'], ['2.0.2'], ['2.0.0'], ['1.9.6'], ['1.9.5']]
      const chip = (sign, name) => `<span class="m-chip">${glyph({ sign }, 13)}${name}</span>`
      return ['928 m-switching', `<div class="cap">${image('i-winter.webp')}<b>Switch modpack version</b><span class="key close" data-do="shut">${icon('x')}</span></div><div class="m-two"><div class="m-versions">${field('Search version...')}${versions.map(([name, beta], n) => `<span class="${n ? '' : 'now'}"><i class="${beta ? 'beta' : ''}">${beta ? 'B' : 'R'}</i>${name}${name === st.version ? '<em>Current</em>' : ''}</span>`).join('')}</div><div class="m-what"><div class="m-what-top"><b>2.4.0</b><em>Release</em><span class="space"></span>${new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(Date.now() - 2 * 864e5)}<p>${icon('file')}Changelog<i></i>Forge 1.20.1</p></div>
${on('pack-content') ? `<div class="m-changes"><h4>What this update changes<span class="space"></span><em class="m-good">3 new</em><em class="m-bad">2 gone</em><em>14 updated</em></h4><section><small class="m-good">New</small><div>${chip('globe', 'Kite Mail')}${chip('moon', 'Snow Globes')}${chip('grid', 'Window Boxes')}</div></section><section><small class="m-bad">Gone</small><div>${chip('carrot', 'Carrot Stew')}${chip('box', 'Crate Stacks')}</div></section><section><small>Updated</small>${[['library', 'Acorn Lib', '2.1.2 to 2.1.4'], ['compass', 'Odd Compass', '2.9.0 to 2.9.2'], ['book', 'Page Turner', '1.1.3 to 1.2.0']].map(([sign, name, text]) => `<p>${glyph({ sign }, 13)}<b>${name}</b><span>${text}</span></p>`).join('')}</section></div>` : ''}
<h3>Frostpine 2.4.0</h3><p class="m-note">Warmer houses, new mail by kite, and a lot of fixes.</p></div></div>${foot('', `<span class="ghost m-ghost" data-do="shut">${icon('x')}Cancel</span>` + button(`${icon('download')}Update to 2.4.0`, 'update-pack', 'prime'))}`]
    },
    export: () => {
      const rows = [['config', 1], ['logs', 0], ['mods', st.server ? 2 : 1], ['resourcepacks', st.server ? 0 : 1], ['saves', 0]]
      const box = (n) => (n === 2 ? `<span class="tick">${icon('minus', 16)}</span>` : tick(n))
      return ['736', `${cap('Export modpack')}<div class="m-export"><div class="m-half"><label>Modpack name</label><label>Version number</label><span class="m-input">Lantern Valley${icon('x', 16)}</span><span class="m-input">1.0.0${icon('x', 16)}</span></div><label>Description</label><span class="m-input m-area">Enter modpack description...</span>
${on('better-export') ? `<div class="m-who"><div class="tabs"><span class="${st.server ? '' : 'now'}" data-do="server:0">For players</span><span class="${st.server ? 'now' : ''}" data-do="server:1">For a server</span></div>${st.server ? '<p>This makes a modpack file, not a ready server</p>' : ''}</div>${st.server ? `<div class="m-out"><p>Left out: <b>2 mods only a player needs</b>, resource packs and shaders</p>${button('Show', 'none')}</div>` : ''}` : ''}
<div class="m-files"><div><span class="tick">${icon('minus', 16)}</span><b>Name</b><b>Size</b><b>Modified</b></div>${rows.map(([name, ticked]) => `<div>${box(ticked)}${icon(name === 'resourcepacks' ? 'brush' : 'folder')}<span>${name}</span><span>${day(8, { day: 'numeric', month: 'short', year: 'numeric' })}</span>${icon('right', 16)}</div>`).join('')}</div></div>${foot('', `<span class="ghost m-ghost" data-do="shut">${icon('x')}Cancel</span>` + button(`${icon('box')}Export`, 'shut', 'prime'))}`]
    },
    java: () => {
      const nav = [['Instance'], ['alert', 'General'], ['wrench', 'Installation'], ['bug', 'Troubleshooting'], ['Game'], ['shield', 'Sandboxing'], ['coffee', 'Java and memory', 1], ['frame', 'Window'], ['code', 'Launch hooks'], ['toggles', 'Syncing']]
      const bad = on('java-help') && st.java < 17
      return ['1080 m-java', `<div class="cap"><i>Winter World</i>${icon('right')}Settings<span class="key close" data-do="shut">${icon('x')}</span></div><div class="m-two"><div class="m-nav">${nav.map(([sign, name, now]) => (name ? `<span class="${now ? 'now' : ''}">${icon(sign, 18)}${name}</span>` : `<small>${sign}</small>`)).join('')}</div><div class="m-set">
<div class="m-row"><div><h3>Java and memory settings</h3><p>Using custom settings for this instance</p></div><span class="m-button">${icon('refresh', 18)}Reset to app defaults</span></div><hr>
<h3>Memory allocation</h3><div class="m-slide"><span>512 MB</span><div class="m-track"><i></i>${[2048, 4096, 6144, 8192].map(() => '<u></u>').join('')}<s></s></div><span>15.9 GB</span><b class="m-input"></b></div>
<div class="m-fits"><div><i class="m-dot wait"></i><b>6 to 8 GB</b> fits best: 145 mods, and this PC has 16 GB.<span class="space"></span>${button('Set 6 GB', 'memory')}</div></div>
<h3>Java installation</h3><p>Java 17 is recommended for the Minecraft version of this instance.</p><div class="m-box"><span class="m-input">C:\\Program Files\\Java\\${bad || st.java === 8 ? 'jre1.8' : 'jdk-17'}\\bin\\javaw.exe${icon('clip', 18)}</span><div>${bad ? `<em class="m-wait">${icon('warn', 16)}Minecraft 1.20.1 does not start with Java 8</em>` : `<em class="m-good">${icon('done', 16)}Valid</em>`}<span class="space"></span>${bad ? button('Use Java 17', 'java', 'prime') : ''}<span class="m-button">${icon('search', 18)}Detect</span></div></div>
<h3>Java arguments</h3><span class="m-input m-empty">Enter Java arguments...</span><h3>Environment variables</h3><span class="m-input m-empty">Enter environmental variables...</span></div></div>`]
    },
    needed: () => {
      const others = needing(st.ask)
      const one = others.length === 1
      return ['704', `${cap(`${others.length} mod${one ? ' needs' : 's need'} ${st.ask}`)}<div class="m-intro">If ${one ? 'it stays' : 'they stay'} on, the game may not start.</div><div>${others.map((name) => `<div class="m-line m-short">${glyph(content.find((c) => c.name === name), 18)}<div><b>${name}</b></div></div>`).join('')}</div>${foot('', button('Cancel', 'shut') + button(`Only ${st.ask}`, 'needed:only') + button(one ? 'Turn both off' : `Turn all ${others.length + 1} off`, 'needed:all', 'prime'))}`]
    },
    job: () => {
      const { at, name, state, text } = st.job
      const copies = at !== undefined
      return ['704', `${cap(copies ? `Duplicate ${name}` : 'Import world')}<div class="m-body"><div class="m-about">${copies ? image(`i-${st.worlds[at][0]}.webp`) : `<span class="m-sign">${icon('box', 18)}</span>`}<div><b>${copies ? name : 'castle-adventure.zip'}</b>${copies ? `<small>${sizeOf(name)}, 1.1 TB free on this disk</small>` : ''}</div></div><p>${copies ? `You get a second world, "${st.job.next}". ${name} stays as it is.` : 'It becomes a new world. Your other worlds stay as they are.'}</p></div>${foot(text, state === 'done' || !copies ? '' : button('Duplicate', 'twin-go', `prime${state === 'works' ? ' soft' : ''}`))}`]
    },
    delete: () => {
      const { name, version } = named[st.sel]
      const keeps = on('instance-bin') && st.keeps
      return ['500 m-danger', `${cap('Delete instance')}<div class="m-del"><div class="m-cover ${keeps ? '' : 'bad'}">${icon(keeps ? 'undo' : 'wrong', 24)}<div><b>${keeps ? 'You can undo this' : 'This action cannot be undone'}</b><p>${keeps ? 'The instance goes to the recycle bin with everything in it. You can put it back for 30 days.' : 'All data for your instance will be permanently deleted, including your worlds, configs, and all installed content.'}</p></div></div><div><b>Instance</b><div class="m-which">${image(`i-${st.sel}.webp`)}<div><b>${name}</b><small>${version}</small></div></div></div>${on('instance-bin') ? `<div class="m-keeps" data-do="keeps">${tick(st.keeps)}<div><b>Keep it in the recycle bin</b><small>${holds[st.sel].join(', ')} in all</small></div></div>` : ''}</div>${foot('', `<span class="ghost m-ghost" data-do="shut">${icon('x')}Cancel</span>` + button(`${icon('trash')}Delete instance`, 'bin-go', 'm-danger-key'))}`]
    },
    bin: () => {
      const all = st.asks === 'all'
      const row = (id) => {
        const asks = st.asks === id
        const { name, version } = named[id]
        return `<div class="m-line m-binned">${image(`i-${id}.webp`)}<div><b>${name}</b>${asks ? `<p>Delete it for good, with its ${holds[id][0].replace(/^1 /, '')}?</p>` : `<span>${version}, ${holds[id].join(', ')} in all</span><span>Deleted today, kept until ${until()}</span>`}</div>${asks ? button('Keep', 'bin-ask') + button('Delete for good', `bin-end:${id}`, 'm-danger-key') : button('Put back', `bin-back:${id}`) + `<span class="m-bin" data-do="bin-ask:${id}">${icon('trash', 18)}<em>Delete for good</em></span>`}</div>`
      }
      const said = all ? (st.bin.length > 1 ? `Delete all ${st.bin.length} instances for good, with their worlds?` : 'Delete this instance for good, with its worlds?') : st.binSaid
      return ['704', `${cap('Recycle bin')}${st.bin.length ? `<div>${st.bin.map(row).join('')}</div>` : '<div class="m-blank">The recycle bin is empty.</div>'}${st.bin.length || said ? foot(said, all ? button('Keep', 'bin-ask') + button('Delete all for good', 'bin-end:all', 'm-danger-key') : st.bin.length ? button('Empty recycle bin', 'bin-ask:all') : '') : ''}`]
    },
    second: () => {
      const { name } = named[st.from]
      const copy = `${name} 2`
      const keeps = on('instance-account')
      const notes = (...lines) => `<div class="m-notes">${lines.map((line) => `<p>${line}</p>`).join('')}</div>`
      const top = (line) => `<div class="m-about m-big">${image(`i-${st.from}.webp`)}<div><b>${copy}</b>${line ? `<span>${line}</span>` : ''}</div></div>`
      const updates = 'Later updates of the original do not come to the copy.'
      if (st.second === 'done') return ['704', `${cap('The copy is ready')}<div class="m-body">${top(keeps ? `It plays as ${called(st.who)}.` : '')}${notes(updates)}</div>${foot('', button('Close', 'shut') + button('Open it', 'second-open', 'prime'))}`]
      if (st.second) return ['704', `${cap('Making the copy')}<div class="m-body">${top(`Copying the files, <span class="m-percent">${st.going}%</span>`)}<div class="m-going"><i></i></div>${notes('You can close this window, the copy goes on. If the app closes, the unfinished copy is removed at the next start.', `“${name}” cannot start until then.`)}</div>${foot('', button('Stop', 'second-stop') + button('Close', 'shut'))}`]
      const sum = pieces.reduce((all, [, size], n) => all + (st.what[n] ? size : 0), 0)
      return ['704', `${cap(`Second copy of ${name}`)}<div class="m-body m-form"><div><b>Name</b><span class="m-input">${copy}</span></div>${keeps ? `<div><b>Plays as</b><span class="m-input" data-do="who">${called(st.who)}${icon('down', 16)}</span></div>` : notes('Switch on “Account per instance” in Modranth to choose the account of the copy.')}<div><b>What to copy</b><div class="m-list">${pieces.map(([what, size], n) => `<div data-do="what:${n}">${tick(st.what[n])}<span>${what}</span><small>${megabytes(size)}</small></div>`).join('')}</div></div>${notes(updates)}</div>${foot(`The copy takes ${megabytes(sum)}.`, button('Cancel', 'shut') + button('Make the copy', 'second-go', 'prime'))}`]
    },
    offline: () => {
      if (st.joined) return ['512', `${cap('Add offline account')}<div class="m-body"><p>${typed} is in your list now. Choose it there when you want to play with it.</p></div>${foot('', button('Close', 'shut'))}`]
      const taken = st.offline === typed && st.users.includes(typed)
      return ['512', `${cap('Add offline account')}<div class="m-body m-name"><b>Name</b><span class="m-input">${st.offline}<i></i></span><small class="${taken ? 'bad' : ''}">${taken ? 'This name is already in your list.' : '3 to 16 characters: letters (a to z), digits and _'}</small><p>For single player, LAN and servers that do not check accounts.</p><p>In single player you keep your inventory. Advancements, statistics and pets stay with the account you used before.</p><p>On servers and in LAN worlds you are a different player.</p></div>${foot('', button('Cancel', 'shut') + button('Add', 'offline-add', `prime${st.offline.length > 2 && !taken ? '' : ' soft'}`))}`]
    },
    order: () => ['704', `${cap('Pack order')}<div class="m-intro">Drag to sort. Where two packs change the same thing, the upper one wins.</div><div class="m-sort">${st.order.map((n, at) => `<div class="m-line m-grab" data-pack="${n}">${icon('grab')}<u>${at + 1}</u>${glyph(packs[n], 16)}<b>${packs[n].name}</b></div>`).join('')}</div><div class="m-line m-last"><u>${packs.length + 1}</u><span class="m-sign">${icon('box', 18)}</span><b>Minecraft's own look</b><small>Always last</small></div>${foot('Minecraft uses it from the next start.', button('Cancel', 'shut') + button('Save', 'save-order', 'prime'))}`],
  }

  const paint = () => {
    const [size, inner] = windows[st.win]()
    sheet.className = `sheet m-${size}`
    sheet.innerHTML = inner
    lineUp(sheet)
    drawJava()
    drawGoing()
  }
  const open = (name) => {
    shutMenu()
    st.win = name
    paint()
    core.setOpen('win')
    core.follow()
  }
  const shut = () => {
    core.setOpen(null)
    core.follow()
  }
  const drawGoing = () => {
    const bar = sheet.querySelector('.m-going i')
    if (!bar) return
    bar.style.width = `${st.going}%`
    sheet.querySelector('.m-percent').textContent = `${st.going}%`
  }
  const drawJava = () => {
    const track = sheet.querySelector('.m-track')
    if (!track) return
    const at = (mb) => `${((mb - LEAST) / (MOST - LEAST)) * 100}%`
    track.firstChild.style.width = track.lastChild.style.left = at(st.memory)
    track.querySelectorAll('u').forEach((u, n) => {
      u.style.left = at((n + 1) * 2048)
      u.classList.toggle('on', (n + 1) * 2048 <= st.memory)
    })
    sheet.querySelector('.m-slide .m-input').textContent = st.memory
    sheet.querySelector('.m-fits').classList.toggle('gone', !on('java-help') || st.memory >= 6144)
  }

  const openMenu = (part, entries, flat) => {
    menu.className = `m-menu${flat ? ' m-flat' : ''}`
    menu.style.width = ''
    menu.innerHTML = entries.map((e) => (e ? `<span class="${e[3] ?? ''}" data-do="${e[2] ?? 'menu'}">${icon(e[0], 18)}${e[1]}</span>` : '<hr>')).join('')
    menu.hidden = false
    const [x, y, w, h] = placeOf(part)
    const below = y + h / 2 + 27
    const high = menu.offsetHeight
    menu.classList.toggle('above', below + high > box.offsetHeight - 8)
    menu.style.left = `${flat ? Math.min(x + w / 2, box.offsetWidth - menu.offsetWidth - 8) : x + w / 2 + 20 - menu.offsetWidth}px`
    menu.style.top = `${Math.max(8, below + high > box.offsetHeight - 8 ? y + h / 2 - 27 - high : below)}px`
    st.menu = part
    core.follow()
    core.tell()
  }
  const levels = [[0, 'Any', 4065, 243], [1e3, '1,000+', 2145, 212], [1e4, '10,000+', 870, 148], [1e5, '100,000+', 328, 79], [1e6, '1 million+', 109, 33]]
  const hang = (part) => {
    menu.hidden = false
    const [x, y, w, h] = placeOf(part)
    const wide = menu.matches('.m-people')
    menu.style.width = wide ? `${w}px` : ''
    menu.style.left = `${wide ? x : x + w - menu.offsetWidth}px`
    menu.style.top = `${y + h + 8}px`
    st.menu = part
    core.follow()
  }
  const leastMenu = (part) => {
    menu.className = 'm-menu m-choice'
    menu.innerHTML = levels.map(([least, name]) => `<span class="${least === st.least ? 'm-at' : ''}" data-do="least:${least}">${name}${least === st.least ? icon('check') : ''}</span>`).join('')
    hang(part)
  }
  const asMenu = (part) => {
    menu.className = 'm-menu m-flat'
    menu.innerHTML = st.users.map((name) => `<span data-do="as:${name}">${icon('user')}Play as ${called(name)}</span>`).join('')
    hang(part)
  }
  const accountMenu = (part) => {
    menu.className = 'm-menu m-people'
    menu.innerHTML = `${st.users.map((name) => `<span data-do="user:${name}">${face(name)}${name}${name === typed ? '<em>Offline</em>' : ''}${name === st.user ? icon('check') : ''}</span>`).join('')}<hr><span data-do="menu">${icon('plus')}Add account</span>${on('offline-accounts') ? `<span data-do="offline">${icon('adduser2')}Add offline account</span>` : ''}`
    hang(part)
  }
  const secondLine = (id) => (on('second-copy') ? [['copyuser', 'Second copy for another account', `second:${id}`]] : [])
  const instanceMenu = (part, id) => openMenu(part, [['play', 'Play', 'menu', 'm-good'], ['star', 'Add to favorites'], null, ['folder', 'Open folder'], ['write', 'Edit icon'], ['copy', 'Duplicate'], ...secondLine(id), ['external', 'Create shortcut'], ['settings', 'Settings'], ['hide', 'Hide from library'], null, ['trash', 'Delete', `delete:${id}`]], part.matches('.m-inst'))
  const pageMenu = (part) => {
    const id = { sky: 'sky', winter: 'winter' }[core.page()] ?? 'lantern'
    openMenu(part, [['folder', 'Open folder'], ['write', 'Edit icon'], ['copy', 'Duplicate'], ...secondLine(id), ['box', 'Export modpack', core.page() === 'instance' ? 'export' : 'menu'], ['external', 'Create shortcut']])
  }
  const drawLeast = () => {
    const [, name, ...pages] = levels.find(([least]) => least === st.least)
    ;['discover', 'add'].forEach((at, n) => {
      const page = find(`.main .page[data-page="${at}"]`)
      const opener = page.querySelector('.least')
      opener.classList.toggle('m-on', st.least > 0)
      opener.querySelector('b').textContent = name
      page.querySelector('.total').textContent = pages[n]
      for (const mod of page.querySelectorAll('.mod:not(.old)')) {
        const gone = Number(mod.dataset.count) < st.least
        if (mod.hidden && !gone && !core.still.matches) mod.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
        mod.hidden = gone
      }
    })
  }
  const shutMenu = () => {
    menu.hidden = true
    st.menu = null
  }
  const worldMenu = (n) => openMenu(all('.m-world .dots')[n], [['write', 'Edit'], ['folder', 'Open folder'], ['external', 'Create shortcut'], ...(on('world-tools') ? [['seed', 'Copy seed', `seed:${n}`], ['copy', 'Duplicate', `twin:${n}`]] : []), null, ...(on('world-backups') ? [['archive', 'Back up now', `backup:${n}`], ['history', 'Show backups', n || !st.worlds[n][4] ? 'menu' : 'backups'], null] : []), ['trash', 'Delete', 'menu', 'm-bad']])
  const rowMenu = (part) => {
    st.file = part.closest('.item').querySelector('.what-mod b').textContent
    const here = core.page() === 'instance' && leaves.instance === 'content'
    openMenu(part, [...(on('mod-settings') && here ? [['file', 'Open settings file', 'config']] : []), ['folder', 'Show file'], ['clip', 'Copy link'], null, ['lock', 'Freeze version']])
  }

  const shows = (work) => {
    const going = all('.m-crash, .m-fixed, .m-keep').filter((e) => e.offsetWidth)
    core.change(() => {
      if (!core.still.matches) core.leave(going)
      work()
      return core.draw()
    })
  }
  const parts = { play: find('.main .page[data-page="instance"] .play'), when: find('.main .page[data-page="instance"] .when'), state: find('.bar .state') }
  const stock = Object.fromEntries(Object.entries(parts).map(([name, e]) => [name, e.innerHTML]))
  const put = (e, html) => {
    if (e.dataset.html === html) return
    e.dataset.html = html
    e.innerHTML = html
    lineUp(e)
  }
  const drawGame = () => {
    const left = st.game
    const runs = left !== null
    put(parts.play, runs ? `${icon('stop')}Stop` : st.as ? 'Starting...' : stock.play)
    parts.play.parentElement.classList.toggle('m-busy', runs || !!st.as)
    parts.play.classList.toggle('m-soon', !!st.as)
    find('.m-starts').hidden = !st.as
    find('.m-starts b').textContent = `Lantern Valley starts as ${called(st.as)}`
    parts.play.classList.toggle('m-stop', runs)
    parts.state.classList.toggle('m-runs', runs)
    put(parts.state, runs ? `<i></i><b>Lantern Valley</b>${icon('stop', 18)}${icon('terminal', 18)}` : stock.state)
    const loads = runs && left >= 0 && on('game-ready')
    put(parts.when, loads ? `<svg class="m-ring" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5"/><circle cx="8" cy="8" r="6.5" pathLength="100"/></svg><b></b>` : stock.when)
    if (!loads) return
    parts.when.querySelector('b').textContent = left > 9 ? `Loading, about ${left} s left` : 'Loading, a few seconds left'
    parts.when.querySelector('circle + circle').style.strokeDasharray = `${100 - left * 2} 100`
  }
  const start = () => {
    st.game = 40
    find('.m-toast').hidden = true
    drawGame()
    ;[30, 20, 10, 3].forEach((left, n) => later(() => {
      st.game = left
      drawGame()
    }, 420 * (n + 1)))
    later(() => {
      st.game = -1
      drawGame()
      find('.m-toast').hidden = !on('game-ready')
      if (st.scene) core.follow()
    }, 2150)
  }

  const barLine = () => {
    const bar = find('.m-bar')
    const chosen = [...st.picks]
    bar.classList.toggle('on', on('several-at-once') && (chosen.length > 0 || st.putting !== null))
    const faces = (from) => `<span class="m-faces">${from.map((n) => image(`${mods[n][0]}.webp`)).join('')}</span>`
    if (st.putting === 'done') bar.innerHTML = `${plate}<b>${st.putAll} projects installed.</b><span class="space"></span><span data-do="put:end">Close</span>`
    else if (st.putting !== null) bar.innerHTML = `${plate}${faces(st.put.slice(st.putting))}<b>Installing ${mods[st.put[st.putting]][1]}, ${st.putting + 1} of ${st.putAll} ...</b><span class="space"></span><span data-do="put:end">Stop</span>`
    else if (chosen.length) bar.innerHTML = `${plate}${faces(chosen)}<b>${chosen.length} project${chosen.length > 1 ? 's' : ''} selected</b><hr><span data-do="put:clear">Clear</span><span class="space"></span>${button(`${icon('plus', 18)}Install ${chosen.length} project${chosen.length > 1 ? 's' : ''}`, 'install', 'prime')}`
    find('.main .page[data-page="add"]').querySelectorAll('.mod').forEach((mod, n) => {
      const at = st.put?.indexOf(n) ?? -1
      const done = at >= 0 && (st.putting === 'done' || at < st.putting)
      const busy = at >= 0 && at === st.putting
      mod.classList.toggle('m-picked', st.picks.has(n) || (at >= 0 && !done && st.putting !== null))
      mod.classList.toggle('m-has', done)
      put(mod.querySelector('.m-install'), done ? `${icon('check')}Installed` : `${busy ? '<i class="m-spin"></i>Installing...' : `${icon('plus')}Install`}<u>${icon('dots', 18)}</u>`)
    })
  }

  const typeIn = (word) => {
    for (let n = 1; n <= word.length; n++) later(() => {
      st.typed = word.slice(0, n)
      drawFind()
    }, 260 + n * 80)
    later(() => {
      st.found = true
      drawFind()
    }, 300 + word.length * 80 + 160)
  }
  const drawFind = () => {
    const typing = st.typed !== '' || st.looks
    finder.classList.toggle('m-types', !!typing)
    put(finder, typing ? `${plate}${icon('search')}<b>${st.typed}</b><i></i><span class="space"></span>${icon('x', 16)}` : finds.replace('Search 6', `Search ${instances.length - st.gone.length}`))
    home.classList.toggle('m-low', !!st.looks)
    home.classList.toggle('m-lower', !!st.low)
    for (const e of all('[data-inst]')) e.classList.toggle('m-gone', st.gone.includes(e.dataset.inst))
    const line = find('.m-bin-line')
    line.hidden = !on('instance-bin') || !st.bin.length
    line.querySelector('span').textContent = `${st.bin.length} deleted instance${st.bin.length === 1 ? '' : 's'} in the recycle bin`
    home.classList.toggle('m-found', !!st.found)
  }

  const reset = () => {
    const { version, least } = st
    st = Object.assign(fresh(), { version, least })
    shutMenu()
    find('.m-toast').hidden = true
    list.querySelectorAll('.m-extra').forEach((e) => e.remove())
    countMods()
    if (box.style.getPropertyValue('--zoom')) zoom(100)
  }
  const countMods = () => {
    const count = content.length + list.querySelectorAll('.m-extra').length
    searches.lastChild.data = `Search ${count} mods...`
    for (const e of all('.page[data-page="instance"] .tabs [data-leaf="content"] .count')) e.textContent = count
  }
  const zoom = (next) => {
    st.zoom = Math.max(80, Math.min(140, next))
    if (!core.still.matches) core.fadeFrom(160)
    if (st.zoom === 100) box.style.removeProperty('--zoom')
    else box.style.setProperty('--zoom', st.zoom / 100)
    core.forget()
  }

  const acts = {
    leaf: (name) => {
      shutMenu()
      if (name === 'logs') st.crash ??= 'open'
      core.turnLeaf(name)
      core.follow()
    },
    settings: () => open('size'),
    gear: () => open('java'),
    more: (_, part) => pageMenu(part),
    entry: (id, part) => (st.menu === part ? shutMenu() : instanceMenu(part, id)),
    add: () => core.show('add'),
    back: () => core.show('instance'),
    row: (_, part) => rowMenu(part),
    shut,
    tool: (name) => {
      const window = { faster: 'faster', newer: 'ready', order: 'order' }[name]
      if (!window) hint(name)
      else if (name !== 'faster' || core.page() === 'instance') open(window)
    },
    config: () => {
      shutMenu()
      core.turnLeaf('files')
      core.follow()
    },
    world: (n) => worldMenu(Number(n)),
    backups: () => {
      st.said = ''
      open('backups')
    },
    backup: (n) => {
      shutMenu()
      const at = Number(n ?? 0)
      const line = st.worlds[at]
      const [, , , , count = 0] = line
      st.worlds[at] = [...line.slice(0, 4), count + 1, count ? 'last one today' : 'today']
      if (!at) st.backups = [['Just now', 412], ...st.backups]
      st.said = 'The backup is done.'
      if (st.win) paint()
      core.draw()
    },
    bin: (n) => {
      st.backups.splice(Number(n), 1)
      st.said = 'The backup is deleted.'
      paint()
    },
    bring: (ago) => {
      const name = `${day(Number(ago), { day: 'numeric', month: 'short' })}, Hollow Creek`
      if (!st.worlds.some(([, n]) => n === name)) st.worlds.splice(1, 0, ['deep', name, 'Just now', 'Survival mode'])
      st.said = `It is back as "${name}".`
      paint()
      core.draw()
    },
    export: () => open('export'),
    server: (n) => {
      st.server = n === '1'
      paint()
    },
    log: () => {
      core.turnLeaf('logs')
      core.follow()
    },
    fix: () => {
      patched.add('Acorn Lib')
      if (leaves.instance !== 'content') core.turnLeaf('content')
      shows(() => {
        st.crash = 'done'
        core.refill()
      })
    },
    crash: () => shows(() => (st.crash = null)),
    tick: (n) => {
      st.ticks[n] = st.ticks[n] ? 0 : 1
      paint()
    },
    'add-mods': () => {
      if (!st.ticks.some(Boolean)) return
      for (let n = 1; n <= 7; n++) later(() => {
        st.added = n
        paint()
        if (n < 7) return
        for (const c of extra.filter((_, k) => st.ticks[k])) {
          const rows = [...list.querySelectorAll('.item:not(.labels)')]
          const at = rows.find((row) => row.querySelector('.what-mod b').textContent.localeCompare(c.name) > 0)
          const html = item(c).replace('class="item', 'class="item m-extra')
          if (at) at.insertAdjacentHTML('beforebegin', html)
          else rows.at(-1).insertAdjacentHTML('afterend', html)
        }
        lineUp(list)
        core.adopt(find('.main .page[data-page="instance"]'), '.m-extra > :not(.p)')
        countMods()
        core.tell()
      }, n * 110)
    },
    unadd: () => {
      list.querySelectorAll('.m-extra').forEach((e) => e.remove())
      countMods()
      st.added = null
      paint()
    },
    copy: () => {
      const says = ['Getting Minecraft 26.4.1 ...', 'Copying the files, 2,670 of 3,204', 'Moving the mods, 3 of 5', 'Turning off what is not ready ...']
      st.copy = 'runs'
      paint()
      const tell = (n) => {
        if (st.win !== 'ready') return
        sheet.querySelector('.m-doing').textContent = says[n]
        sheet.querySelector('.m-bar-line i').style.width = `${[14, 46, 78, 96][n]}%`
      }
      sheet.offsetHeight
      tell(0)
      for (const n of [1, 2, 3]) later(() => tell(n), n * 190)
      later(() => {
        st.copy = 'done'
        if (st.win === 'ready') paint()
        core.tell()
      }, 800)
    },
    'open-copy': (kind = 'ready') => {
      if (!core.still.matches) core.fadeFrom(240)
      core.setOpen(null)
      drawSky(kind)
      core.forget()
      core.follow()
    },
    switch: () => open('switch'),
    'update-pack': () => {
      core.setOpen(null)
      shows(() => {
        st.version = '2.4.0'
        st.kept = 'new'
      })
      core.follow()
    },
    keep: () => (st.kept === 'back' ? shows(() => (st.kept = 'new')) : open('keep')),
    take: (n) => {
      st.take[n] = st.take[n] ? 0 : 1
      paint()
    },
    kept: (next) => {
      if (next === 'back' && !st.take.some(Boolean)) return
      core.setOpen(null)
      shows(() => (st.kept = next === 'null' ? null : next))
      core.follow()
    },
    memory: () => {
      st.memory = 6144
      drawJava()
    },
    java: () => {
      st.java = 17
      paint()
    },
    'save-order': () => {
      core.setOpen(null)
      st.sorted = true
      core.draw()
      later(() => {
        st.sorted = false
        core.draw()
      }, 1800)
      core.follow()
    },
    shader: (_, part) => {
      openMenu(part, [['ban', 'No shader', 'use:-1', st.shader < 0 ? 'now' : ''], ...shaders.map(({ sign, name }, n) => [sign, name, `use:${n}`, st.shader === n ? 'now' : ''])])
    },
    use: (n) => {
      shutMenu()
      st.shader = Number(n)
      core.draw()
    },
    play: () => {
      if (st.as) return
      if (st.game === null) return start()
      core.calmDown()
      st.game = null
      find('.m-toast').hidden = true
      drawGame()
    },
    toast: () => (find('.m-toast').hidden = true),
    pick: (n) => {
      if (!st.picks.delete(Number(n))) st.picks.add(Number(n))
      barLine()
      core.tell()
    },
    install: () => {
      st.put = [...st.picks]
      st.putAll = st.put.length
      st.picks = new Set()
      st.put.concat('done').forEach((_, n, whole) => later(() => {
        st.putting = n === whole.length - 1 ? 'done' : n
        barLine()
        core.tell()
      }, n * 430))
    },
    put: () => {
      core.calmDown()
      st.picks.clear()
      if (st.putting !== 'done') st.put = st.put?.slice(0, st.putting ?? 0)
      st.putting = null
      barLine()
    },
    least: (next, part) => {
      if (next === undefined) {
        if (st.menu === part) return shutMenu()
        if (core.page() === 'discover') st.scene = 'downloads-filter'
        return leastMenu(part)
      }
      shutMenu()
      const least = Number(next)
      if (least === st.least) return
      const going = all('.page[data-at="now"] .mod:not(.old)').filter((mod) => mod.offsetWidth && Number(mod.dataset.count) < least)
      core.change(() => {
        if (!core.still.matches) core.leave(going)
        st.least = least
        return core.draw()
      })
      core.follow()
      hint(least ? 'least' : 'any')
    },
    find: () => {
      if (st.looks) {
        core.calmDown()
        return shows(() => Object.assign(st, { looks: false, found: false, typed: '' }))
      }
      if (!on('find-by-mod')) return
      st.scene ??= 'find-by-mod'
      shows(() => (st.looks = true))
      typeIn('sodium')
    },
    flick: (_, part) => {
      const row = part.closest('.item')
      const name = row.querySelector('.what-mod b').textContent
      if (!list.contains(row) || !content.some((c) => c.name === name)) return row.classList.toggle('dim')
      const isNow = isOn(name)
      if (isNow && on('needed-mods') && needing(name).length) {
        st.ask = name
        return open('needed')
      }
      turnMods([name], !isNow)
    },
    needed: (how) => {
      core.setOpen(null)
      turnMods(how === 'all' ? [st.ask, ...needing(st.ask)] : [st.ask], false)
      core.follow()
    },
    seed: (n) => {
      st.seeded = Number(n)
      core.draw()
      hint('seed')
      later(() => {
        st.seeded = null
        core.draw()
      }, 2400)
    },
    twin: (n) => {
      if (st.job?.state !== 'works') st.job = { at: Number(n), name: st.worlds[n][1], next: twinOf(n), state: 'ready', text: '' }
      open('job')
    },
    'twin-go': () => st.job.state === 'ready' && runJob(['Starting...', 'Copying, 24%', 'Copying, 61%', 'Copying, 93%'], ({ at, next }) => {
      const [id, , ago, mode] = st.worlds[at]
      st.worlds.splice(at + 1, 0, [id, next, ago, mode])
      return next
    }),
    import: () => {
      if (st.job?.state === 'works') return open('job')
      st.job = { state: 'works', text: '' }
      open('job')
      runJob(['Checking the file, 46%', 'Unpacking, 18%', 'Unpacking, 57%', 'Unpacking, 94%'], () => {
        const name = 'Castle Adventure'
        if (!st.worlds.some(([, known]) => known === name)) st.worlds.push(['test', name, '10 weeks ago', 'Survival mode'])
        return name
      })
    },
    delete: (id) => {
      Object.assign(st, { sel: id, keeps: true })
      open('delete')
    },
    keeps: () => {
      st.keeps = !st.keeps
      paint()
    },
    'bin-go': () => {
      const { sel, keeps } = st
      core.setOpen(null)
      shows(() => {
        st.gone.push(sel)
        if (!on('instance-bin') || !keeps) return
        st.bin.unshift(sel)
        st.low = true
        st.pop = { title: `${named[sel].name} is in the recycle bin`, text: `You can put it back until ${until()}. It takes up ${holds[sel][1]} until then.`, key: 'Undo', act: `bin-back:${sel}` }
      })
      core.follow()
    },
    'bin-show': () => {
      Object.assign(st, { pop: null, asks: null, binSaid: '' })
      core.draw()
      open('bin')
    },
    'bin-back': (id) => {
      shows(() => {
        st.bin = st.bin.filter((one) => one !== id)
        st.gone = st.gone.filter((one) => one !== id)
        st.asks = null
        st.binSaid = `${named[id].name} is back`
        st.pop = { title: st.binSaid, text: 'With its worlds, mods and settings. Its playtime starts at zero.', key: 'Open', act: 'pop' }
      })
      if (st.win) paint()
    },
    'bin-ask': (id) => {
      st.asks = id ?? null
      paint()
    },
    'bin-end': (id) => {
      st.bin = st.bin.filter((one) => id !== 'all' && one !== id)
      st.asks = null
      st.binSaid = 'It is deleted for good.'
      paint()
      core.draw()
    },
    pop: () => {
      st.pop = null
      core.draw()
    },
    second: (id) => {
      if (st.second !== 'runs') Object.assign(st, { from: id, second: null, going: 0, what: [1, 0, 0, 0, 0], who: st.users.find((name) => name !== (st.own[id] ?? st.user) && name !== typed) })
      open('second')
    },
    who: () => {
      st.who = st.users[(st.users.indexOf(st.who) + 1) % st.users.length]
      paint()
    },
    what: (n) => {
      if (n === '0') return
      st.what[n] = st.what[n] ? 0 : 1
      paint()
    },
    'second-go': () => {
      st.second = 'runs'
      paint()
      core.follow()
      ;[18, 47, 76, 98].forEach((going, n) => later(() => {
        st.going = going
        drawGoing()
      }, 40 + n * 200))
      later(() => {
        st.second = 'done'
        if (st.win === 'second') paint()
        else {
          st.pop = { title: `“${named[st.from].name} 2” is ready`, text: on('instance-account') ? `It plays as ${called(st.who)}.` : 'Later updates of the original do not come to the copy.', key: 'Open it', act: 'second-open' }
          core.draw()
        }
        core.tell()
      }, 900)
    },
    'second-stop': () => {
      core.calmDown()
      st.second = null
      shut()
    },
    'second-open': () => {
      if (st.from !== 'sky' || core.page() !== 'sky') {
        st.pop = null
        core.setOpen(null)
        core.draw()
        return hint('second')
      }
      st.pop = null
      acts['open-copy']('second')
    },
    as: (name, part) => {
      if (!name) return st.menu === part ? shutMenu() : asMenu(part)
      shutMenu()
      if (core.page() !== 'instance') return hint('as')
      if (name === st.user) return start()
      st.as = name
      drawGame()
      core.follow()
      later(() => {
        st.as = null
        start()
        core.follow()
      }, 1500)
    },
    'as-stop': () => {
      core.calmDown()
      st.as = null
      drawGame()
    },
    account: (_, part) => (st.menu === part ? shutMenu() : accountMenu(part)),
    user: (name) => {
      st.user = name
      drawPeople()
    },
    offline: () => {
      Object.assign(st, { offline: '', joined: false })
      open('offline')
      for (let n = 1; n <= typed.length; n++) later(() => {
        st.offline = typed.slice(0, n)
        if (st.win === 'offline') paint()
        if (n === typed.length) core.tell()
      }, 240 + n * 60)
    },
    'offline-add': () => {
      if (st.offline.length < 3 || st.users.includes(st.offline)) return
      st.users = [...st.users, st.offline].sort()
      st.joined = true
      paint()
    },
    zoom: (by) => {
      zoom(st.zoom + Number(by))
      paint()
    },
  }

  const turnMods = (names, isNow) => {
    for (const name of names) {
      const stock = content.find((c) => c.name === name).on
      if (stock) asleep[isNow ? 'delete' : 'add'](name)
      else awake[isNow ? 'add' : 'delete'](name)
    }
    core.change(() => {
      core.refill()
      return core.draw()
    })
  }
  const runJob = (says, ends) => {
    const say = (text, state = 'works') => {
      Object.assign(st.job, { text, state })
      if (st.win === 'job') paint()
      core.draw()
    }
    says.forEach((text, n) => (n ? later(() => say(text), n * 200) : say(text)))
    later(() => {
      say(`Done. "${ends(st.job)}" is in your worlds.`, 'done')
      core.tell()
    }, says.length * 200)
  }
  const drawPeople = () => {
    for (const e of all('.account')) {
      e.querySelector('b').textContent = st.user
      e.querySelector('img').className = `m-${st.user}`
    }
    for (const e of all('[data-own]')) {
      const name = e.dataset.own === 'sky' && st.isCopy === 'second' ? st.who : st.own[e.dataset.own]
      put(e, name ? `${icon('user', 14)}${name}` : '')
    }
  }

  const drawSky = (copy) => {
    if (st.isCopy === copy) return
    st.isCopy = copy
    const at = find('.main .page[data-page="sky"]')
    at.innerHTML = skyPage(copy)
    find('.crumbs [data-page="sky"] b').textContent = skyNames[copy] ?? 'Skyport'
    lineUp(at)
    drawPeople()
    core.adopt(at, core.inMain)
  }

  const draw = () => {
    const crash = on('crash-reason') ? st.crash : null
    find('.m-crash').hidden = crash !== 'open'
    find('.m-fixed').hidden = crash !== 'done'
    put(find('.m-worlds'), st.worlds.map(world).join(''))
    put(find('.leaf[data-leaf="logs"]'), leaves.instance === 'logs' ? log() : '')
    put(find('.leaf[data-leaf="files"]'), leaves.instance === 'files' ? toml() : '')
    put(find('.m-start'), on('pack-order') ? bringLine() : '')
    put(find('.m-order'), st.sorted ? `${icon('check')}<span>Saved</span>` : `${icon('downup')}<span>Pack order</span>`)
    const keep = find('.m-keep')
    keep.hidden = !on('keep-settings') || !st.kept
    keep.classList.toggle('done', st.kept === 'back')
    if (st.kept) {
      const count = st.take.filter(Boolean).length
      put(keep.querySelector('p'), st.kept === 'back' ? `<b>${count} settings file${count > 1 ? 's' : ''}</b> ${count > 1 ? 'are' : 'is'} yours again.` : 'The update to 2.4.0 replaced <b>3 settings files</b> you had changed.')
      put(keep.querySelector('.view'), st.kept === 'back' ? 'Undo' : 'Show')
    }
    find('.m-now').textContent = st.version
    find('.m-ago').textContent = st.version === '2.4.0' ? 'Updated just now' : 'Updated 5 weeks ago'
    for (const tool of all('.tool')) tool.classList.toggle('wide', tool.dataset.for === st.scene && !st.win)
    find('.leaf[data-leaf="worlds"] .field').lastChild.data = `Search ${st.worlds.length} worlds...`
    const pop = find('.m-pop')
    pop.hidden = !st.pop
    if (st.pop) put(pop, `${icon('done', 24)}<b>${st.pop.title}</b><span>${icon('copy', 16)}</span><span data-do="pop">${icon('x', 16)}</span><p>${st.pop.text}</p>${button(st.pop.key, st.pop.act)}`)
    drawPeople()
    drawGame()
    barLine()
    drawFind()
    drawLeast()
  }

  const calm = () => {
    const clean = () => {
      if (st.isCopy) drawSky(undefined)
      if (asleep.size) {
        asleep.clear()
        core.refill()
      }
      reset()
      draw()
    }
    if (st.crash || st.kept || st.looks || st.low || st.gone.length) core.change(clean)
    else clean()
  }

  const ready = (name, isOn) => {
    st.scene = isOn ? name : null
    if (name === 'crash-reason') {
      patched.delete('Acorn Lib')
      core.refill(isOn)
      st.crash = isOn ? 'open' : null
    }
    if (name === 'keep-settings' && isOn) Object.assign(st, { version: '2.4.0', kept: 'new' })
    if (name === 'find-by-mod') st.looks = isOn
    if (name === 'instance-bin') st.low = isOn
    if (name === 'downloads-filter') st.least = 0
  }
  const turn = (name, isOn) => {
    if (!isOn) {
      if (name === 'pack-content' && leaves.project === 'inside') core.turnLeaf('story')
      return core.follow()
    }
    ;({
      'app-size': () => open('size'),
      'mod-settings': () => later(() => rowMenu(list.querySelector('.row-dots')), 60),
      'world-backups': () => later(() => worldMenu(0), 320),
      'find-by-mod': () => typeIn('sodium'),
      'better-export': () => open('export'),
      'java-help': () => open('java'),
      'game-ready': () => later(start, 250),
      'needed-mods': () => later(() => {
        st.ask = 'Acorn Lib'
        open('needed')
        core.tell()
      }, 260),
      'world-tools': () => later(() => worldMenu(0), 320),
      'instance-bin': () => later(() => {
        acts.delete('test')
        core.tell()
      }, 420),
      'second-copy': () => later(() => pageMenu(find('.page[data-page="sky"] .head [data-do="more"]')), 200),
      'offline-accounts': () => later(() => {
        accountMenu(find('.side .page[data-page="home"] .account'))
        core.tell()
      }, 120),
      'several-at-once': () => [0, 1, 2].forEach((n) => later(() => acts.pick(n), 160 + n * 170)),
    })[name]?.()
    core.follow()
  }

  const next = () => ({
    'app-size': () => st.win === 'size' && (st.zoom < 120 ? ['Bigger', '[data-do="zoom:10"]'] : ['Close', '.win .close']),
    'mod-settings': () => st.menu && ['Open settings file', '.m-menu [data-do="config"]'],
    'world-backups': () => (st.win ? (st.said ? ['Close', '.win .close'] : ['Bring it back', '[data-do="bring:4"]']) : !st.said && ['Show backups', '.m-menu [data-do="backups"]', () => acts.backups()]),
    'pack-ready': () => (st.win ? (st.copy === 'done' ? ['Open the copy', '[data-do="open-copy"]'] : st.copy ? null : ['Make a copy', '[data-do="copy"]']) : !st.isCopy && ['Show the window', '.page[data-page="sky"] [data-do="tool:newer"]']),
    'keep-settings': () => (st.win ? ['Take back 2 files', '[data-do="kept:back"]'] : st.kept === 'new' && ['Show', '.m-keep .view']),
    'better-export': () => st.win && !st.server && ['For a server', '[data-do="server:1"]'],
    'crash-reason': () => st.crash === 'open' && ['Update Acorn Lib', `${leaves.instance === 'logs' ? '.m-why' : '.m-crash'} [data-do="fix"]`],
    'make-faster': () => (st.win ? (st.added === null ? ['Add 5 mods', '[data-do="add-mods"]'] : st.added >= 7 && ['Close', '.m-foot [data-do="shut"]']) : !list.querySelector('.m-extra') && ['Make it faster', '.leaf.now [data-do="tool:faster"]']),
    'java-help': () => st.win && (st.memory < 6144 ? ['Set 6 GB', '[data-do="memory"]'] : st.java < 17 && ['Use Java 17', '[data-do="java"]']),
    'pack-order': () => (st.win ? ['Save', '[data-do="save-order"]'] : !st.sorted && ['Pack order', '.m-order']),
    'downloads-filter': () => (st.menu ? ['10,000+', '.m-choice [data-do="least:10000"]'] : !st.least && ['Choose how many', '.page[data-at="now"] .least']),
    'needed-mods': () => st.win && [`Turn all ${needing(st.ask).length + 1} off`, '[data-do="needed:all"]'],
    'world-tools': () => (st.win ? { ready: ['Duplicate', '[data-do="twin-go"]'], done: ['Close', '.win .close'] }[st.job.state] : st.menu ? ['Duplicate', '.m-menu [data-do^="twin"]'] : st.worlds.length < 6 && ['Import a world', '.m-import']),
    'instance-bin': () => (st.win === 'delete' ? ['Delete it', '[data-do="bin-go"]'] : st.win ? (st.bin.length ? ['Put it back', '[data-do^="bin-back"]'] : ['Close', '.win .close']) : st.bin.length > 0 && ['Show the recycle bin', '.m-bin-line b']),
    'second-copy': () => (st.win ? { runs: null, done: ['Open the copy', '[data-do="second-open"]'] }[st.second] ?? (st.second ? null : ['Make the copy', '[data-do="second-go"]']) : st.menu && ['Second copy', '.m-menu [data-do^="second"]']),
    'instance-account': () => !st.as && st.game === null && (st.menu ? ['Play as mapleowl', '.m-menu [data-do="as:mapleowl"]'] : ['Choose an account', '.page[data-page="instance"] .m-as']),
    'offline-accounts': () => (st.win ? (st.joined ? ['Close', '.win .m-foot [data-do="shut"]'] : st.offline === typed && ['Add', '[data-do="offline-add"]']) : st.menu ? !st.joined && ['Add offline account', '.m-menu [data-do="offline"]'] : ['Show the accounts', '.side .page[data-page="home"] .account']),
    'several-at-once': () => st.picks.size > 0 && ['Install', '[data-do="install"]'],
  })[st.scene]?.() || null

  const seen = (e) => (e?.offsetWidth ? placeOf(e) : null)
  const rings = { 'pack-content': '.pills .inside', 'make-faster': '.leaf.now [data-for="make-faster"]', 'pack-ready': '.page[data-page="sky"] [data-for="pack-ready"]', 'crash-reason': '.m-crash', 'world-backups': '.m-world', 'pack-order': '.m-order', 'keep-settings': '.m-keep', 'find-by-mod': '.finder', 'downloads-filter': '.page[data-page="discover"] .least', 'world-tools': '.m-import', 'instance-account': '.page[data-page="instance"] .m-as', 'offline-accounts': '.side .page[data-page="home"] .account' }
  const boxOf = (name) => {
    if (!rings[name] || !on(name) || core.open() || core.page() !== core.place[name]) return null
    const at = seen(find(rings[name]))
    const label = at && find(rings[name]).querySelector('em > span')
    if (label) at.splice(0, 3, at[0] + at[2] - 32 - label.scrollWidth, at[1], 32 + label.scrollWidth)
    return at && (at[0] || at[1]) ? [at[0] - 5, at[1] - 5, at[2] + 10, at[3] + 10] : null
  }

  const spots = {
    size: [48, 0, 1184], backups: [260, 162, 760], faster: [260, 150, 760], ready: [100, 90, 1080], keep: [260, 162, 760], switch: [150, 95, 980], export: [240, 60, 800], java: [340, 100, 840], order: [260, 162, 760], needed: [260, 162, 760], job: [260, 162, 760], delete: [240, 148, 808], bin: [260, 162, 760], second: [200, 250, 880], offline: [280, 170, 730],
    'pack-content': [64, 240, 880], 'mod-settings': [360, 370, 600], 'world-backups': [64, 300, 880], 'pack-ready': [420, 190, 560], 'keep-settings': [64, 470, 880], 'find-by-mod': [64, 240, 720], 'crash-reason': [72, 320, 880], 'make-faster': [420, 200, 560], 'pack-order': [420, 190, 560], 'game-ready': [72, 40, 700], 'downloads-filter': [77, 110, 880], 'several-at-once': [64, 240, 880], 'needed-mods': [72, 330, 880], 'world-tools': [64, 236, 880], 'instance-bin': [64, 250, 880], 'second-copy': [440, 60, 560], 'instance-account': [400, 40, 620], 'offline-accounts': [660, 40, 620],
  }
  const spotOf = (name) => (st.win ? spots[st.win === 'second' && st.second ? 'bin' : st.win] : name === 'second-copy' && st.isCopy ? [200, 40, 720] : name === 'instance-account' && (st.as || st.game === -1) ? [660, 40, 620] : name === 'pack-ready' && st.isCopy ? [64, 40, 760] : name === 'game-ready' && st.game === -1 ? [580, 40, 700] : name === 'mod-settings' && leaves.instance === 'files' ? [64, 200, 640] : name === 'downloads-filter' && st.menu ? [384, 110, 560] : spots[name]) ?? null

  let held = null
  sheet.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.m-grab')
    if (!row || e.button) return
    e.preventDefault()
    const rows = [...sheet.querySelectorAll('.m-grab')]
    held = { row, rows, from: rows.indexOf(row), to: rows.indexOf(row), y: e.clientY, scale: row.getBoundingClientRect().height / row.offsetHeight, id: e.pointerId }
    row.classList.add('held')
    try {
      row.setPointerCapture(e.pointerId)
    } catch {}
  })
  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held?.id) return
    const { row, rows, from, y, scale } = held
    const high = row.offsetHeight
    const by = Math.max(-from * high, Math.min((rows.length - 1 - from) * high, (e.clientY - y) / scale))
    held.to = from + Math.round(by / high)
    row.style.translate = `0 ${by}px`
    rows.forEach((other, n) => {
      if (other !== row) other.style.translate = `0 ${n > from && n <= held.to ? -high : n < from && n >= held.to ? high : 0}px`
    })
  })
  const release = (e) => {
    if (e.pointerId !== held?.id) return
    const { from, to } = held
    held = null
    st.order.splice(to, 0, ...st.order.splice(from, 1))
    paint()
  }
  sheet.addEventListener('pointerup', release)
  sheet.addEventListener('pointercancel', release)

  return {
    warm() {
      st.win = 'size'
      paint()
      st.win = null
    },
    draw,
    calm,
    ready,
    turn,
    next,
    boxOf,
    spotOf,
    shut,
    scene: () => st.scene,
    closed: () => (st.win = null),
    step() {
      const [, selector, other] = next() ?? []
      const part = selector && find(selector)
      if (part) part.click()
      else other?.()
    },
    away: (target) => st.menu && !target.closest('.m-menu') && shutMenu(),
    run(what, part) {
      const [verb, ...rest] = what.split(':')
      if (st.menu && !['row', 'world', 'more', 'shader', 'least', 'entry', 'account', 'as'].includes(verb)) shutMenu()
      acts[verb]?.(rest.join(':') || undefined, part)
      core.tell()
    },
  }
}
