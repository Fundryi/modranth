{
  const about = navigator.userAgent
  const system = /Android|iPhone|iPad|CrOS/.test(about) ? 'windows' : /Macintosh/.test(about) ? 'macos' : /Linux/.test(about) ? (/aarch64|arm/i.test(about) ? 'linux-arm' : 'linux') : 'windows'
  document.querySelectorAll('.last-get li')[['windows', 'linux', 'linux-arm', 'macos'].indexOf(system)].classList.add('mine')
  document.querySelector('.last-get .mine a').prepend('Download for ')

  const themes = {
    app: ['App theme', '#27292e', '#ffffff', '#1bd96a'],
    nord: ['Nord', '#2e3440', '#eceff4', '#88c0d0'],
    dracula: ['Dracula', '#282a36', '#f8f8f2', '#bd93f9'],
    'gruvbox-dark': ['Gruvbox Dark', '#282828', '#fbf1c7', '#fabd2f'],
    'catppuccin-mocha': ['Catppuccin Mocha', '#1e1e2e', '#cdd6f4', '#cba6f7'],
    'cherry-grove': ['Cherry Grove', '#fdf2f5', '#3d1f2b', '#d94f82'],
  }
  const most = ['plus-upsell', 'hosting-promo', 'news', 'gallery-background', 'dependencies', 'activity']
  const starts = { default: ['ads', ...most], ads: most, off: [] }
  const startSays = {
    default: 'Default: no ads, offers or news. Most extras are on.',
    ads: 'Default, with ads: the same, but the ads stay. They pay mod authors too.',
    off: 'Everything off: the app as Modrinth ships it, plus one button for modranth.',
  }
  const says = {
    ads: ['The ad is gone, and the sidebar uses the space.', 'The ad is back.'],
    'plus-upsell': ['The upgrade link is gone.', 'The upgrade link is back, above the ad.'],
    'hosting-promo': ['The Hosting button is gone, top left. The ones below moved up.', 'The Hosting button is back, top left.'],
    news: ['No news cards below your friends.', 'The news cards are back.'],
    'gallery-background': ["The project's picture, faded, behind the header.", 'The header is plain again.'],
    dependencies: ['What the project needs, in the sidebar. Click Show graph to see it drawn.', 'The Dependencies card is gone.'],
    activity: ['A small chart of the releases of the last 90 days.', 'The chart is gone.'],
    'quick-search': ['Quick search. In the app, Ctrl K opens it on any page.', 'Quick search is off.'],
    snow: ['It snows.', 'It stopped snowing.'],
  }

  const all = (selector) => [...document.querySelectorAll(selector)]
  const place = document.getElementById('app')
  const panel = document.getElementById('try')
  const status = document.getElementById('status')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = matchMedia('(max-width: 699px)')
  const switches = all('.sw')
  const tiles = all('.themes button')
  let touched = false

  const crop = () => {
    if (phone.matches) place.dataset.crop = 'sidebar'
    else delete place.dataset.crop
  }
  crop()
  phone.addEventListener('change', crop)
  const app = createApp(place, { marker: true, page: 'discover' })

  const none = () => {}
  const world = window.createWorld?.() ?? { mount: none, theme: none, snow: none, burst: none, ready: false, keepClear: none, ripple: none }
  for (const part of all('[data-scene]')) if (window.createWorld?.scenes[part.dataset.scene]) world.mount(part, part.dataset.scene)
  const stacked = matchMedia('(max-width: 1199px)')
  const clear = () => world.keepClear(all(stacked.matches ? '.stick, .rail, .pane' : '.stage, .status, .rail, .pane'))
  clear()
  stacked.addEventListener('change', clear)

  let flown = -Infinity
  place.addEventListener('burst', ({ detail: { ad, away, colors } }) => {
    if (phone.matches || (!away && performance.now() - flown > 1850)) return
    if (away) flown = performance.now()
    const { left, top, width, height } = ad.getBoundingClientRect()
    world.burst({ left, top: top + height * 0.3, width, height: height * 0.4 }, colors, !away)
  })

  const say = (text) => {
    status.textContent = text
    status.classList.remove('new')
    requestAnimationFrame(() => status.classList.add('new'))
  }
  const show = () => {
    const { features, theme } = app.state()
    for (const b of switches) b.setAttribute('aria-checked', features.includes(b.dataset.key))
    for (const b of all('.rail [data-start]')) b.setAttribute('aria-pressed', switches.every((s) => features.includes(s.dataset.key) === starts[b.dataset.start].includes(s.dataset.key)))
    for (const b of tiles) {
      const on = b.dataset.theme === theme
      b.setAttribute('aria-checked', on)
      b.tabIndex = on ? 0 : -1
    }
    document.getElementById('theme-name').textContent = themes[theme][0]
    world.theme(theme)
    world.snow(features.includes('snow'))
  }
  const flip = (key, on) => {
    app.set(key, on)
    show()
    say(key === 'plus-upsell' && on && app.state().features.includes('ads') ? 'The upgrade link already went with the ad.' : says[key][on ? 0 : 1])
  }

  const near = () => {
    for (const kind of ['pointerover', 'touchstart', 'focusin']) panel.removeEventListener(kind, near)
    app.ahead()
  }
  for (const kind of ['pointerover', 'touchstart', 'focusin']) panel.addEventListener(kind, near, { passive: true })

  for (const b of switches) {
    b.addEventListener('click', () => {
      touched = true
      flip(b.dataset.key, b.getAttribute('aria-checked') !== 'true')
    })
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && app.point(b.dataset.key))
    b.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && app.point(null))
  }
  for (const b of all('[data-start]')) b.addEventListener('click', () => {
    touched = true
    for (const s of switches) app.set(s.dataset.key, starts[b.dataset.start].includes(s.dataset.key))
    show()
    say(startSays[b.dataset.start])
    if (!b.closest('.rail')) panel.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' })
  })
  tiles.forEach((b, n) => {
    const [name, back, front, accent] = themes[b.dataset.theme]
    b.style.setProperty('--b', back)
    b.style.setProperty('--f', front)
    b.style.setProperty('--a', accent)
    b.setAttribute('aria-label', name)
    b.addEventListener('click', () => {
      touched = true
      app.theme(b.dataset.theme)
      show()
      say(b.dataset.theme === 'app' ? "The app's own colors. Themes are off until you pick one." : `${name}. The whole app changes color, and there are 39 themes.`)
    })
    b.addEventListener('pointerenter', app.prepare)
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
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') app.close()
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && app.state().features.includes('quick-search')) {
      e.preventDefault()
      app.search(true)
    }
  })
  for (const d of all('.faq details')) d.addEventListener('toggle', () => {
    const r = d.getBoundingClientRect()
    if (d.open) world.ripple(r.left + 40, r.top + 24)
  })
  show()

  const begin = async () => {
    const pause = (ms) => new Promise((done) => setTimeout(done, ms))
    await Promise.all([pause(1500), Promise.race([world.ready, pause(4000)])])
    if (touched || document.hidden || still.matches) return
    const r = panel.getBoundingClientRect()
    if (r.bottom < 120 || r.top > innerHeight - 120) return switches[0].classList.add('nudge')
    flip('ads', true)
  }
  if (document.readyState === 'complete') begin()
  else addEventListener('load', begin, { once: true })
}
