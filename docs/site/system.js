const about = navigator.userAgent
const system = /Android|iPhone|iPad|CrOS/.test(about)
  ? 'windows'
  : /Linux/.test(about)
      ? /aarch64|arm/i.test(about)
        ? 'linux-arm'
        : 'linux'
      : 'windows'
const list = document.getElementById('get')
list.prepend(list.querySelector(`[data-system="${system}"]`))
