{
  const root = document.documentElement
  const about = navigator.userAgent
  const phone = (/Macintosh/.test(about) && navigator.maxTouchPoints > 1) || /Android|iPhone|iPad/.test(about)
  root.classList.add('js')
  root.classList.toggle('phone', phone)
  root.dataset.os = phone || /CrOS/.test(about) ? 'windows' : /Macintosh/.test(about) ? 'macos' : /Linux/.test(about) ? 'linux' : 'windows'
  root.dataset.prog = 'claude-code'
}
