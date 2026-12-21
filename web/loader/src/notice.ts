export interface NoticeAction {
  label: string
  run(): void
}

export interface NoticeContent {
  lines: string[]
  action?: NoticeAction
}

export interface Notice {
  show(content: NoticeContent): void
}

const STYLE = `
:host{all:initial}
.panel{position:fixed;top:12px;right:12px;z-index:2147483646;max-width:360px;box-sizing:border-box;padding:10px 12px;border-radius:12px;
background:var(--color-raised-bg,#26292f);color:var(--color-base,#c3c4b3);border:1px solid var(--color-divider,#3a3e45);
box-shadow:0 4px 16px rgba(0,0,0,.35);font-family:var(--font-standard,Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Oxygen,Ubuntu,Roboto,Cantarell,Fira Sans,Droid Sans,Helvetica Neue,sans-serif);
font-size:13px;line-height:1.4}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;font-weight:600;color:var(--color-contrast,#fff)}
ul{margin:0;padding:0 0 0 16px}
li{margin:2px 0}
button{font:inherit;cursor:pointer;border:0;border-radius:8px;color:var(--color-contrast,#fff);background:var(--color-button-bg,#33363d)}
.close{padding:0 6px;background:transparent;font-size:16px;line-height:1}
.action{margin-top:8px;padding:4px 10px}
`

export function createNotice(win: Window): Notice {
  const doc = win.document
  let host: HTMLElement | null = null
  let closed = false
  let pending: NoticeContent | null = null

  const render = (content: NoticeContent) => {
    const body = doc.body
    if (!body || closed) return
    if (host) host.remove()
    host = doc.createElement('div')
    host.setAttribute('data-modranth-notice', '')
    const shadow = host.attachShadow({ mode: 'closed' })
    const style = doc.createElement('style')
    style.textContent = STYLE
    const panel = doc.createElement('div')
    panel.className = 'panel'
    panel.setAttribute('role', 'status')
    const head = doc.createElement('div')
    head.className = 'head'
    const title = doc.createElement('span')
    title.textContent = 'modranth'
    const close = doc.createElement('button')
    close.className = 'close'
    close.type = 'button'
    close.setAttribute('aria-label', 'Close')
    close.textContent = '\u00d7'
    close.addEventListener('click', () => {
      closed = true
      if (host) host.remove()
      host = null
    })
    head.append(title, close)
    const list = doc.createElement('ul')
    for (const line of content.lines) {
      const item = doc.createElement('li')
      item.textContent = line
      list.append(item)
    }
    panel.append(head, list)
    if (content.action) {
      const action = content.action
      const button = doc.createElement('button')
      button.className = 'action'
      button.type = 'button'
      button.textContent = action.label
      button.addEventListener('click', () => action.run())
      panel.append(button)
    }
    shadow.append(style, panel)
    body.append(host)
  }

  return {
    show(content) {
      if (content.lines.length === 0) return
      if (doc.body) {
        render(content)
        return
      }
      if (!pending) doc.addEventListener('DOMContentLoaded', () => pending && render(pending), { once: true })
      pending = content
    },
  }
}
