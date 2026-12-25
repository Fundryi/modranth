const about = navigator.userAgent
const tablet = /Macintosh/.test(about) && navigator.maxTouchPoints > 1
const phone = tablet || /Android|iPhone|iPad/.test(about)
const system = phone || /CrOS/.test(about)
  ? 'windows'
  : /Macintosh/.test(about)
    ? 'macos'
    : /Linux/.test(about)
      ? /aarch64|arm/i.test(about)
        ? 'linux-arm'
        : 'linux'
      : 'windows'
document.documentElement.classList.toggle('linux', system.startsWith('linux'))
document.documentElement.dataset.guide = { '#windows': 'windows', '#linux': 'linux', '#mac': 'macos' }[location.hash] ?? system.replace('-arm', '')
const list = document.getElementById('get')
if (phone) {
  list.insertAdjacentHTML('afterbegin', `<li class="send"><button type="button" aria-live="polite"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 12V2M5.5 5.5 9 2l3.5 3.5M4 9v6h10V9"/></svg>${navigator.share ? 'Send the link to my computer' : 'Copy the link for my computer'}</button></li>`)
  document.documentElement.classList.add('phone')
} else list.prepend(list.querySelector(`[data-system="${system}"]`))
