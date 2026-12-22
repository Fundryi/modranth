import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkAnchor, chunkFiles, describeAnchor, selectorClasses, type AnchorEnv } from '../src/anchors.ts'
import type { Anchor } from '../src/api.ts'

const js = [
  'function Ve(){return D("plugin:ads|show_widget",{})}',
  'const wt={__name:`banner`,props:{}};const xt={__name:"sidebar-card"};',
  'u("div",{class:`promo-slot relative flex`,style:{paddingBottom:`calc(1rem + ${h.value}px)`}})',
].join('\n')
const css = '.promo-slot{display:flex}.side-bar .item-row{gap:4px}.side-bar-wide{width:9px}'

function env(overrides: Partial<AnchorEnv> = {}): AnchorEnv {
  return {
    bundle: { js, css, chunks: { Page: '__name:`page-header`;`plugin:page|open`', Gone: '', Unread: null } },
    querySelector: (sel) => sel === '#live-node',
    i18n: {
      messages: () => ({ 'app.widget.title': 'Widget', nested: { deep: { id: 'Deep' } } }),
      t: (id) => (id === 'app.fallback.only' ? 'Translated' : id),
    },
    routes: () => [{ path: '/hosting/manage/' }, { path: '/', name: 'Home' }],
    provided: (key) => (key === 'demo:context' ? { showWidget: {}, other: 1 } : undefined),
    mediaSeen: (query) => query.replace(/\s+/g, '') === '(min-width:900px)',
    ...overrides,
  }
}

const pass = (anchor: Anchor, e = env()) => assert.deepEqual(checkAnchor(anchor, e), { pass: true }, JSON.stringify(anchor))
const failWith = (anchor: Anchor, reason: string, e = env()) => assert.deepEqual(checkAnchor(anchor, e), { pass: false, reason }, JSON.stringify(anchor))

test('ipc and text look for the literal in the bundle text', () => {
  pass({ kind: 'ipc', command: 'plugin:ads|show_widget' })
  failWith({ kind: 'ipc', command: 'plugin:ads|hide_widget' }, 'not found')
  pass({ kind: 'text', value: 'paddingBottom:`calc(1rem + ${' })
  failWith({ kind: 'text', value: 'paddingTop:`calc(' }, 'not found')
  failWith({ kind: 'text', value: 'promo-slot' }, 'bundle text not readable', env({ bundle: null }))
})

test('an anchor with a chunk looks only in that lazy file', () => {
  pass({ kind: 'component', name: 'page-header', chunk: 'Page' })
  pass({ kind: 'ipc', command: 'plugin:page|open', chunk: 'Page' })
  failWith({ kind: 'component', name: 'page-header' }, 'not found')
  failWith({ kind: 'component', name: 'banner', chunk: 'Page' }, 'not found')
  failWith({ kind: 'text', value: 'x', chunk: 'Gone' }, 'not found')
  failWith({ kind: 'text', value: 'x', chunk: 'Unread' }, 'bundle text not readable')
  assert.notEqual(describeAnchor({ kind: 'text', value: 'x', chunk: 'Page' }), describeAnchor({ kind: 'text', value: 'x' }))
})

test('chunk names come from the file list and the import calls, without look-alikes', () => {
  const list = '["assets/Page-B-c2cfDy.js","assets/Page-CM_UrLBU.css","assets/Pages-DqaeBrjc.js","assets/MyPage-DqaeBrjc.js"];import(`./Page-DqaeBrjc.js`);import("./Page-B-c2cfDy.js")'
  assert.deepEqual(chunkFiles(list, 'Page'), ['Page-B-c2cfDy.js', 'Page-DqaeBrjc.js'])
  assert.deepEqual(chunkFiles(list, 'Version'), [])
})

test('component matches __name in every quote style', () => {
  pass({ kind: 'component', name: 'banner' })
  pass({ kind: 'component', name: 'sidebar-card' })
  failWith({ kind: 'component', name: 'bann' }, 'not found')
})

test('selector passes on a live node or when every class is in the bundle css', () => {
  pass({ kind: 'selector', css: '#live-node' })
  pass({ kind: 'selector', css: '.side-bar .item-row' })
  pass({ kind: 'selector', css: '.side-bar>a[href="https://x.test/a.b"]' })
  failWith({ kind: 'selector', css: '.side-bar .missing-row' }, 'not found')
  failWith({ kind: 'selector', css: '.side-bar-w' }, 'not found')
  failWith({ kind: 'selector', css: '.side-bar' }, 'bundle text not readable', env({ bundle: null }))
  assert.deepEqual(selectorClasses('div.mt-6:has(>h2):has(+section #x) .a-b[data-y="c.d"]'), ['mt-6', 'a-b'])
})

test('i18n uses the flat key, the dotted path, then $t', () => {
  pass({ kind: 'i18n', id: 'app.widget.title' })
  pass({ kind: 'i18n', id: 'nested.deep.id' })
  pass({ kind: 'i18n', id: 'app.fallback.only' })
  failWith({ kind: 'i18n', id: 'app.widget.missing' }, 'not found')
  failWith({ kind: 'i18n', id: 'app.widget.title' }, 'i18n not reachable', env({ i18n: null }))
})

test('route compares paths without the trailing slash, or the name', () => {
  pass({ kind: 'route', path: '/hosting/manage' })
  pass({ kind: 'route', path: '/hosting/manage/' })
  pass({ kind: 'route', path: 'Home' })
  failWith({ kind: 'route', path: '/hosting' }, 'not found')
  failWith({ kind: 'route', path: '/' }, 'router not reachable', env({ routes: () => null }))
})

test('provide needs the value and every listed field', () => {
  pass({ kind: 'provide', key: 'demo:context', fields: ['showWidget', 'other'] })
  failWith({ kind: 'provide', key: 'demo:context', fields: ['showWidget', 'gone'] }, 'fields missing: gone')
  failWith({ kind: 'provide', key: 'demo:other', fields: [] }, 'not found')
})

test('media passes only for a query the page requested', () => {
  pass({ kind: 'media', query: '(min-width: 900px)' })
  failWith({ kind: 'media', query: '(min-width: 1200px)' }, 'not found')
})
