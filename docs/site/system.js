const about = navigator.userAgent
const tablet = /Macintosh/.test(about) && navigator.maxTouchPoints > 1
const system = tablet || /Android|iPhone|iPad|CrOS/.test(about)
  ? 'windows'
  : /Macintosh/.test(about)
    ? 'macos'
    : /Linux/.test(about)
      ? /aarch64|arm/i.test(about)
        ? 'linux-arm'
        : 'linux'
      : 'windows'
const list = document.getElementById('get')
list.prepend(list.querySelector(`[data-system="${system}"]`))
