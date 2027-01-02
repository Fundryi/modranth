{
  const send = document.querySelector('#get .send')
  if (send) {
    document.querySelector('.last-get').prepend(send.cloneNode(true))
    document.querySelector('.last-get .send').classList.add('mine')
  } else {
    const first = document.querySelector('#get a').getAttribute('href')
    document.querySelector(`.last-get a[href="${first}"]`).parentElement.classList.add('mine')
    document.querySelector('.last-get .mine a').prepend(document.querySelector('#get svg').cloneNode(true), document.querySelector('#get .pre').textContent)
  }

  const themes = {
    app: 'App theme',
    nord: 'Nord',
    dracula: 'Dracula',
    'gruvbox-dark': 'Gruvbox Dark',
    'catppuccin-mocha': 'Catppuccin Mocha',
    'cherry-grove': 'Cherry Grove',
  }
  const most = ['plus-upsell', 'hosting-promo', 'news', 'gallery-background', 'dependencies', 'activity', 'version-check', 'mod-problems', 'app-size', 'pack-content', 'mod-settings', 'needed-mods', 'world-backups', 'world-tools', 'instance-bin', 'second-copy', 'instance-account', 'pack-ready', 'keep-settings', 'find-by-mod', 'better-export', 'crash-reason', 'make-faster', 'java-help', 'pack-order', 'game-ready', 'downloads-filter', 'several-at-once', 'offline-accounts', 'quick-search']
  const quiet = ['notifications', 'quick-actions', 'project-cards', 'sidebar-layout', 'changelog-tab', 'update-history', 'libraries', 'crash-finder', 'list-numbers', 'mod-notes', 'compare-instances', 'copy-logs', 'picture-view']
  const starts = { default: ['ads', ...most, ...quiet], ads: [...most, ...quiet], off: [] }
  const startNames = { default: 'Default', ads: 'Default, with ads', off: 'Everything off' }
  const startText = {
    default: 'No ads, offers, surveys or news. Most extras are on.',
    ads: document.documentElement.classList.contains('linux') ? 'The same for now. The app has no paid ads on Linux.' : 'The same, but the ads stay. They pay mod authors too.',
    off: 'The app stays as it is. You switch on what you want.',
  }
  const says = {
    ads: ['The ad is gone, and the sidebar uses the space.', 'The ad is back.'],
    'plus-upsell': ['The upgrade link is gone.', 'The upgrade link is back, above the ad.'],
    'hosting-promo': ['The Hosting button is gone, top left. The ones below moved up.', 'The Hosting button is back, top left.'],
    news: ['No news cards below your friends.', 'The news cards are back.'],
    'gallery-background': ['The project’s picture, faded, behind the header.', 'The header is plain again.'],
    dependencies: ['What the project needs, in the sidebar. Click Show graph to see it drawn.', 'The Dependencies card is gone.'],
    activity: ['A small chart of the releases of the last 90 days.', 'The chart is gone.'],
    'version-check': ['Mods that don’t support your Minecraft version get a tag. Click Update all.', 'The tags are gone.'],
    'mod-problems': ['A mod needs one that is turned off. One click above the list fixes it.', 'The hints above the list are gone.'],
    'quick-search': ['Quick search. In the app, Ctrl K, or Cmd K on a Mac, opens it on any page.', 'Quick search is off.'],
    snow: ['It snows.', 'It stopped snowing.'],
    'app-size': ['The whole app bigger or smaller. In the app, Ctrl with plus or minus does it too.', 'The app has its own size again.'],
    'pack-content': ['Everything inside a modpack, before you install it.', 'The Content tab is gone.'],
    'mod-settings': ['The menu of a mod opens its settings file.', 'The entry in the menu is gone.'],
    'world-backups': ['Backups of your worlds. One comes back as a new world.', 'The backups are gone from the menu. The files stay.'],
    'pack-ready': ['Which of your mods are ready for a newer Minecraft. Click Newer Minecraft.', 'The button is gone.'],
    'keep-settings': ['An update replaced settings you had changed. Click Show.', 'The line above the list is gone.'],
    'find-by-mod': ['The search of your library finds mods too.', 'The search finds only names of instances again.'],
    'better-export': ['A modpack for players, or for a server. Click For a server.', 'The export window is as Modrinth made it.'],
    'crash-reason': ['Why the game crashed, in plain words, with the button for the next step.', 'The card is gone.'],
    'make-faster': ['Speed mods that fit your version. Click Make it faster.', 'The button is gone.'],
    'java-help': ['How much memory fits, and which Java works.', 'The hints in the settings are gone.'],
    'pack-order': ['Put your resource packs in order before the game starts. Click Pack order.', 'The button is gone.'],
    'game-ready': ['How long the game still loads, and a message when it is ready.', 'The time and the message are gone.'],
    'downloads-filter': ['Hides what few people downloaded. Click Any, next to Relevance.', 'The filter is gone.'],
    'several-at-once': ['Tick several projects and install them with one click.', 'The ticks are gone.'],
    'needed-mods': ['Turn off a mod that others need, and it asks first.', 'Mods go off without a question again.'],
    'world-tools': ['How big each world is, a second copy of one, and worlds from a ZIP file.', 'The sizes and the entries in the menu are gone.'],
    'instance-bin': ['A deleted instance stays in the recycle bin for 14 days, with its worlds.', 'Without the recycle bin, a deleted instance is gone.'],
    'second-copy': ['The same pack a second time, for another account.', 'The entry in the menu is gone.'],
    'instance-account': ['Each instance can play with its own account. The arrow picks one just for this start.', 'The arrow and the name are gone.'],
    'offline-accounts': ['A name to play with, without signing in.', 'The entry in the list is gone.'],
  }
  const linkSays = ['The upgrade link already went with the ad.', 'The upgrade link comes back with the ad.']
  const lastSays = {
    'mod-settings': 'The settings file of the mod, in the app’s own editor.',
    'world-backups': 'It is back as a new world, below the one you play.',
    'pack-ready': 'The copy is ready. Your instance stays as it was.',
    'keep-settings': 'Your settings are back.',
    'better-export': 'Without what only players need.',
    'crash-reason': 'The mod is updated.',
    'make-faster': 'Added. One click takes the mods back.',
    'java-help': 'That fits.',
    'pack-order': 'Saved. Minecraft uses it from the next start.',
    'several-at-once': 'All installed.',
    'needed-mods': 'All three are off together.',
    'world-tools': 'A second world to try things out. The first one stays as it is.',
    'instance-bin': 'It is back, with its worlds, mods and settings.',
    'second-copy': 'Two instances, so two accounts can play at the same time.',
    'instance-account': 'Your usual account is back right after the start.',
    'offline-accounts': 'For single player, LAN and servers that do not check accounts.',
  }
  const pickSays = 'Pick the disabled mods to turn on after the update.'
  const hints = {
    pictures: 'Large pictures instead of the list. The button brings it back.',
    list: 'Back to the list.',
    compare: 'In the app, this shows what another instance has and this one does not.',
    copy: 'In the app, this copies the list of your mods.',
    history: 'In the app, this lists your updates and brings old versions back.',
    crash: 'In the app, this turns mods off in halves to find the one that crashes.',
    back: 'The old versions are back.',
    again: 'Updated again.',
    least: 'Only mods with many downloads. Good new ones are hidden too.',
    any: 'All mods again.',
    seed: 'In the app, this copies the seed of the world.',
    second: 'In the app, this opens the copy.',
    as: 'In the app, this starts the game with that account.',
    fixed: 'It is on. Nothing left to fix.',
  }
  const graphSays = 'All 46 mods in the pack, and what needs what. You can move them.'

  const all = (selector) => [...document.querySelectorAll(selector)]
  const pause = (ms) => new Promise((done) => setTimeout(done, ms))
  const pointer = '<i></i><svg viewBox="0 0 22 30"><path d="M2 2v21.5l5.2-4.8 3.6 8.3 4.1-1.8-3.6-8.1h7.2z"/></svg>'
  const place = document.getElementById('app')
  const panel = document.getElementById('try')
  const status = document.getElementById('status')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const small = matchMedia('(max-width: 699px), (max-width: 1199px) and (orientation: landscape)')
  const switches = all('.sw')
  const tiles = all('.themes button')
  let touched = false
  let touring = false

  const crop = () => {
    const presets = document.querySelector('.starts')
    if (small.matches) {
      place.dataset.crop = 'zoom'
      document.querySelector('.rail').append(presets)
    } else {
      delete place.dataset.crop
      document.querySelector('.rail .kinds').after(presets)
    }
  }
  crop()
  const app = createApp(place, { marker: true, page: 'discover' })

  const none = () => {}
  const world = window.createWorld?.({ first: () => still.matches || app.warm(), bursts: () => !small.matches }) ?? { mount: none, theme: none, snow: none, burst: none, ready: false, keepClear: none }
  const mounted = new Set()
  const mount = () => {
    for (const part of all('[data-scene]')) {
      const art = part.querySelector('.art')
      if (mounted.has(part) || !window.createWorld?.scenes[part.dataset.scene] || (art && !art.offsetHeight)) continue
      mounted.add(part)
      world.mount(part, part.dataset.scene)
    }
  }
  mount()
  matchMedia('(max-width: 699px)').addEventListener('change', mount)
  const stacked = matchMedia('(max-width: 1199px)')
  const clear = () => world.keepClear(all(stacked.matches ? '.stick, .rail, .pane' : '.stage, .status, .rail, .pane'))
  clear()
  stacked.addEventListener('change', clear)
  stacked.addEventListener('change', mount)

  let flown = -Infinity
  place.addEventListener('burst', ({ detail: { ad, away, colors } }) => {
    if (small.matches || (!away && performance.now() - flown > 1850)) return
    if (away) flown = performance.now()
    const { left, top, width, height } = ad.getBoundingClientRect()
    const [a, b] = [document.querySelector('.rail'), status].map((e) => e.getBoundingClientRect())
    setTimeout(world.burst, away ? 60 : 0, { left, top: top + height * 0.3, width, height: height * 0.4 }, colors, !away, [Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right), Math.max(a.bottom, b.bottom)])
  })

  const say = (text) => {
    status.textContent = small.matches ? text.replace(/ Click [A-Z][^.]*\.| In the app, Ctrl[^.]*\./, '') : text
    status.classList.remove('new')
    requestAnimationFrame(() => status.classList.add('new'))
  }
  const graphKey = document.getElementById('graph')
  const deskKey = document.getElementById('graph-key')
  const updateKey = document.getElementById('update-key')
  const fixKey = document.getElementById('fix-key')
  const nextKey = document.getElementById('next-key')
  const presets = document.querySelector('.starts')
  const question = document.querySelector('.start-ask')
  const presetOf = (name) => presets.querySelector(`[data-start=${name}]`)
  const keys = [...switches.map((b) => b.dataset.key), ...quiet]
  const different = (name) => {
    const { features, theme } = app.state()
    return keys.filter((key) => features.includes(key) !== starts[name].includes(key)).length + (theme !== 'app' ? 1 : 0)
  }
  let asked = null
  const keyOf = (key) => switches.find((b) => b.dataset.key === key)
  let step = null
  const offer = () => {
    const { page, features, graph, updates, problem, next, own } = app.state()
    deskKey.hidden = !(graph || features.includes('dependencies'))
    updateKey.hidden = !updates
    fixKey.hidden = !problem
    nextKey.hidden = !next
    nextKey.textContent = next
    graphKey.hidden = !small.matches || !(next || (!own && (updates || (['home', 'discover', 'project'].includes(page) && !deskKey.hidden))))
    deskKey.textContent = graph ? 'Close the graph' : 'Show the graph'
    updateKey.textContent = { open: 'Update', done: 'Undo' }[updates] ?? 'Update all'
    graphKey.textContent = (next ? nextKey : updates ? updateKey : deskKey).textContent
    if (step === 'open' && page === 'instance' && updates !== 'open' && updates !== 'ready') say(`Updated.${features.includes('version-check') ? ' Only the mods you picked turned on.' : ''}${updates ? ' Undo goes back.' : ''}`)
    else if (step !== updates && features.includes('version-check')) {
      if (updates === 'open') say(pickSays)
      else if (status.textContent === pickSays) say(says['version-check'][0])
    }
    step = updates
  }
  place.addEventListener('change', offer)
  updateKey.addEventListener('click', () => {
    app.update()
    if (updateKey.hidden) keyOf('version-check').focus()
  })
  fixKey.addEventListener('click', () => {
    app.fix()
    keyOf('mod-problems').focus()
  })
  place.addEventListener('hint', ({ detail }) => say(hints[detail]))
  nextKey.addEventListener('click', () => {
    app.step()
    if (nextKey.hidden) nextKey.previousElementSibling.focus()
  })
  graphKey.addEventListener('click', () => {
    if (app.state().next) return app.step()
    if (app.state().updates) return app.update()
    app.graph(!app.state().graph)
    say(app.state().graph ? graphSays : says.dependencies[0])
  })
  deskKey.addEventListener('click', () => {
    const { graph } = app.state()
    app.graph(!graph)
    say(graph ? says.dependencies[0] : graphSays)
    if (graph) keyOf('dependencies').focus()
  })
  small.addEventListener('change', () => {
    crop()
    app.fit()
    offer()
  })
  const show = () => {
    const { features, theme } = app.state()
    for (const b of switches) b.setAttribute('aria-checked', features.includes(b.dataset.key))
    const [[nearest, count]] = Object.keys(starts).map((name) => [name, different(name)]).sort((a, b) => a[1] - b[1])
    for (const name in starts) presetOf(name).setAttribute('aria-pressed', count === 0 && name === nearest)
    presets.classList.toggle('own', count > 0)
    const own = document.createElement('b')
    own.textContent = 'Custom'
    document.getElementById('start-text').replaceChildren(...(count ? [own, ` Your own setup. ${count === 1 ? '1 feature is' : `${count} features are`} different from “${startNames[nearest]}”.`] : [startText[nearest]]))
    if (count === 0) asked = null
    question.hidden = asked === null
    if (asked) {
      const changes = different(asked)
      question.querySelector('b').textContent = `Replace your own setup with “${startNames[asked]}”?`
      question.querySelector('p').textContent = changes === 1 ? '1 feature changes.' : `${changes} features change.`
      question.querySelector('.use').textContent = `Use “${startNames[asked]}”`
    }
    for (const b of tiles) {
      const on = b.dataset.theme === theme
      b.setAttribute('aria-checked', on)
      b.tabIndex = on ? 0 : -1
    }
    document.getElementById('theme-name').textContent = themes[theme]
    world.theme(theme)
    world.snow(features.includes('snow'))
  }
  const start = (name) => {
    const count = different(name)
    asked = null
    app.theme('app')
    for (const key of keys) app.set(key, starts[name].includes(key), true)
    show()
    say(count === 0 ? startText[name] : `“${startNames[name]}” changed ${count === 1 ? '1 feature' : `${count} features`}.`)
  }
  const askFor = (name) => {
    asked = name
    show()
  }
  const flip = (key, on) => {
    keyOf(key).after(nextKey)
    app.set(key, on)
    show()
    if (key === 'snow' && on && still.matches) return say('It snows, but not while your system asks for less motion.')
    say((key === 'plus-upsell' && app.state().features.includes('ads') ? linkSays : says[key])[on ? 0 : 1])
  }

  const near = () => {
    for (const kind of ['pointerover', 'touchstart', 'focusin']) panel.removeEventListener(kind, near)
    app.ahead()
    app.load()
    window.requestIdleCallback?.(app.lay, { timeout: 1500 })
  }
  for (const kind of ['pointerover', 'touchstart', 'focusin']) panel.addEventListener(kind, near, { passive: true })

  for (const b of switches) {
    b.addEventListener('click', () => {
      touched = true
      flip(b.dataset.key, b.getAttribute('aria-checked') !== 'true')
    })
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && !touring && app.point(b.dataset.key))
    b.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && !touring && app.point(null))
  }
  for (const b of all('[data-start]')) b.addEventListener('click', () => {
    touched = true
    const name = b.dataset.start
    if (b.closest('.rail')) {
      if (!presets.classList.contains('own')) return start(name)
      askFor(name)
      return question.querySelector('.keep').focus({ preventScroll: true })
    }
    start(name)
    presetOf(name).focus({ preventScroll: true })
    const behavior = still.matches ? 'auto' : 'smooth'
    if (panel.getBoundingClientRect().bottom + scrollY <= innerHeight) scrollTo({ top: 0, behavior })
    else panel.scrollIntoView({ block: panel.offsetHeight > innerHeight - 48 ? 'start' : 'center', behavior })
  })
  question.addEventListener('click', ({ target }) => {
    const name = asked
    if (target.matches('.use')) start(name)
    else if (target.matches('.keep')) askFor(null)
    else return
    touched = true
    presetOf(name).focus({ preventScroll: true })
  })
  tiles.forEach((b, n) => {
    const name = themes[b.dataset.theme]
    b.setAttribute('aria-label', name)
    b.addEventListener('click', () => {
      touched = true
      app.theme(b.dataset.theme)
      show()
      say(b.dataset.theme === 'app' ? 'The app’s own colors. Themes are off until you pick one.' : `${name}. The whole app changes color, and there are 39 themes.`)
    })
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && app.prepare())
    b.addEventListener('focus', app.prepare)
    b.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      const next = tiles[(n + step + tiles.length) % tiles.length]
      next.focus()
      next.click()
    })
  })
  const seen = () => {
    const { top, bottom } = place.getBoundingClientRect()
    return bottom > 120 && top < innerHeight - 120
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const { graph } = app.state()
      app.close()
      if (graph) say(says.dependencies[0])
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && app.state().features.includes('quick-search') && seen()) {
      e.preventDefault()
      app.search(true)
    }
  })
  const root = document.documentElement
  const tabs = all('.which button')
  const pick = (name) => {
    root.dataset.guide = name
    for (const t of tabs) {
      const on = t.dataset.guide === name
      t.setAttribute('aria-selected', on)
      t.tabIndex = on ? 0 : -1
    }
  }
  pick(root.dataset.guide ?? 'windows')
  tabs.forEach((t, n) => {
    t.addEventListener('click', () => {
      cancel()
      pick(t.dataset.guide)
    })
    t.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      const next = tabs[(n + step + tabs.length) % tabs.length]
      next.focus()
      next.click()
    })
  })
  const guide = document.querySelector('.guide')
  const files = document.querySelector('.files')
  const armFirst = () => root.classList.contains('arm') && files.prepend(files.querySelector('.arm64'))
  armFirst()
  root.addEventListener('arm', armFirst)
  let arrival = 0
  let leave = none
  const cancel = () => {
    arrival++
    leave()
  }
  guide.addEventListener('change', cancel)
  const settled = (top) => new Promise((done) => {
    const began = performance.now()
    let [last, same] = [scrollY, 0]
    const look = () => {
      same = scrollY === last ? same + 1 : 0
      last = scrollY
      if (Math.abs(scrollY - top) < 2 || same > 12 || performance.now() - began > 2500) done()
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const arrive = async (name) => {
    const mine = ++arrival
    leave()
    pick(name)
    const part = document.querySelector(`.system[data-guide=${name}]`)
    const aim = [...(root.classList.contains('arm') ? all('.arm64') : []), ...all('.file, .copy')].find((e) => part.contains(e) && e.offsetParent)
    const step = aim.closest('li')
    const edge = (e, side) => e.getBoundingClientRect()[side] + scrollY
    const low = edge(step, 'bottom') + 16
    const top = Math.min([guide.closest('.pane'), guide].map((e) => edge(e, 'top') - 24).find((from) => low - from <= innerHeight) ?? low - innerHeight, root.scrollHeight - innerHeight)
    aim.focus({ preventScroll: true })
    scrollTo({ top, behavior: still.matches ? 'auto' : 'smooth' })
    await settled(top)
    if (mine !== arrival || root.classList.contains('phone')) return
    const hey = document.createElement('div')
    hey.className = 'hand hey'
    hey.classList.toggle('dark', aim.matches('.file'))
    hey.setAttribute('aria-hidden', 'true')
    hey.innerHTML = `${pointer}<b>Hey, here.</b>`
    step.append(hey)
    const [box, r, chip] = [step.getBoundingClientRect(), aim.getBoundingClientRect(), hey.lastChild]
    const [w, h] = [chip.offsetWidth, chip.offsetHeight]
    const beside = box.right - r.right >= w + 22
    const inside = !beside && aim.matches('.copy') && r.width > 280
    hey.style.cssText = `left:${r.right - box.left - 20}px;top:${r.top - box.top + r.height * 0.6}px;--x:${beside ? 34 : inside ? -w - 14 : 20 - w}px;--y:${beside || inside ? -r.height * 0.1 - h / 2 : -r.height * 0.6 - h - 7}px;--from:${beside ? 0 : '100%'}`
    const kinds = ['pointerdown', 'keydown', 'wheel', 'touchmove', 'resize', 'scroll']
    const from = scrollY
    leave = (e) => {
      if (e?.type === 'scroll' && Math.abs(scrollY - from) < 48) return
      for (const kind of kinds) removeEventListener(kind, leave)
      leave = none
      hey.classList.remove('on')
      setTimeout(() => hey.remove(), 300)
    }
    for (const kind of kinds) addEventListener(kind, leave, { passive: true })
    hey.classList.add('on')
    const time = still.matches ? 0 : 460
    if (time) hey.animate([{ transform: 'translate(64px,46px)' }, { transform: 'none' }], { duration: time, easing: 'cubic-bezier(.3,.7,.2,1)' })
    await pause(time)
    if (!hey.classList.contains('on')) return
    hey.classList.add('press')
  }
  for (const a of all('#get a, .last-get a')) a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (location.hash !== a.hash) history.pushState(null, '', a.hash)
    arrive(document.getElementById(a.hash.slice(1)).dataset.guide)
  })
  addEventListener('hashchange', () => {
    cancel()
    if (!location.hash) return pick(root.dataset.system)
    const named = document.getElementById(location.hash.slice(1))
    if (!named?.matches('.system')) return
    pick(named.dataset.guide)
    named.scrollIntoView()
  })
  for (const b of all('.copy')) b.addEventListener('click', async () => {
    const code = b.previousElementSibling
    const done = await Promise.resolve(navigator.clipboard?.writeText(code.textContent)).then(() => !!navigator.clipboard, () => false)
    if (!done) getSelection().selectAllChildren(code)
    b.textContent = done ? 'Copied' : b.closest('#mac') ? 'Press Cmd+C' : 'Press Ctrl+C'
    setTimeout(() => (b.textContent = 'Copy'), 2000)
  })
  const rail = document.querySelector('.rail')
  const kinds = all('.kinds button')
  const kind = (name) => {
    rail.dataset.tab = name
    for (const k of kinds) k.setAttribute('aria-pressed', k.dataset.tab === name)
  }
  for (const b of kinds) b.addEventListener('click', () => {
    touched = true
    kind(b.dataset.tab)
  })
  const address = document.querySelector('link[rel=canonical]').href
  for (const b of all('.send button')) {
    const label = b.lastChild
    const said = label.data
    let reset = 0
    b.addEventListener('click', async () => {
      if (navigator.share && await navigator.share({ title: document.title, url: address }).then(() => true, (e) => e.name === 'AbortError')) return
      const done = await Promise.resolve(navigator.clipboard?.writeText(address)).then(() => !!navigator.clipboard, () => false)
      label.data = done ? 'Copied' : new URL(address).host
      clearTimeout(reset)
      reset = setTimeout(() => (label.data = said), done ? 2000 : 8000)
    })
  }
  const github = document.querySelector('.gh')
  const starsKey = 'modranth:stars'
  const starsKept = 5 * 60e3
  const showStars = (count) => {
    if (!count) return
    github.querySelector('b').textContent = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(count).toLowerCase()
    github.ariaLabel = `Modranth on GitHub, ${count} ${count === 1 ? 'star' : 'stars'}`
  }
  const countStars = async () => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(starsKey))
      if (kept) showStars(kept.count)
      if (kept && Date.now() - kept.at < starsKept) return
      const answer = await fetch('https://api.github.com/repos/Fundryi/modranth')
      if (!answer.ok) return
      const count = (await answer.json()).stargazers_count
      showStars(count)
      sessionStorage.setItem(starsKey, JSON.stringify({ count, at: Date.now() }))
    } catch {}
  }
  countStars()
  setInterval(() => document.hidden || countStars(), starsKept)
  document.addEventListener('visibilitychange', () => document.hidden || countStars())
  const log = document.querySelector('.log')
  const logList = log.querySelector('.log-list')
  const logBody = log.querySelector('.log-body')
  const logKey = 'modranth:releases'
  const logKept = 10 * 60e3
  const longDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
  const shortDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
  const make = (tag, text, name) => {
    const made = document.createElement(tag)
    if (text) made.textContent = text
    if (name) made.className = name
    return made
  }
  const day = (at, how) => {
    const time = make('time', how.format(new Date(at)))
    time.dateTime = at.slice(0, 10)
    return time
  }
  const marks = /\\([!-\/:-@[-`{-~])|!\[([^\]]*)\]\([^)]*\)|\[([^\]]+)\]\(\s*([^)\s]+)[^)]*\)|`+([^`]+)`+|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^\s*][^*]*)\*|\b_([^\s_][^_]*)_\b|(https:\/\/[^\s<>]*[^\s<>.,;:!?'")\]])/g
  const link = (into, label, address, bare) => {
    let to = null
    try {
      to = new URL(address)
    } catch {}
    if (to?.protocol !== 'https:') return write(into, label, true)
    const a = make('a', bare && label)
    a.href = to.href
    if (!bare) write(a, label, true)
    into.append(a)
  }
  const write = (into, text, flat) => {
    let from = 0
    const plain = (to) => to > from && into.append(text.slice(from, to).replace(/\*\*|~~|`/g, ''))
    for (const found of text.matchAll(marks)) {
      const [whole, sign, picture, label, address, code, bold, bold2, struck, slanted, slanted2, bare] = found
      plain(found.index)
      from = found.index + whole.length
      if (sign) into.append(sign)
      else if (picture !== undefined) into.append(picture)
      else if (label) flat ? write(into, label, true) : link(into, label, address)
      else if (code) into.append(make('code', code))
      else if (bold ?? bold2) write(into.appendChild(make('b')), bold ?? bold2, flat)
      else if (struck) write(into.appendChild(make('s')), struck, flat)
      else if (slanted ?? slanted2) write(into.appendChild(make('em')), slanted ?? slanted2, flat)
      else flat ? into.append(bare) : link(into, bare, bare, true)
    }
    plain(text.length)
  }
  const notes = (text) => {
    const box = make('div', '', 'log-notes')
    let [list, block, fence] = [null, null, null]
    for (const raw of text.split('\n')) {
      if (fence) {
        if (/^\s*(```|~~~)/.test(raw)) fence = null
        else fence.append(`${raw}\n`)
        continue
      }
      const line = raw.replace(/(`+[^`]*`+)|<(https:\/\/[^>\s]+)>|<\/?[a-z!][^>]*>/gi, (whole, code, address) => code ?? address ?? '')
      const head = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)
      const item = /^\s*(?:[-*+]|(\d+)[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(line)
      if (/^\s*(```|~~~)/.test(line)) {
        fence = box.appendChild(make('pre')).appendChild(make('code'))
        list = block = null
      } else if (!line.trim()) block = null
      else if (/^\s*([-*_=])(\s*\1){2,}\s*$/.test(line) || /^\s*\|?[\s:|-]*-[\s:|-]*\|[\s:|-]*$/.test(line)) list = block = null
      else if (head) {
        list = block = null
        write(box.appendChild(make('h4')), head[1])
      } else if (item) {
        const kind = item[1] ? 'OL' : 'UL'
        if (list?.tagName !== kind) list = box.appendChild(make(kind))
        block = list.appendChild(make('li'))
        write(block, item[2])
      } else {
        const words = line.trim().replace(/^(>\s?)+/, '').replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()).join(' · ')
        if (!block) {
          list = null
          block = box.appendChild(make('p'))
        } else block.append(' ')
        write(block, words)
      }
    }
    if (!box.textContent.trim()) box.replaceChildren(make('p', 'This version has no notes.'))
    const heads = [...box.querySelectorAll(':scope>h4')]
    box.classList.toggle('plain', heads.length < 2)
    if (heads.length > 1) heads.forEach((head, n) => {
      const part = make('details', '', 'log-part')
      const title = make('summary')
      const inside = make('div', '', 'log-cols')
      while (head.nextSibling && head.nextSibling.tagName !== 'H4') inside.append(head.nextSibling)
      const count = inside.querySelectorAll('li').length
      title.append(...head.childNodes, make('i', String(count || '')))
      part.append(title, inside)
      part.open = !n
      head.replaceWith(part)
    })
    return box
  }
  let releases = []
  let chosen = -1
  let picked = false
  let grown = 0
  const grow = (from) => {
    clearTimeout(grown)
    logBody.style.cssText = ''
    const to = logBody.offsetHeight
    if (still.matches || !from || from === to) return
    logBody.style.cssText = `height:${from}px;overflow:clip`
    logBody.offsetHeight
    logBody.style.cssText = `height:${to}px;overflow:clip;transition:height .32s var(--ease)`
    grown = setTimeout(() => (logBody.style.cssText = ''), 360)
  }
  const room = () => (stacked.matches ? 460 : 420)
  const fold = (text) => {
    if (text.offsetHeight <= room() + 90) return
    const count = text.querySelectorAll('li').length
    const more = make('button', count ? `Show all ${count}` : 'Show the rest', 'log-more')
    more.type = 'button'
    more.addEventListener('click', () => {
      const from = logBody.offsetHeight
      more.remove()
      text.classList.remove('folded')
      text.style.height = ''
      text.tabIndex = -1
      text.focus({ preventScroll: true })
      grow(from)
    })
    text.addEventListener('focusin', () => more.isConnected && more.click())
    text.classList.add('folded')
    text.style.height = `${room()}px`
    const { top, right } = text.getBoundingClientRect()
    const ends = [...text.querySelectorAll('li,p,pre')].map((e) => e.getBoundingClientRect()).filter((e) => e.left < right).map((e) => e.bottom - top)
    text.style.height = `${Math.ceil(Math.min(room(), Math.max(...ends)) + 2)}px`
    text.after(more)
  }
  const choose = (n) => {
    if (n === chosen) return
    chosen = n
    const { name, at, body } = releases[n]
    const from = logBody.offsetHeight
    const head = make('div', '', 'log-head')
    const text = notes(body)
    head.append(make('h3', `Modranth ${name}`), day(at, longDate))
    logBody.replaceChildren(head, text)
    logBody.setAttribute('role', 'tabpanel')
    logBody.setAttribute('aria-labelledby', `log-${n}`)
    for (const tab of logList.children) {
      tab.setAttribute('aria-selected', tab.id === `log-${n}`)
      tab.tabIndex = tab.id === `log-${n}` ? 0 : -1
    }
    log.dataset.log = 'ready'
    const parts = [...text.querySelectorAll('.log-part')]
    if (!parts.length) fold(text)
    for (const part of parts) {
      if (part.open) fold(part.lastChild)
      else part.addEventListener('toggle', () => fold(part.lastChild), { once: true })
    }
    grow(from)
  }
  const tell = (found) => {
    if (JSON.stringify(found) === JSON.stringify(releases)) return true
    try {
      const reading = picked ? releases[chosen]?.name : null
      const focused = logList.contains(document.activeElement)
      releases = found
      logList.style.setProperty('--n', found.length)
      logList.replaceChildren(...found.map(({ name, at }, n) => {
        const tab = make('button')
        tab.type = 'button'
        tab.id = `log-${n}`
        tab.setAttribute('role', 'tab')
        tab.setAttribute('aria-controls', 'log-body')
        tab.append(make('b', name), ...(n ? [] : [make('i', 'Latest')]), day(at, shortDate))
        tab.addEventListener('click', () => {
          picked = true
          choose(n)
        })
        tab.addEventListener('keydown', (e) => {
          const to = { ArrowDown: n + 1, ArrowRight: n + 1, ArrowUp: n - 1, ArrowLeft: n - 1, Home: 0, End: found.length - 1 }[e.key]
          const next = logList.children[to]
          if (to === undefined) return
          e.preventDefault()
          next?.focus()
          next?.click()
        })
        return tab
      }))
      chosen = -1
      choose(Math.max(0, found.findIndex(({ name }) => name === reading)))
      if (focused) logList.children[chosen].focus({ preventScroll: true })
      return true
    } catch {
      return false
    }
  }
  const sorry = () => {
    const from = logBody.offsetHeight
    log.dataset.log = 'none'
    grow(from)
  }
  const published = (found) => found
    .filter((r) => !r.draft && !r.prerelease && !isNaN(Date.parse(r.published_at)))
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
    .map((r) => ({ name: String(r.tag_name).replace(/^v(?=\d)/, ''), at: String(r.published_at), body: String(r.body ?? '').replace(/\r/g, '').replace(/<!--[^]*?-->/g, '').split(/^##\s+Install\b/m)[0] }))
  const written = (text) => text.replace(/\r/g, '').split(/^## (?=\d)/m).slice(1).flatMap((part) => {
    const [, name, at, body] = /^(\S+)\s+Released: (\d{4}-\d\d-\d\d)\s+([^]*)$/.exec(part) ?? []
    return name ? [{ name, at, body }] : []
  })
  const readFile = async () => {
    try {
      const answer = await fetch('https://raw.githubusercontent.com/Fundryi/modranth/main/CHANGELOG.md')
      const found = answer.ok ? written(await answer.text()) : []
      return found.length > 0 && tell(found)
    } catch {
      return false
    }
  }
  const readLog = async () => {
    let kept = null
    try {
      kept = JSON.parse(sessionStorage.getItem(logKey))
    } catch {}
    if (kept && Date.now() - kept.at < logKept && tell(kept.found)) return
    try {
      const answer = await fetch('https://api.github.com/repos/Fundryi/modranth/releases?per_page=100')
      const found = published(await answer.json())
      if (!answer.ok || !found.length || !tell(found)) throw answer
      try {
        sessionStorage.setItem(logKey, JSON.stringify({ found, at: Date.now() }))
      } catch {}
    } catch {
      if (!releases.length && !(kept && tell(kept.found)) && !(await readFile())) sorry()
    }
  }
  const lay = () => logList.setAttribute('aria-orientation', stacked.matches ? 'horizontal' : 'vertical')
  lay()
  stacked.addEventListener('change', lay)
  new IntersectionObserver(([{ isIntersecting }], eye) => {
    if (!isIntersecting) return
    eye.disconnect()
    readLog()
    setInterval(() => document.hidden || readLog(), logKept)
    document.addEventListener('visibilitychange', () => document.hidden || readLog())
  }, { rootMargin: '1400px 0px' }).observe(log)
  show()

  const scene = document.querySelector('.ai-play')
  const ask = scene.querySelector('.ai-ask')
  const again = scene.querySelector('.ai-again')
  const parts = [...scene.querySelectorAll('[data-when]')]
  const finger = document.createElement('div')
  finger.className = 'hand'
  finger.innerHTML = pointer
  let helper = null
  let added = null
  let clocks = []
  const cave = window.createWorld?.scenes.deep
  const lamps = (lit) => cave && (cave.lit = lit)
  const addRow = () => {
    if (!helper || added) return
    const rows = helper.part('.items').querySelectorAll('.item:not(.labels)')
    added = rows[0].cloneNode(true)
    added.classList.add('ai-new')
    added.querySelector('.what-mod b').textContent = 'Candle Lib'
    added.querySelector('.build b').textContent = '1.3.0'
    added.querySelector('.build span').textContent = 'candle-lib-1.3.0.jar'
    rows[1].before(added)
    added.offsetHeight
    added.classList.add('on')
  }
  const end = (whole) => {
    for (const clock of clocks) clearTimeout(clock)
    clocks = []
    for (const part of parts) part.classList.add('on')
    ask.classList.toggle('gone', !whole)
    finger.classList.remove('on', 'press')
    lamps(6)
    addRow()
    again.textContent = whole ? 'Play' : 'Again'
  }
  const play = () => {
    for (const part of parts) part.classList.remove('on', 'gone')
    added?.remove()
    added = null
    again.textContent = 'Skip'
    lamps(6)
    const at = (ms, work) => clocks.push(setTimeout(work, ms))
    for (let n = 0; n < 6; n++) {
      at(3300 + n * 140, () => lamps(5 - n))
      at(4500 + n * 400, () => lamps(n + 1))
    }
    for (const part of parts) at(Number(part.dataset.when), () => part.classList.add('on'))
    const allow = ask.querySelector('span')
    const to = [ask.offsetLeft + allow.offsetLeft + allow.offsetWidth / 2, ask.offsetTop + allow.offsetTop + allow.offsetHeight / 2]
    const move = (x, y) => (finger.style.transform = `translate(${x}px,${y}px)`)
    move(to[0] + 150, to[1] - 120)
    at(1700, () => {
      finger.classList.add('on')
      move(...to)
    })
    at(2450, () => finger.classList.add('press'))
    at(2700, () => {
      ask.classList.add('gone')
      finger.classList.remove('on', 'press')
    })
    at(5300, addRow)
    at(7100, () => end(false))
  }
  again.addEventListener('click', () => (clocks.length ? end(false) : helper && play()))
  new IntersectionObserver((seen, eye) => {
    if (!seen.some((e) => e.isIntersecting)) return
    eye.disconnect()
    const host = document.createElement('div')
    host.className = 'ai-host'
    scene.querySelector('.ai-app').append(host)
    helper = createApp(host, { page: 'instance' })
    helper.theme(app.state().theme)
    place.addEventListener('change', ({ detail }) => helper.theme(detail.theme))
    helper.part('.ring').parentElement.append(ask, finger)
    if (still.matches) return end(true)
    new IntersectionObserver(([e], near) => {
      if (e.intersectionRatio < 0.5) return
      near.disconnect()
      play()
    }, { threshold: 0.5 }).observe(scene)
  }, { rootMargin: '900px 0px' }).observe(scene)

  const wide = matchMedia('(min-width: 1200px) and (hover: hover)')
  const tour = async () => {
    const hand = document.createElement('div')
    hand.className = 'hand'
    hand.setAttribute('aria-hidden', 'true')
    hand.innerHTML = pointer
    panel.append(hand)
    const live = status
    live.setAttribute('aria-live', 'off')
    const list = document.querySelector('.switches')
    let at = [panel.offsetWidth * 0.62, panel.offsetHeight * 0.55]
    let over = false
    let rest = null
    const halt = () => {
      over = true
      rest?.()
    }
    const wait = (ms) => over || new Promise((done) => {
      rest = done
      setTimeout(done, ms)
    })
    const chosen = (e) => e.target.closest('.sw, .themes button, [data-start], .start-ask button, .kinds button, #graph, .key-only') && halt()
    addEventListener('click', chosen)
    const left = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) return
      halt()
      app.look(null)
      if (app.state().theme === 'app') return
      app.theme('app')
      show()
      say('Back to the app’s own colors.')
    })
    left.observe(panel)
    touring = true
    const spot = (e) => {
      const from = panel.getBoundingClientRect()
      const r = (e.querySelector('i') ?? e).getBoundingClientRect()
      return [r.left - from.left + r.width * 0.55, r.top - from.top + r.height * 0.55]
    }
    const more = wide.matches ? 0 : 180
    const press = async () => {
      if (over) return
      hand.classList.remove('press')
      void hand.offsetWidth
      hand.classList.add('press')
      await wait(70)
    }
    const move = async (e) => {
      if (over) return
      const to = spot(e)
      const time = Math.min(420, 190 + Math.hypot(to[0] - at[0], to[1] - at[1]) * 0.42)
      hand.animate([at, to].map(([x, y]) => ({ transform: `translate(${x}px,${y}px)` })), { duration: time, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' })
      at = to
      await wait(time)
    }
    const reveal = async (e) => {
      const [box, r] = [list, e].map((part) => part.getBoundingClientRect())
      if (over || list.scrollHeight <= list.clientHeight + 1 || (r.top > box.top + 8 && r.bottom < box.bottom - 44)) return
      const from = list.scrollTop
      const to = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, from + (r.top < box.top + 8 ? r.top - box.top - 40 : (e.closest('.group').firstElementChild.getBoundingClientRect().top - box.top - 6))))
      const begun = performance.now()
      for (let t = 0; t < 1 && !over;) {
        t = Math.min(1, (performance.now() - begun) / 420)
        list.scrollTop = from + (to - from) * t * t * (3 - 2 * t)
        await new Promise(requestAnimationFrame)
      }
    }
    const go = async (e, ready = 0) => {
      const begun = performance.now()
      if (list.contains(e)) await reveal(e)
      const own = e.closest('.rail .group')?.dataset.tab
      if (own && own !== rail.dataset.tab && !over) {
        const tab = kinds.find((k) => k.dataset.tab === own)
        if (tab.offsetHeight) {
          await move(tab)
          await press()
        }
        if (over) return
        kind(own)
        if (tab.offsetHeight) await wait(240)
      }
      await move(e)
      await wait(Math.max(0, ready - (performance.now() - begun)))
    }
    const hit = async (e, ready) => {
      await go(e, ready)
      await press()
    }
    const pull = async (node, dx, dy, time, grip) => {
      const tile = grip ?? node.children[1]
      await hit(tile)
      if (over) return
      const r = tile.getBoundingClientRect()
      const from = [r.left + r.width / 2, r.top + r.height / 2]
      const reach = grip || wide.matches ? 1 : place.clientWidth / 870
      const arc = grip ? 0 : 46
      dx *= reach
      dy *= reach
      const home = at
      const send = (type, x, y) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, clientX: x, clientY: y }))
      for (const move of hand.getAnimations()) move.cancel()
      send('pointerdown', ...from)
      const begun = performance.now()
      for (let t = 0; t < 1 && !over;) {
        t = Math.min(1, (performance.now() - begun) / time)
        const k = t * t * (3 - 2 * t)
        const [x, y] = [dx * k, dy * k - Math.sin(t * Math.PI) * arc]
        at = [home[0] + x, home[1] + y]
        hand.style.transform = `translate(${at[0]}px,${at[1]}px)`
        send('pointermove', from[0] + x, from[1] + y)
        await new Promise(requestAnimationFrame)
      }
      send('pointerup', from[0] + dx, from[1] + dy)
    }
    const tells = {
      ads: 'And the ad is gone.',
      'plus-upsell': 'No upgrade link.',
      'hosting-promo': 'No Hosting button.',
      'gallery-background': 'The project’s picture, faded.',
      dependencies: 'What the project needs.',
      activity: 'A chart of its releases.',
      'mod-problems': 'A mod needs one that is turned off.',
      'version-check': 'Mods that don’t fit your Minecraft version get a tag.',
      'quick-search': 'Quick search. Ctrl K or Cmd K opens it.',
      'app-size': 'The whole app, bigger or smaller.',
      'pack-content': 'Everything inside a modpack.',
      'mod-settings': 'The settings file of a mod.',
      'world-backups': 'Backups of your worlds.',
      'pack-ready': 'Are your mods ready for a newer Minecraft?',
      'keep-settings': 'An update replaced your settings. Modranth kept them.',
      'find-by-mod': 'Which instances have this mod?',
      'better-export': 'Export a modpack, also for a server.',
      'crash-reason': 'Why the game crashed, in plain words.',
      'make-faster': 'Speed mods that fit your version.',
      'java-help': 'How much memory fits, and which Java works.',
      'pack-order': 'Which resource pack wins?',
      'game-ready': 'How long the game still loads.',
      'downloads-filter': 'Hide what few people downloaded.',
      'several-at-once': 'Install several projects with one click.',
      'needed-mods': 'Two mods need this one, so it asks first.',
      'world-tools': 'How big your worlds are, and a copy of one.',
      'instance-bin': 'A deleted instance goes to the recycle bin.',
      'second-copy': 'The same pack twice, for two accounts.',
      'instance-account': 'Each instance with its own account.',
      'offline-accounts': 'A name to play with, without signing in.',
    }
    const goes = ['plus-upsell', 'ads', 'news', 'hosting-promo']
    const turn = async (key, time, on = true) => {
      if (over) return
      await app.load()
      await go(keyOf(key), app.visit(key))
      if (over) return
      if (goes.includes(key)) {
        app.point(key)
        if (key === 'ads') app.warm()
        await wait(280)
      }
      await press()
      if (over) return
      flip(key, on)
      if (on && tells[key]) say(tells[key])
      await wait(time + more)
      return true
    }
    const takes = { 'pack-ready': 800, 'make-faster': 780, 'several-at-once': 1290 }
    const steps = async (key, holds, first) => {
      if (!(await turn(key, first))) return
      for (const [n, hold] of holds.entries()) {
        const part = app.next()
        if (over || !part) return
        await hit(part)
        if (over) return
        app.step()
        const works = n === holds.length - 1 ? takes[key] ?? 0 : 0
        if (works) await wait(works)
        if (!over && n === holds.length - 1 && lastSays[key]) say(lastSays[key])
        await wait(hold - works + more / 2)
      }
    }
    const wear = async (id, time) => {
      if (over) return
      const ready = app.visit(null)
      if (id !== 'app') app.prepare()
      await hit(tiles.find((b) => b.dataset.theme === id), ready)
      if (over) return
      app.theme(id)
      show()
      say(id === 'app' ? 'Back to the app’s own colors.' : `${themes[id]}. There are 39 themes.`)
      await wait(time + more)
    }
    const key = (name) => (graphKey.hidden ? app.part(name) : graphKey)
    hand.style.transform = `translate(${at[0]}px,${at[1]}px)`
    hand.classList.add('on')
    app.lay()
    app.ahead('home')
    await wait(more ? 500 : 260)
    await turn('plus-upsell', 600)
    await turn('ads', 1150)
    app.ahead('home')
    await turn('news', 850)
    await turn('hosting-promo', 750)
    await wear('cherry-grove', 1050)
    app.ahead('project')
    await wear('app', 650)
    await turn('gallery-background', 850)
    await steps('app-size', [250, 800], 650)
    await turn('app-size', 350, false)
    if (await turn('dependencies', 800)) {
      await hit(key('.show-graph'))
      if (!over) {
        app.graph()
        say(graphSays)
        await wait(750)
        if (!over) await pull(app.node('Sodium'), 150, 105, 800)
        await wait(500)
      }
      await hit(key('.graph .close'))
      if (app.state().graph) app.close()
      if (over && status.textContent === graphSays) say(says.dependencies[0])
      await wait(350)
    }
    app.ahead('instance')
    await turn('activity', 850)
    await steps('pack-content', [], 1200)
    if (await turn('mod-problems', 850)) {
      await hit(app.part('.turn-on'))
      if (!over) app.fix()
      await wait(650 + more)
    }
    if (await turn('version-check', 900)) {
      await hit(key('.update-all'))
      if (!over) app.update()
      await wait(900 + more)
      if (app.state().updates === 'open') {
        await hit(app.part('.turn-all'))
        if (!over) app.part('.turn-all').click()
        await wait(450 + more)
        await hit(key('.do-update'))
        if (!over && app.state().updates === 'open') app.update()
        await wait(850 + more)
      }
      if (over && app.state().updates === 'open') app.close()
    }
    await steps('mod-settings', [900], 650)
    await steps('needed-mods', [850], 1250)
    await steps('world-backups', [600, 850], 800)
    app.ahead('home')
    await steps('world-tools', [650, 1450, 1000], 900)
    app.ahead('sky')
    await steps('instance-bin', [1200, 700, 1100], 1500)
    await steps('second-copy', [1000, 1550, 1000], 750)
    await steps('instance-account', [600, 2300], 900)
    app.ahead('sky')
    await steps('pack-ready', [850, 1450], 300)
    if (!over) {
      app.ahead('winter')
      await hit(app.part('.m-switch'), app.visit('keep-settings'))
      if (!over) app.part('.m-switch').click()
      if (!over) say('And what an update of it changes.')
      await wait(1250 + more)
      await hit(app.part('[data-do=update-pack]') ?? app.part('.m-switch'))
      if (!over) app.part('[data-do=update-pack]')?.click()
      await wait(120)
    }
    app.ahead('home')
    await steps('keep-settings', [800, 700], 700)
    app.ahead('instance')
    await steps('find-by-mod', [], 2150)
    await steps('better-export', [950], 550)
    await steps('crash-reason', [800], 1350)
    await steps('make-faster', [800, 1300], 300)
    await steps('java-help', [500, 650], 900)
    if (await turn('pack-order', 350)) {
      await hit(app.next())
      if (!over) {
        app.step()
        await wait(500 + more)
        const row = app.part('.m-grab:nth-child(3)')
        if (row && !over) await pull(row, 0, -2 * row.getBoundingClientRect().height, 620, row.firstElementChild)
        await wait(220)
      }
      if (!over && app.next()) {
        await hit(app.next())
        if (!over) app.step()
        if (!over) say(lastSays['pack-order'])
        await wait(500 + more)
      }
    }
    app.ahead('discover')
    await steps('game-ready', [], 3300)
    await steps('downloads-filter', [450, 1500], 450)
    app.ahead('add')
    await turn('downloads-filter', 550, false)
    app.ahead('home')
    await steps('several-at-once', [1850], 750)
    await steps('offline-accounts', [1300, 700, 300, 1100], 600)
    const opened = await turn('quick-search', 2050)
    if (opened && over && app.state().features.includes('quick-search')) {
      app.set('quick-search', false)
      show()
      if (status.textContent === tells['quick-search']) say(says['quick-search'][1])
    } else if (await turn('quick-search', 450, false)) {
      await hit(presetOf('default'))
      if (!over) {
        askFor('default')
        await wait(1600 + more)
        await hit(question.querySelector('.use'))
        if (over && !touched) askFor(null)
      }
      if (!over) {
        start('default')
        say('Default has all of this on, and more. Your turn.')
        await wait(700)
      }
    }
    if (over && !touched) app.point(null)
    app.letGo()
    removeEventListener('click', chosen)
    left.disconnect()
    touring = false
    hand.classList.remove('on')
    setTimeout(() => hand.remove(), 400)
    live.setAttribute('aria-live', 'polite')
  }
  const watched = (parts, time) => new Promise((done) => {
    let timer = 0
    const seen = new Map()
    const eye = new IntersectionObserver((entries) => {
      for (const entry of entries) seen.set(entry.target, entry.intersectionRatio)
      clearTimeout(timer)
      if (parts.every(([element, part]) => seen.get(element) >= part)) timer = setTimeout(() => {
        eye.disconnect()
        done()
      }, time)
    }, { threshold: parts.map(([, part]) => part) })
    for (const [element] of parts) eye.observe(element)
  })
  const begin = async () => {
    await Promise.all([pause(1100), Promise.race([world.ready, pause(4000)])])
    if (still.matches) return
    await pause(700)
    while (document.hidden) await new Promise((seen) => document.addEventListener('visibilitychange', seen, { once: true }))
    const r = panel.getBoundingClientRect()
    if (touched) return
    if (!wide.matches) {
      const [view, keys] = [place.getBoundingClientRect(), rail.getBoundingClientRect()]
      const part = small.matches ? 0.85 : 0.98
      await watched(keys.top + keys.height * part - view.bottom + view.height * 0.6 > innerHeight ? [[place, 0.75]] : [[rail, part], [place, 0.6]], 1200)
      if (!touched && !still.matches) await tour()
    } else if (r.bottom < 120 || r.top > innerHeight - 120) switches[0].classList.add('nudge')
    else await tour()
  }
  if (document.readyState === 'complete') begin()
  else addEventListener('load', begin, { once: true })
}
