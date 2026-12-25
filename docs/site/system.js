const about = navigator.userAgent
const root = document.documentElement
const tablet = /Macintosh/.test(about) && navigator.maxTouchPoints > 1
const phone = tablet || /Android|iPhone|iPad/.test(about)
const system = phone || /CrOS/.test(about)
  ? 'windows'
  : /Macintosh/.test(about)
    ? 'macos'
    : /Linux/.test(about)
      ? 'linux'
      : 'windows'
root.classList.toggle('linux', system === 'linux')
if (system === 'linux') {
  root.classList.toggle('arm', /aarch64|arm/i.test(about))
  navigator.userAgentData?.getHighEntropyValues(['architecture']).then(({ architecture }) => {
    if (architecture !== 'arm') return
    root.classList.add('arm')
    root.dispatchEvent(new Event('arm'))
  }, () => {})
}
root.dataset.system = system
root.dataset.guide = { '#windows': 'windows', '#linux': 'linux', '#mac': 'macos' }[location.hash] ?? system
const list = document.getElementById('get')
if (phone) {
  list.insertAdjacentHTML('afterbegin', `<li class="send"><button type="button" aria-live="polite"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 12V2M5.5 5.5 9 2l3.5 3.5M4 9v6h10V9"/></svg>${navigator.share ? 'Send the link to my computer' : 'Copy the link for my computer'}</button></li>`)
  root.classList.add('phone')
} else list.prepend(list.querySelector(`[data-system="${system}"]`))
