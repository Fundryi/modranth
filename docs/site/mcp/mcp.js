{
  const root = document.documentElement
  const all = (selector, from = document) => [...from.querySelectorAll(selector)]

  const choose = (key, state) => {
    const buttons = all(`[data-${key}-pick]`)
    const pick = (name) => {
      root.dataset[key] = name
      for (const b of buttons) {
        const on = b.dataset[`${key}Pick`] === name
        b.setAttribute(state, on)
        if (state === 'aria-selected') b.tabIndex = on ? 0 : -1
      }
    }
    pick(root.dataset[key])
    for (const b of buttons) {
      b.addEventListener('click', () => pick(b.dataset[`${key}Pick`]))
      if (state !== 'aria-selected') continue
      b.addEventListener('keydown', (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
        if (!step) return
        e.preventDefault()
        const next = buttons[(buttons.indexOf(b) + step + buttons.length) % buttons.length]
        next.click()
        next.focus()
      })
    }
  }
  choose('prog', 'aria-selected')
  choose('os', 'aria-pressed')

  const copy = async (button, source, keys) => {
    const said = button.textContent
    const done = await Promise.resolve(navigator.clipboard?.writeText(source.textContent)).then(() => !!navigator.clipboard, () => false)
    if (!done) getSelection().selectAllChildren(source)
    button.textContent = done ? 'Copied' : keys
    setTimeout(() => (button.textContent = said), 2000)
  }
  const keys = () => (root.dataset.os === 'macos' ? 'Press Cmd+C' : 'Press Ctrl+C')
  for (const b of all('.copy')) b.addEventListener('click', () => copy(b, b.previousElementSibling, keys()))
  for (const b of all('.m-pick')) b.addEventListener('click', () => copy(b, b.previousElementSibling, keys()))

  if (!root.classList.contains('phone')) document.querySelector(`.last-get [data-os="${root.dataset.os}"]`)?.classList.add('mine')

  for (const a of all('a[href^="#"]')) a.addEventListener('click', () => {
    const fold = document.getElementById(a.hash.slice(1))
    if (fold?.tagName === 'DETAILS') fold.open = true
  })
  if (location.hash === '#tools') document.getElementById('tools').open = true

  const load = (name) => new Promise((done, failed) => {
    const script = document.createElement('script')
    script.src = `../world/${name}.js`
    script.onload = done
    script.onerror = failed
    document.head.append(script)
  })
  const wake = async () => {
    for (const name of ['world', 'deep', 'fire', 'void', 'calm']) await load(name)
    const world = window.createWorld()
    world.mount(document.querySelector('.m-world'), 'gate')
    const mounted = new Set()
    const mount = () => {
      for (const part of all('[data-scene]')) {
        const art = part.querySelector('.art')
        if (mounted.has(part) || (art && !art.offsetHeight)) continue
        mounted.add(part)
        world.mount(part, part.dataset.scene)
      }
    }
    mount()
    matchMedia('(max-width: 699px)').addEventListener('change', mount)
    world.keepClear(all('.m-chat, .m-app, .pane'))
  }
  if (document.readyState === 'complete') wake().catch(() => {})
  else addEventListener('load', () => wake().catch(() => {}), { once: true })

  const scene = document.querySelector('.m-scene')
  const ask = scene.querySelector('.m-ask')
  const allow = ask.querySelector('span')
  const again = scene.querySelector('.m-again')
  const parts = all('[data-when]', scene)
  let clocks = []
  const end = (whole) => {
    for (const clock of clocks) clearTimeout(clock)
    clocks = []
    for (const part of parts) part.classList.add('on')
    ask.classList.toggle('gone', !whole)
    allow.classList.remove('press')
    again.textContent = whole ? 'Play' : 'Again'
  }
  const play = () => {
    for (const part of parts) part.classList.remove('on')
    ask.classList.remove('gone')
    again.textContent = 'Skip'
    const at = (ms, work) => clocks.push(setTimeout(work, ms))
    for (const part of parts) at(Number(part.dataset.when), () => part.classList.add('on'))
    at(3700, () => allow.classList.add('press'))
    at(4100, () => ask.classList.add('gone'))
    at(6600, () => end(false))
  }
  again.addEventListener('click', () => (clocks.length ? end(false) : play()))
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) end(true)
  else new IntersectionObserver(([e], eye) => {
    if (e.intersectionRatio < 0.5) return
    eye.disconnect()
    play()
  }, { threshold: 0.5 }).observe(scene)
}
