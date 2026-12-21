# 09 - Control points an injected script can reach in the shipped app

Front R9. Static work only: nothing was run, launched or patched. Material: the 0.25.0 Windows bundle (the app UI as shipped, minified), `modrinth/code` at `1fad8eee` (newer than 0.25.0), Tauri's page scripts at the pinned revision, and newer Tauri and wry clones (`tauri@5dc4023`, `wry@53c99f5`) where the pinned copy lacks a file.

## Bottom line

- Every promotion item in 03 and 07 has a control point that a document-start script can reach in the 0.25.0 bundle. None needs the app's files changed [K1][K2].
- `<script setup>` components are compiled with an inline render function, so component instances expose no setup bindings. `hasPlus` and `showAd` themselves are closures and unreachable [K1].
- What is reachable: the Vue app object (`#app.__vue_app__`), the root instance (`#app._vnode.component`), every value provided through `createContext` (keys are registered symbols `Symbol.for('modrinth:<name>')`), the router (`$router`), vue-i18n (`$t`, `$te`) and the TanStack Query client (string key `VUE_QUERY_CLIENT`) [K1][K2][K3][K8][K7].
- The best ads control point: `pageContext.showAds` and `pageContext.adConsentAvailable` are the SAME computed objects App.vue uses for its own watcher and the sidebar prop. Replacing their getter (`fn`) before first use takes the app's own no-ads path: no ad webview, no slot, no paddings, no consent UI, full download panel [K1][K20].
- Getting the app object before mount is possible through vue-i18n's plain assignment `app.__VUE_I18N_SYMBOL__ = ...` (a one-shot `Object.prototype` setter); that lets a module pin the computeds before any child renders. Fallback after mount: pin plus a reactivity re-trigger [K1][K2].
- IPC filter: a `window.fetch` wrapper sees every `invoke` and can answer by command name with a synthetic `Response` (`Tauri-Response: ok`, JSON `null`). All callers of the ads commands accept `null`; none assumes the webview exists [K50][K1]. The postMessage fallback cannot be filtered from the page; it must never be triggered, and its activation is detectable [K50][K57].
- The 336 px sidebar is driven by a `matchMedia('(min-width: 1136px)')` call; a `matchMedia` shim gives 300 px to every consumer, JS ones included. A CSS rule alone leaves the floating action bar and the Intercom offset at 336 px [K1][K23][K45].
- Recommended settings UI: our own panel (Shadow DOM) opened from an entry we add to the left nav; the app's settings tabs are a static array inside a closure [K37].

## 1. What an injected script can reach

### Compiled form

- The bundle uses Vue `3.5.47` (`Zc=\`3.5.47\``, asset `dist-CLqB9NMN.js`) [K2].
- `App.vue` compiles to `$4=Un({__name:\`App\`,setup(e){...` and the setup returns the render closure; components such as `promotion` end with `return(e,t)=>{let a=d(\`router-link\`);...` (asset `index-BGAN2ROx.js`) [K1]. So `instance.setupState` is empty for these components; their `ref`s and `computed`s live only in the closure.
- `__name` survives (522 names, 06 section 3), so a walk of the component tree can find a component by name (`type.__name`), and read its `props` and `provides`, but not its locals [K1][K60].

### `#app.__vue_app__`

- Set on every mount, production included: `mount(a,o,l){...c._container=a,a.__vue_app__=c,Ro(u.component)}` [K2]. `app._instance` stays `null`: the bundle never assigns it outside custom elements (no devtools hook in production) [K2]. `__vueParentComponent` and `__vnode` on DOM nodes: absent (0 hits in `dist-CLqB9NMN.js`) [K2].
- The root instance is still reachable: `render` stores `t._vnode=e` on the container, so `document.querySelector('#app')._vnode.component` is the `App` instance, and `.subTree` walks down from there [K2].
- `app.config.globalProperties`: `$router` and the getter `$route` (vue-router install: `e.config.globalProperties.$router=ke,Object.defineProperty(e.config.globalProperties,\`$route\`,...)`, asset `format-date-time-C86AbDHr.js`) [K8]; `$i18n` plus the `$t`/`$te`/... methods (vue-i18n, `globalInjection` defaults to true: `r=FZ(e.globalInjection)?e.globalInjection:!0`) [K1][K27].
- `app._context.provides` (app-level, filled by `app.use` before mount, `main.js:26-32`) [K28]:
  - `VUE_QUERY_CLIENT` (string): `var ue=\`VUE_QUERY_CLIENT\`` in `useQuery-CbyaYGX3.js` [K7].
  - Router keys: three `Symbol(\`\`)` (no description) [K8].
  - vue-i18n's own symbol and the app's `I18N_INJECTION_KEY = Symbol('i18n')` (`var Oe=Symbol(\`i18n\`)`; unregistered, but `.description === 'i18n'`) [K1][K27].
- Root instance `provides` (filled in `App.vue` setup): every `createContext` key is `Symbol.for(\`modrinth:${name}\`)` (`create-context-D7s-mWot.js`; source `packages/ui/src/providers/create-context.ts:45-47`) [K3][K26]. Names found in the bundle with `('root', ...)`: `appEvents`, `appUpdateDownloadProgress`, `auth`, `breadcrumbManager`, `contentInstall`, `debugInfoExports`, `instanceCreation`, `instanceLaunchState`, `loadingState`, `managedContentModalMemory`, `minecraftAccounts`, `modalBehavior`, `modrinthClient`, `notificationManager`, `onboardingChecklist`, `pageContext`, `popupNotificationManager`, `projectPageContext`, `serverInstall`, `serverInviteHandoff`, `serverOnboardingFlow`, `serverPlay`, `settingsActions`, `tags`, `userCountry`, `userPreferences`. `page-context-Byv8aCVC.js` is exactly `var[t,n]=e(\`root\`,\`pageContext\`)` [K4]. There is no separate ads or sidebar provider: ads state travels in `pageContext` [K25].

### Reading and replacing provided refs

- Read: yes, `.value` on any provided ref or computed.
- Replace the property on the provided object: works only for consumers that inject later; consumers destructure at setup (`const { showAds } = injectPageContext()`, `download-manager-panel.vue:37`) and App.vue's own watcher holds the computed directly [K44][K20].
- Assign `.value` on a computed without setter: no-op in production (`set value(e){this.setter&&this.setter(e)}`) [K2].
- Replace the getter: `ComputedRefImpl` keeps public fields `fn`, `dep`, `flags` (`this.fn=e,this.setter=t,...,this.dep=new An(this),...,this.flags=16`) and `Dep` has `trigger(){this.version++,On++,this.notify(e)}` [K2]. So:
  - before the computed was ever read: setting `c.fn = () => false` is enough (flag 16 = dirty, 128 = evaluated not yet set);
  - after it was read: `c.fn = () => false; c.flags = (c.flags | 16) & ~128; c.dep.trigger()` forces every subscriber (watcher, render) to re-read, and `refreshComputed` (`function wt(e)`) re-evaluates because the evaluated flag is cleared [K2]. This rests on Vue 3.5 internals; it is an anchor in its own right.
- The bundle hands the same objects out: `Ri({hierarchicalSidebarAvailable:w(!0),showAds:de,adConsentAvailable:fe,...})`, the watcher `D([Ve,de,fe],async([e,t,n])=>{if(e){if(t){await cA(!0);return}await pA(!0),n&&await cA()}},{immediate:!0})`, and the sidebar prop `"show-ad":de.value` [K1]. Source: `App.vue:359-369, 1403-1414, 2254` [K20].

### Getting the app before mount

- vue-i18n's install does `e.__VUE_I18N_SYMBOL__=s,e.provide(...)` with `e` = the app, a plain object (`c=i.app={_uid:uc++,...}`) [K1][K2]. A document-start script that defines a configurable setter `__VUE_I18N_SYMBOL__` on `Object.prototype` receives the app once, then deletes the setter and writes the value as an own property. i18n is installed before `app.mount('#app')` (`main.js:31,46`) [K28].
- With the app in hand before mount: `app._context.provides` is the prototype of the root instance's `provides` (`provides:t?t.provides:Object.create(i.provides)`), and App's `provide()` assigns with `n[e]=t` (`function Br`) [K2]. A setter for `Symbol.for('modrinth:pageContext')` defined on `app._context.provides` therefore fires when App.vue provides the page context, before any child component renders. The module pins `showAds`/`adConsentAvailable` there, before first read.
- `app.mount` is a plain property and can be wrapped to run our `ready` right after the first render.

### Router and query client

- Router: `__vue_app__.config.globalProperties.$router` gives `beforeEach`, `currentRoute`, `getRoutes()` [K8]. `createWebHistory()` (`routes.js:1,6`), so links render as `href="/hosting/manage"` [K28].
- Query client: `__vue_app__._context.provides.VUE_QUERY_CLIENT.getQueryData(['servers'])`. The list key is `list:()=>[\`servers\`]`, filled by `servers_v0.list({limit:100...})`; data shape `{ servers: [...] }` (`i.servers.filter(e=>e.status===\`available\`&&!e.is_medal)`) [K1][K29][K30]. `getQueryCache().subscribe()` notifies on change (TanStack API; not checked in the bundle).

## 2. The IPC filter

### The request (pinned Tauri)

- `invoke` calls `__TAURI_INTERNALS__.ipc`, which calls `sendIpcMessage` [K51]. That builds `fetch(convertFileSrc(cmd,'ipc'), {method:'POST', body:data, headers})` with headers `Content-Type`, `Tauri-Callback`, `Tauri-Error`, `Tauri-Invoke-Key` (`scripts_ipc-protocol.js:29-41`) [K50]. `fetch` is the global, looked up at call time [K50].
- URL: Windows `http://ipc.localhost/plugin%3Aads%7Cinit_ads_window` (`protocol_scheme` is `http` unless `useHttpsScheme`; the app does not set it) [K51][K52][K43]; macOS and Linux `ipc://localhost/plugin%3Aads%7Cinit_ads_window` [K51]. A wrapper recognises a command with `decodeURIComponent(new URL(url).pathname.slice(1))` when the host is `ipc.localhost` or the scheme is `ipc:`.
- Body: object payloads are `JSON.stringify`'d with `Content-Type: application/json`; `ArrayBuffer`, typed arrays and plain arrays go as `application/octet-stream` [K53]. Example for 0.25.0: `Q(\`plugin:ads|init_ads_window\`,{overrideShown:e,dpr:window.devicePixelRatio,size:sA().adSize.value})` gives the body `{"overrideShown":true,"dpr":1,"size":"large"}` [K1].
- `Tauri-Invoke-Key` is a per-run secret; the loader must never log request headers.

### The synthetic answer

- `new Response('null', { status: 200, headers: { 'Tauri-Response': 'ok', 'Content-Type': 'application/json' } })`. Tauri reads `Tauri-Response === 'ok'` to pick the success callback and parses by content type (`scripts_ipc-protocol.js:42-57`) [K50]; `invoke` then resolves with `null`. Same shape with another JSON body for any other value (for example `false`).
- Never reject: any rejection makes Tauri set `customProtocolIpcFailed = true`, replay over postMessage and use postMessage for the rest of the document (`:59-68`) [K50]. A throwing filter must fall back to the real `fetch`, not reject.

### The postMessage fallback

- Path: `window.ipc.postMessage(data)` (`:70-84`) [K50]. wry defines `window.ipc` with `Object.defineProperty(window, 'ipc', { value: Object.freeze({ postMessage: s => window.chrome.webview.postMessage(s) }) })` on Windows, the same pattern with `window.webkit.messageHandlers.ipc.postMessage` on macOS and Linux [K57]. Non-writable, non-configurable, frozen: not replaceable before or after Tauri's scripts. On Windows WebView2, `chrome.webview.postMessage` is an own property of `chrome.webview`, writable and configurable, and can be shadowed with `Object.defineProperty` (measured) [K62]. Whether `webkit.messageHandlers.ipc.postMessage` can be shadowed is not known. `__TAURI_INTERNALS__.postMessage`, `invoke`, `ipc` are non-writable too [K50][K51].
- So the filter covers only the fetch path. Detection: Tauri logs `console.warn('IPC custom protocol failed, Tauri will now use the postMessage interface instead', e)` before switching [K50]; `console.warn` is writable, so the loader can watch for that text and report "IPC filter inactive". A second check: at `ready`, the wrapper must have seen at least one `ipc` request.
- Script order: Tauri's own init scripts are prepended to any user scripts of the webview (`src_manager_webview.rs:157-224`) [K52], but wry adds them only after the controller exists. Our Windows hook adds its script inside the controller-created handler, before wry's, so it runs before Tauri's init scripts and before any page script (measured: `__TAURI_INTERNALS__` is undefined at its first line) [K62]. Because `fetch` is looked up at call time, the wrapper works whatever the order, as long as it is in place before the app's first `invoke`.

### Events and channels

- `listen(name, fn)` sends `plugin:event|listen` with body `{event, target:{kind:'Any'}, handler:<callback id>}`; the answer is the event id; `unlisten` sends `plugin:event|unlisten {event, eventId}` (bundle `async function TE(e,t,n){...Q(\`plugin:event|listen\`,...`) [K1].
- Delivery: Rust evaluates a script that calls a function defined with `Object.defineProperty(window, '<name>', { value: ... })`, which calls `__TAURI_INTERNALS__.runCallback` (`event/mod.rs:227-243`, newer clone) [K54]. Both non-writable: an event cannot be filtered on delivery. A module that must silence an event answers its `plugin:event|listen` with a fake id (a number) and also answers the matching `unlisten`. Not needed by `ads`: without the ad webview nothing emits `ads-filled` or `ads-placeholder-click`.
- Channels deliver small messages through the same callback path; large ones are fetched with the `fetchChannelDataCommand` over the same `fetch` [K50]. Not needed by any module here.

### What the frontend does with `null` (0.25.0)

| Command | Caller in the bundle | Result with `null` |
|---|---|---|
| `init_ads_window` | `cA()`; App watcher (no catch); `promotion` on mount, resize, DPR change (`function v(){c.value&&(cA(),_())}`) | resolves; return value unused |
| `hide_ads_window` | `pA(!0)` in the App watcher | unused |
| `update_ads_window_hold` | `uA` chain `lA=lA.catch(()=>{}).then(...)`; modal behaviour `Ii({...onShow:()=>dA(),onHide:()=>fA()})`, image viewer, fullscreen, survey | unused |
| `should_show_ads_consent_popup` | `try{nt(await mA())}catch(e){P(e)}`; `nt(e){if(!e){...removeNotification...;return}` | falsy: no consent popup; `false` is the cleaner answer |
| `perform_ads_consent_action` | buttons of that popup only | never reached |
| `open_ads_consent_preferences` | privacy settings `await gA().catch(o)` | unused |
| `get_ads_debug_state` | troubleshooting `let e=await _A();if(!e){...noAdLoadedTitle...;return}` | shows "no ad loaded" toast; button is disabled once `adConsentAvailable` is false |

All quoted from `index-BGAN2ROx.js` [K1]; source `App.vue:1403-1414`, `promotion.vue:60-80`, `helpers/ads.js:5-33`, `privacy-settings.vue:19,124`, `troubleshooting-settings.vue:35,187,287` [K20][K22][K24][K44]. No later code assumes the webview exists. `record_ads_click` and `open_link` are not called by the 0.25.0 UI (06 section 3) [K60].

### HTTP through the Rust plugin

- The app's API client (`TauriModrinthClient.executeRequest`) imports `fetch` from `@tauri-apps/plugin-http` (`dist-js-L40wtke_.js` is just `import{ln as e}from"./index-BGAN2ROx.js";export{e as fetch}`) [K11][K42]. Its sequence: `plugin:http|fetch {clientConfig:{method,url,headers,data,...}}` returns a `rid`; `plugin:http|fetch_send {rid}` returns `{status,statusText,url,headers,rid}`; `plugin:http|fetch_read_body {rid}` returns bytes whose last byte is 1 at the end, 0 otherwise (bundle `async function GE`) [K1]. A rewrite is possible (answer `fetch` with a private rid, then `fetch_send` and `fetch_read_body` for it, octet-stream body `[...json bytes, 0]` then `[1]`) but heavier. None of the chosen control points needs it.

## 3. Control point per item

Rule for all DOM work: never remove an element Vue owns. Vue later inserts siblings with `insertBefore(anchor)`, which throws when the anchor was removed (inference from runtime-dom). Hide with a stylesheet rule or an attribute plus a rule instead.

The stylesheet: CSP `style-src` is `'unsafe-inline' 'self'` [K43]. Tauri adds a style nonce (which would disable `'unsafe-inline'`) only when the HTML holds the style nonce token or styles have hashes [K55]; the shipped `index.html` has one nonce, on the Tally script, and no `<style>` [K9][K60]. So an injected `<style>` applies (inference; checked in the runtime list).

i18n: `__vue_app__.config.globalProperties.$t(id)` gives the text in the current language. `$te(id, 'en-US')` does not tell whether an id exists: it returns false for the app's flat dotted ids although `$t(id)` resolves them (measured on 0.24.2 and 0.25.0), because `te` only follows the dotted path while `t` falls back to a flat key lookup [K62]. The loader's existence check: an own key of `$i18n.getLocaleMessage('en-US')`, else the dotted path in it, else `$t(id)` returning a text other than the id; it passed for `app.ads-consent.title` in the P1 run [K64]. 3,943 ids survive in the bundle (06) [K60].

**A1 third-party ad webview and slot.** IPC filter on the `plugin:ads|*` commands (backstop, document start) plus the pinned `pageContext.showAds` (app capture before mount; fallback: pin and re-trigger after mount). With `showAds` false the sidebar renders no `<Promotion>` (`e.showAd?(q(),W(yA,...)):S(\`\`,!0)`), so the slot, the upgrade link, the house ad and the paddings go [K1][K21]. Backstop rule `.app-sidebar .ad-parent { display: none !important }` for the time between first render and the pin when only the post-mount path works. `.ad-parent` and `.app-sidebar` are template classes in both [K1][K21][K22].

**A1 consent UI and settings entries.** Pin `pageContext.adConsentAvailable` to false: the App watcher then never calls `init_ads_window()` for consent; privacy hides "manage ad consent" (`v-if="adConsentAvailable"`); troubleshooting disables "copy ad details". The popup itself only appears when `should_show_ads_consent_popup` is truthy or the Rust event arrives; the IPC answer `false` and the missing webview close both [K1][K20][K44].

**B3 the 336 px sidebar.** How the width reaches the DOM: `useSidebarSize` (`sA` in the bundle) computes `t=Ae(\`(min-width: ${oA}px)\`)` with `oA=1136`, `n=g(()=>t.value&&!M(e))`, `r=g(()=>n.value?336:300)` [K1][K23]. `Ae` is VueUse `useMediaQuery`, which calls `n.matchMedia(V(e))` on `window` at setup time [K2]. App.vue turns the animated width into `le=g(()=>\`${ce.value}px\`)` [K1]. Consumers:
- inline `style` `--right-bar-width` on `.app-grid-layout`, `.app-contents`, and the `NotificationPanel` root (`App.vue:2003, 2196, 2264`) [K1][K20];
- CSS that reads the variable: `.app-contents.sidebar-enabled { grid-template-columns: 1fr var(--right-bar-width) }` (`App.vue:2372`), the sidebar `w-[--right-bar-width]`, the promotion link and slot, `SurveyPopup` `right-[--right-bar-width]`, `PopupNotificationPanel`, `NotificationStack`, `FloatingActionBar` fallback [K20][K21][K31][K45];
- JS: `pageContext.floatingActionBarOffsets.right` (`g(()=>b.value?le.value:\`0px\`)`), which `FloatingActionBar` writes into its own inline `--floating-action-bar-right-offset`; the Intercom `horizontalPadding` (`sidebarWidth + 20`); the ad size `adSize` [K1][K20][K45].

A stylesheet rule `.app-grid-layout, .app-contents { --right-bar-width: 300px !important; }` beats the inline value (an important author rule wins over a normal inline declaration) and fixes the grid and the CSS consumers, but not the two JS consumers. A `matchMedia` shim that answers the exact query `(min-width: 1136px)` with `originalMatchMedia.call(window, 'not all')` (a real `MediaQueryList` that never matches) makes the composable compute 300 and `small` everywhere, JS consumers included. Recommended: the shim (module `ads`), with the CSS rule as a fallback when the shim's query was never seen by `ready`. The query string exists in the newer source as `` `(min-width: ${LARGE_SIDEBAR_MIN_WINDOW_WIDTH}px)` `` (`sidebar-size.ts:5-12`) [K23].

**B1 "Upgrade to Modrinth+" above the slot, B2 account menu entry.** One rule: `a[href="https://modrinth.plus?app"] { display: none !important; }`. B1 renders `C(\`a\`,{...href:\`https://modrinth.plus?app\`...})` [K1]; B2 is a `type:'link'` option that `TeleportOverflowMenu` renders as `v(\`a\`,...{href:a.option.disabled?void 0:a.option.href...})` (asset `TeleportOverflowMenu-mVcrJ7AF.js`) [K5]. Newer source: `promotion.vue:83`, `App.vue:1335-1342`, rendered by `ButtonMenuItem.vue:126-130` [K22][K20][K39]. Language-independent. When `ads` is on, B1 is already gone with `<Promotion>`.

**C1 Hosting house ad.** Lives inside `<Promotion>` (`img alt="Get your next server on Modrinth."` in a `router-link` to `/hosting/manage` inside `.ad-parent`) [K1]. Gone with `ads`. For `hosting-promo` with `ads` off: `.ad-parent > a[href="/hosting/manage"] { visibility: hidden }`; on Windows and macOS the ad webview covers this spot anyway.

**C2 left-nav "Modrinth Hosting".** The button is `NavButton` with `to:"/hosting/manage"` inside `.app-grid-navbar`; `NavButton` renders a `RouterLink` with class `nav-button` (`AF,{to:\`/hosting/manage\`,"is-primary":...}`) [K1][K38]. The label is a tooltip, not text. Control: a class on `<html>` set by the module from the query cache (`['servers']` has at least one server) and the rule `html:not(.modranth-has-servers) .app-grid-navbar a.nav-button[href="/hosting/manage"] { display: none !important; }`. Newer source: `App.vue:2054, 2089` [K20].

**C3 empty-state sales page.** Router guard: `$router.beforeEach(to => to.path.replace(/\/$/, '') === '/hosting/manage' && knownNoServers() ? '/' : undefined)`; the router registers the route as `/hosting/manage/` (measured) [K62]. `knownNoServers()` reads the cache; when the cache is unknown the guard lets the route through (fail open), and the DOM backstop hides `ServerListEmpty`'s root, found as the nearest container of the button whose text equals `$t('servers.list-empty.new-server-button')` [K1][K35]. Route path `/hosting/manage` is in both (06) [K60].

**C4 "New server" in the list header.** Hide the `button` whose trimmed text equals `$t('servers.manage.new-server-button')` while the route is `/hosting/manage` (attribute plus rule). Message id in the bundle: `newServerButton:{id:\`servers.manage.new-server-button\`...}`; newer source `index.vue:121-124` [K1][K35]. Caution: `servers.medal-listing.new-server-label` has the same English text; match by id-resolved text inside the header only, not anywhere on the page.

**D1 survey popup and Tally.** HTTP response rewrite on page `fetch`: `https://api.modrinth.com/v2/surveys` answered with `[]` (`application/json`). The popup uses ofetch `$fetch`, whose default instance calls `globalThis.fetch` at call time (`Cn=Sn.fetch?(...e)=>Sn.fetch(...e):...`, asset `creation-flow-modal-Bp6_-QKZ.js`); `s.find(...)` on `[]` finds nothing and nothing renders [K6][K1][K31]. No dismissal keys are written.

**D2 server survey notices.** The notice data comes through the Rust http plugin (archon client), so the cheap point is the popup itself: `window.Tally`. Both D1 and D2 open it as `window.Tally.openPopup(id, options)` (bundle: `n.Tally.openPopup(i,s)` in the survey, `.Tally` in `layout-CTlEa6rw.js` for the server page) [K1][K12][K34]. A document-start accessor `window.Tally` (get returns a proxy whose `openPopup` does nothing while the switch is on; set stores the real object) neutralises both. Assumption: `embed.js` assigns `window.Tally` with a plain assignment (not checked). The notice card with `level==='survey'` still renders; hide it only if the owner wants (selector not settled). `dismissNotice` is never called (D10).

**D3 Intercom launcher.** CSS on the selector the app itself uses: `.intercom-lightweight-app-launcher, .intercom-launcher-frame, iframe[name='intercom-launcher-frame'] { display: none !important; }` (`yd=` in the bundle; `hosting-intercom.ts:43-44`) [K1][K36]. Third-party class names: stable as long as Intercom keeps them. Opt-in (D10).

**D4 fundraiser banner.** Dead by date in 0.25.0 (`new Date(\`2026-07-01T00:00:00Z\`)`) [K1]. Rule: `.app-sidebar div:has(> section[role="link"][aria-label="Open Pride fundraiser"]) { display: none !important; }`; the `aria-label` is a fixed English string in both (bundle; `pride-fundraiser-banner.vue:59`) [K1][K33]. Future campaigns need their own anchor.

**E1 news.** HTTP response rewrite on page `fetch`: `https://modrinth.com/news/feed/articles.json` answered with `{"articles":[]}`. `news-sidebar` renders only when `U(r)&&U(r).length>0` [K1][K32]. Bundle: `await fetch(\`https://modrinth.com/news/feed/articles.json\`,{signal:e})` (global `fetch`) [K1].

**E2 server notices (non-survey).** Left alone (07). If ever needed: rewrite of the archon server response through the `plugin:http|fetch` sequence (section 2).

**V4 critical announcement.** Fetched with page `fetch` (`fetch(\`https://api.modrinth.com/appCriticalAnnouncement.json?version=${I}\`)`) [K1]. The fetch wrapper passes it through untouched; it is never in a filter list.

## 4. The rejected alternative: faking a Modrinth+ account (D11)

`credentials` is built in two steps. `plugin:mr-auth|get` returns the stored login `{ session, expires, user_id, active }` (Rust struct `ModrinthCredentials`, `mr_auth.rs:10-15`; frontend `mr_auth.ts:28-29`) [K41]. Then App.vue adds `creds.user = await get_user(creds.user_id, 'bypass')`, which is `plugin:cache|get_user {id, cacheBehaviour}` returning the Labrinth user object (`App.vue:1167-1168`, `cache.js:23-24`; bundle `e(\`plugin:cache|get_user\`,{id:t,cacheBehaviour:n})`) [K20][K41][K1]. The Midas badge is bit 0 of `user.badges`: `qY=1 ... function YY(e){return!!(e!=null&&e.badges)&&(e.badges&qY)===qY}`, source `user-campaigns.ts:3,9-11` [K1][K40]. In 0.25.0 `YY` has exactly one reader: `ae` (= `hasPlus`), which also accepts an active Pride grant from `['authenticated-user','campaigns',id]` [K1]. A rewrite would OR `1` into `badges` in the `get_user` answer for the active user id only (`get_user` serves every user the app looks up).

What it would change besides promotion: `hasPlus` feeds `useSidebarSize`, `showAd`, `adConsentAvailable`, the account-menu entry and the sidebar prop `has-plus` (07) [K61]; today no feature is gated on it, but any future Plus feature reading the same computed would switch on for a non-member, and Modrinth's server would still refuse it, giving broken UI instead of an upsell. It also puts a false badge into the app's in-memory user object, which other code may read later (not traced). The design avoids it because pinning `showAds`/`adConsentAvailable` and two rules reach the same visible result while the account state stays true (D11).

## 5. Module contract, proven on `ads` and `plus-upsell`

### Loader API

```ts
type Anchor =
  | { kind: 'ipc'; command: string }
  | { kind: 'i18n'; id: string }
  | { kind: 'route'; path: string }
  | { kind: 'component'; name: string }
  | { kind: 'selector'; css: string }
  | { kind: 'text'; value: string }
  | { kind: 'provide'; key: string; fields: string[] }
  | { kind: 'media'; query: string }

interface Facts { hookVersion: string; appVersion: string; os: 'windows' | 'macos' | 'linux' }

interface IpcCall { command: string; args: unknown }
type IpcAnswer = { value: unknown } | undefined

interface PinnableComputed { fn: () => unknown; flags: number; dep: { trigger(): void }; value: unknown }

interface StartApi {
  facts: Facts
  setting<T>(key: string, fallback: T): T
  answerIpc(command: string, answer: (call: IpcCall) => IpcAnswer): void
  answerHttp(url: string, body: unknown): void
  replaceMediaQuery(query: string, replacement: string): void
  onProvide(key: string, fn: (value: Record<string, unknown>) => void): void
  pinComputed(target: unknown, value: unknown): boolean
  wrapGlobal(name: string, wrap: (real: unknown) => unknown): void
}

interface ReadyApi extends StartApi {
  rootProvide<T>(key: string): T | undefined
  t(id: string): string
  router: { beforeEach(guard: (to: { path: string; name?: string | symbol }) => string | void): () => void }
  queryData<T>(key: readonly unknown[]): T | undefined
  onQueryChange(key: readonly unknown[], fn: () => void): () => void
  markHidden(find: () => Element[], tag: string): void
  setRootClass(name: string, on: boolean): void
  report(message: string): void
}

interface ModuleDef {
  id: string
  title: string
  description: string
  defaultOn: boolean
  verifiedOn: string[]
  anchors: Anchor[]
  stylesheet?: string
  documentStart?(api: StartApi): void
  ready?(api: ReadyApi): void
}

declare function defineModule(def: ModuleDef): ModuleDef
```

Loader duties behind this API (D9): one `fetch` wrapper with a registry (exact URL or decoded IPC command name to answer; a throwing answer is caught, the entry removed and reported, the real `fetch` called); one `matchMedia` wrapper; the one-shot `Object.prototype.__VUE_I18N_SYMBOL__` setter that captures the app, wraps `app.mount`, and turns `onProvide` into setters on `app._context.provides`; `pinComputed` (sets `fn`; if the computed was already evaluated also clears flag 128, sets 16 and calls `dep.trigger()`; returns false when the fields are missing); one `MutationObserver`; one `<style>` element; the `console.warn` watch for the postMessage fallback. Anchor checks run before `ready`: `provide` and `component` on the live tree, `i18n` as an own key of `$i18n.getLocaleMessage('en-US')` (`$te` is false for flat dotted ids, measured [K62]), `route` with `getRoutes()`, `media` against the queries seen, `ipc` and `text` by scanning the entry module's source text once (its URL is the `<script type="module">` in `index.html`; same-origin `fetch`, passed through). A `documentStart` registration is harmless when its anchor turns out missing (it never matches), so it can be live before the check; `ready` runs only for modules whose anchors all passed.

### `ads`

```ts
const quietCommands = [
  'init_ads_window',
  'hide_ads_window',
  'update_ads_window_hold',
  'open_ads_consent_preferences',
  'perform_ads_consent_action',
  'get_ads_debug_state',
  'record_ads_click',
  'open_link',
]

export default defineModule({
  id: 'ads',
  title: 'Remove ads',
  description: 'No ad webview, no ad consent prompts, normal sidebar width.',
  defaultOn: true,
  verifiedOn: ['0.25.0'],
  anchors: [
    { kind: 'ipc', command: 'plugin:ads|init_ads_window' },
    { kind: 'ipc', command: 'plugin:ads|should_show_ads_consent_popup' },
    { kind: 'provide', key: 'modrinth:pageContext', fields: ['showAds', 'adConsentAvailable'] },
    { kind: 'component', name: 'promotion' },
    { kind: 'media', query: '(min-width: 1136px)' },
    { kind: 'selector', css: '.app-sidebar' },
  ],
  stylesheet: '.app-sidebar .ad-parent{display:none!important}',
  documentStart(api) {
    for (const name of quietCommands) api.answerIpc(`plugin:ads|${name}`, () => ({ value: null }))
    api.answerIpc('plugin:ads|should_show_ads_consent_popup', () => ({ value: false }))
    api.replaceMediaQuery('(min-width: 1136px)', 'not all')
    api.onProvide('modrinth:pageContext', (ctx) => {
      api.pinComputed(ctx.showAds, false)
      api.pinComputed(ctx.adConsentAvailable, false)
    })
  },
  ready(api) {
    const ctx = api.rootProvide<Record<string, unknown>>('modrinth:pageContext')
    if (!ctx) return api.report('pageContext not provided')
    for (const field of ['showAds', 'adConsentAvailable']) {
      const ref = ctx[field] as { value: unknown }
      if (ref.value !== false && !api.pinComputed(ref, false)) api.report(`${field} could not be pinned`)
    }
  },
})
```

Assumptions behind lines of this block (unverified until the runtime checks):
- `onProvide` firing before children render rests on the `__VUE_I18N_SYMBOL__` capture and on App.vue providing `pageContext` in its own setup (bundle `Ri({...})` inside `App` setup: verified statically; firing order: not run).
- `pinComputed` on an already evaluated computed rests on Vue 3.5 internals (`fn`, `flags` bits 16 and 128, `dep.trigger`), read from the bundle, not run.
- The `component` anchor `promotion` is only present in the tree while `showAds` is true; after the pin it vanishes, so this anchor must be checked against the bundle text (`__name:\`promotion\``) rather than the live tree. Same for the `selector` anchor if the sidebar is hidden: check in the stylesheet/bundle text.
- `replaceMediaQuery` assumes VueUse calls `window.matchMedia` after our wrapper is installed (it runs in component setup, after document start: inference).
- `record_ads_click` and `open_link` answers are dead code in 0.25.0 but kept so a newer UI that calls them stays quiet.

### `plus-upsell`

```ts
export default defineModule({
  id: 'plus-upsell',
  title: 'Hide Modrinth+ upsell',
  description: 'Hides the "Upgrade to Modrinth+" links in the sidebar and the account menu.',
  defaultOn: true,
  verifiedOn: ['0.25.0'],
  anchors: [
    { kind: 'i18n', id: 'app.nav.upgrade-to-modrinth-plus' },
    { kind: 'text', value: 'https://modrinth.plus?app' },
  ],
  stylesheet: 'a[href="https://modrinth.plus?app"]{display:none!important}',
})
```

Assumptions: the account menu renders the option as an `<a>` with the literal `href` (verified in the bundle for `TeleportOverflowMenu`, not seen in a live DOM); hiding the promotion link makes its `ResizeObserver` report height 0 so the sidebar padding shrinks (inference from `he(l,()=>{u(\`upgrade-height\`,...getBoundingClientRect().height...)})`).

### Anchors and where they were found

| Module | Anchor | 0.25.0 bundle | Newer source |
|---|---|---|---|
| ads | `plugin:ads\|init_ads_window` | `index-BGAN2ROx.js` (`async function cA`) | `helpers/ads.js:5-6` |
| ads | `plugin:ads\|should_show_ads_consent_popup` | `index-BGAN2ROx.js` (`async function mA`) | `App.vue:132, 529` |
| ads | `Symbol.for('modrinth:pageContext')` with `showAds`, `adConsentAvailable` | `page-context-Byv8aCVC.js`, `index-BGAN2ROx.js` (`Ri({...showAds:de,adConsentAvailable:fe...})`) | `page-context.ts:8-9, 27-30`; `App.vue:363-366` |
| ads | component `promotion` | `index-BGAN2ROx.js` (`yA=G({__name:\`promotion\``) | `app/shell/sidebar/promotion.vue` |
| ads | query `(min-width: 1136px)` | `index-BGAN2ROx.js` (`oA=1136`, `Ae(\`(min-width: ${oA}px)\`)`) | `sidebar-size.ts:5-12` |
| ads | `.app-sidebar`, `.ad-parent` | `index-BGAN2ROx.js` (templates) | `sidebar/index.vue:95`, `promotion.vue:90` |
| plus-upsell | `app.nav.upgrade-to-modrinth-plus` | `index-BGAN2ROx.js` (`upgradeToModrinthPlus:{id:...}`) | `App.vue:653` |
| plus-upsell | `https://modrinth.plus?app` | `index-BGAN2ROx.js`, rendered via `TeleportOverflowMenu-mVcrJ7AF.js` | `promotion.vue:83`, `App.vue:1339` |

## 6. Settings storage and settings UI

### Origin and persistence

- Main webview origin: Windows `http://tauri.localhost` (custom scheme mapped to `http://<scheme>.localhost` when `use_https_scheme` is false, `src_manager_webview.rs:244-252`; the app sets no `useHttpsScheme`) [K52][K43]; macOS and Linux `tauri://localhost` (Tauri convention; not re-read here). The window label is `main` (`tauri.conf.json:82`) [K43].
- Storage location: on Windows and Linux Tauri forces the webview data directory to `app_local_data_dir()` (`manager/webview.rs:578-590`, newer clone) [K56], which for identifier `ModrinthApp` is `%LOCALAPPDATA%\ModrinthApp\EBWebView` on Windows (06 section 5) [K60][K43] and `~/.local/share/ModrinthApp` on Linux (inference). macOS uses the WKWebView default store under `~/Library/WebKit/` (guess). None of these is inside the program folder the updater replaces, so `localStorage` survives an update (inference from the paths; checked in the runtime list).
- Risk: if a future release switches to `useHttpsScheme`, the origin becomes `https://tauri.localhost` and our keys look empty: all modules fall back to defaults. Fail-safe, but the user's choices are lost.

### The app's own keys (0.25.0 bundle)

`localStorage`: `modrinth-theme`, `modrinth-preferred-dark-theme`, `modrinth-account-appearances`, `modrinth-quick-instance-count`, `modrinth-app-update-prompt-state`, `modrinth.server-icon-recents`, `pride-fundraiser-2026-dismissed`, `server-sharing-update-notification-shown`, `survey-<id>-display`, `screenshots-sort-<id>`, `hosting-skip-unknown-file-warning`, `game-awards-voting-details-dismissed`, `server-install-queue:<...>`, `server-install-queue-lock:<...>` [K1][K10]. `sessionStorage`: `modrinth:servers-purchase-intent`, `sentryReplaySession` [K10]. Intercom and Tally add their own keys (not listed). Our prefix `modranth:` collides with none; note that the app uses `modrinth:` in `sessionStorage`, one letter away, so code reviews must read the prefix carefully.

### Settings dialog

- `features/settings/app-settings-modal/index.vue:91` declares `const tabs = [...]` in `<script setup>`, `availableTabs` filters it (`:220`), and `TabbedModal` receives it as a prop (`:337-339`) [K37]. 0.25.0 has a different tab set (`troubleshooting`, `java-installations` present) than the newer source [K1]. The array is a closure; the only path to add a tab would be mutating a child's props array, which is not reactive and not stable. Not clean.
- Recommendation: our own panel, rendered in a Shadow DOM root on `document.body`, styled with the app's `--color-*` variables, opened from one entry we append to `.app-grid-navbar` (present in the bundle and in `App.vue:2054`) [K1][K20]. Appending is safe; Vue never removes foreign siblings. The panel also hosts the update prompt (D8) and the "modules skipped" notice (D13).

## 7. What the page cannot do

- Filter IPC once Tauri has switched to postMessage, or filter event deliveries (section 2) [K50][K54][K57]. The page can only detect and report it.
- Stop the ads plugin's Rust tasks (five-minute reload loop, 200 ms occlusion timer on Windows and macOS). Without an `ads-window` they have nothing to act on (guess from 03; not re-read) [K61].
- Stop the Tally script download: it is a parser-inserted `<script async>` in `index.html` [K9]. The page can only neutralise `window.Tally`. Blocking the request needs the native hook (WebView2 resource filter) or is dropped.
- Change Rust behaviour, CSP, capabilities, or anything the Rust side fetches itself (V5: no file writes either).
- Reach closures: `hasPlus`, App.vue's local refs, the settings tab array.
- Act in other webviews (`signin`, `ads-window`); by D5 the loader stays out of them.

## Summary table

| Item | Control point | Layer | Anchor(s) | In 0.25.0 bundle | In newer source | Confidence |
|---|---|---|---|---|---|---|
| A1 ad webview + slot | pin `pageContext.showAds`; IPC answers as backstop; CSS backstop | provided computed, IPC filter, CSS | `modrinth:pageContext`, `plugin:ads\|*`, `.ad-parent` | yes, `index-BGAN2ROx.js`, `page-context-Byv8aCVC.js` | `App.vue:359-366,1403-1414`; `helpers/ads.js:5-33`; `promotion.vue:90` | high (IPC), medium (pin) |
| A1 consent UI + settings | pin `adConsentAvailable`; answer `should_show_ads_consent_popup` with `false` | provided computed, IPC filter | same | yes, `index-BGAN2ROx.js` | `App.vue:362,529`; `privacy-settings.vue:124`; `troubleshooting-settings.vue:287` | high |
| B3 336 px sidebar | `matchMedia` shim; CSS variable rule as fallback | page API, CSS | `(min-width: 1136px)`, `.app-contents` | yes, `index-BGAN2ROx.js` (`oA=1136`) | `sidebar-size.ts:5-12`; `App.vue:2003,2196,2264` | medium |
| B1 upgrade link | CSS on `href` (or gone with A1) | CSS | `https://modrinth.plus?app` | yes, `index-BGAN2ROx.js` | `promotion.vue:83` | high |
| B2 account menu entry | CSS on `href` | CSS | same | yes, `TeleportOverflowMenu-mVcrJ7AF.js` | `App.vue:1335-1342`; `ButtonMenuItem.vue:126-130` | high |
| C1 house ad | gone with A1; else CSS | provided computed, CSS | `.ad-parent > a[href="/hosting/manage"]` | yes, `index-BGAN2ROx.js` | `promotion.vue:90-104` | high |
| C2 Hosting nav button | root class from query cache + CSS | query client, CSS | `VUE_QUERY_CLIENT`, `['servers']`, `.app-grid-navbar a.nav-button[href="/hosting/manage"]` | yes, `index-BGAN2ROx.js`, `useQuery-CbyaYGX3.js` | `App.vue:2054,2089`; `NavButton.vue`; `server-queries.ts:5-6` | medium |
| C3 empty-state page | router guard from cache; DOM hide backstop | router, DOM | `/hosting/manage`, `servers.list-empty.new-server-button` | yes, `index-BGAN2ROx.js` | `index.vue:144-152`; `ServerListEmpty.vue:46-58` | medium |
| C4 "New server" button | DOM hide by i18n text | DOM | `servers.manage.new-server-button` | yes, `index-BGAN2ROx.js` | `index.vue:121-124` | medium |
| D1 survey popup | rewrite `/v2/surveys` to `[]` | HTTP rewrite (page fetch) | `https://api.modrinth.com/v2/surveys` | yes, `index-BGAN2ROx.js`, `creation-flow-modal-Bp6_-QKZ.js` | `SurveyPopup.vue:5,162` | high |
| D1/D2 Tally popups | `window.Tally` accessor | page global | `Tally.openPopup` | yes, `index-BGAN2ROx.js`, `layout-CTlEa6rw.js` | `root.vue:1020-1032`; `SurveyPopup.vue` | medium |
| D3 Intercom launcher | CSS | CSS | `.intercom-lightweight-app-launcher, ...` | yes, `index-BGAN2ROx.js` | `hosting-intercom.ts:43-44` | high |
| D4 fundraiser banner | CSS `:has` on `aria-label` | CSS | `section[role="link"][aria-label="Open Pride fundraiser"]` | yes, `index-BGAN2ROx.js` | `pride-fundraiser-banner.vue:59` | high (dormant) |
| E1 news | rewrite feed to `{"articles":[]}` | HTTP rewrite (page fetch) | `https://modrinth.com/news/feed/articles.json` | yes, `index-BGAN2ROx.js` | `features/news/queries.ts:14`; `news-sidebar.vue:2` | high |
| E2 server notices | none (left alone) | - | - | - | `root.vue:2-19` | - |
| V4 critical announcement | never touched | - | `appCriticalAnnouncement.json` | yes, `index-BGAN2ROx.js` | `App.vue:818` | - |

## Runtime checks for the first prototype run

Open devtools in the main window (F12; enabled by source but untested, 06). In the Console:

1. `location.origin` shows `http://tauri.localhost` (Windows).
2. `const a = document.querySelector('#app').__vue_app__; a._instance` shows `null`; `a.config.globalProperties.$router.currentRoute.value.path` shows the current route.
3. `const r = document.querySelector('#app')._vnode.component; r.type.__name` shows `App`; `Object.keys(r.setupState).length` shows `0`.
4. `const ctx = r.provides[Symbol.for('modrinth:pageContext')]; ctx.showAds.value, typeof ctx.showAds.fn, ctx.showAds.flags, typeof ctx.showAds.dep.trigger` shows `true 'function' <number> 'function'` for a free account.
5. Pin live: `for (const c of [ctx.showAds, ctx.adConsentAvailable]) { c.fn = () => false; c.flags = (c.flags | 16) & ~128; c.dep.trigger() }`. The sidebar ad, upgrade link and house ad vanish; the ad webview hides (watcher calls `hide_ads_window`).
6. `a._context.provides.VUE_QUERY_CLIENT.getQueryData(['servers'])` shows `{ servers: [...] }` when signed in.
7. `a.config.globalProperties.$t('app.nav.modrinth-hosting')` shows the label in the current language; `'servers.manage.new-server-button' in a.config.globalProperties.$i18n.getLocaleMessage('en-US')` shows `true` (`$te` shows `false` for these ids, measured).
8. `const f = window.fetch; window.fetch = (i, o) => (console.log(String(i)), f(i, o))`, then open the settings: log lines like `http://ipc.localhost/plugin%3A...` appear.
9. Synthetic answer: `window.fetch = (i, o) => String(i).endsWith('plugin%3Aapp%7Cversion') ? Promise.resolve(new Response('"9.9.9"', { headers: { 'Tauri-Response': 'ok', 'Content-Type': 'application/json' } })) : f(i, o)`, then `await window.__TAURI_INTERNALS__.invoke('plugin:app|version')` shows `9.9.9`; no "IPC custom protocol failed" warning appears.
10. `Object.getOwnPropertyDescriptor(window, 'ipc')` shows `writable: false, configurable: false`; `Object.getOwnPropertyDescriptor(chrome.webview, 'postMessage')` shows `writable: true, configurable: true` (an own property, measured).
11. `document.head.append(Object.assign(document.createElement('style'), { textContent: '.app-sidebar{outline:3px solid red}' }))`: the outline shows (CSP allows the injected style).
12. Open the avatar menu: `document.querySelectorAll('a[href="https://modrinth.plus?app"]').length` shows `2` (menu plus sidebar link).
13. On a window wider than 1136 px: `getComputedStyle(document.querySelector('.app-contents')).getPropertyValue('--right-bar-width')` shows `336px`; after reload with the `matchMedia` shim (prototype hook) it shows `300px`.
14. With the prototype hook only: the `__VUE_I18N_SYMBOL__` setter fires once with an object that has `_context` and `mount`; the `pageContext` setter on `_context.provides` fires before the first `init_ads_window` request is logged; no `init_ads_window` request at all after the pin.
15. After `Tally` loads: `typeof window.Tally.openPopup` shows `function`, and `Object.getOwnPropertyDescriptor(window, 'Tally')` shows how `embed.js` defined it.
16. `localStorage.setItem('modranth:probe', '1')`, update the app in the VM, start again: the key is still there.

## Open questions

- Can `webkit.messageHandlers.ipc.postMessage` (macOS, Linux) be shadowed by a page script? Settled by the macOS/Linux equivalent of check 10. On Windows `chrome.webview.postMessage` can [K62].
- Does `pinComputed` after mount behave as read (no double render glitch, watchers fire once)? Settled by check 5.
- Does `embed.js` set `window.Tally` by plain assignment, so an accessor catches it? Settled by check 15 or by reading `embed.js` (third-party, not fetched).
- macOS and Linux origin and storage paths: read from source convention, not measured. Settled by checks 1 and 16 on those platforms.
- The `pinComputed` and app-capture points rest on Vue 3.5 and vue-i18n internals; a Vue or vue-i18n major update can move them. The anchor check (`fn`, `dep.trigger`, `__VUE_I18N_SYMBOL__` seen) must switch the module to its CSS and IPC backstops, not off, when only these move. Design decision for D9.
- Ad plugin Rust timers without an `ads-window`: confirm in `ads.rs` that they return early (03 implies it; not re-read here).

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| K1 | 0.25.0 Windows bundle, asset `index-BGAN2ROx.js` (App, promotion, sidebar, ads helpers, survey, news, banner, menus, storage keys) | shipped build | C | 2026-12-21 | 2026-12-21 | compiled form, quoted fragments in sections 1-6 | verified |
| K2 | 0.25.0 Windows bundle, asset `dist-CLqB9NMN.js` (Vue 3.5.47 runtime, VueUse) | shipped build | C | 2026-12-21 | 2026-12-21 | `__vue_app__`, `_vnode`, provides chain, `ComputedRefImpl`, `Dep.trigger`, `useMediaQuery` | verified |
| K3 | 0.25.0 Windows bundle, asset `create-context-D7s-mWot.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `Symbol.for(\`modrinth:${i}\`)` keys | verified |
| K4 | 0.25.0 Windows bundle, asset `page-context-Byv8aCVC.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `pageContext` key name | verified |
| K5 | 0.25.0 Windows bundle, asset `TeleportOverflowMenu-mVcrJ7AF.js` | shipped build | C | 2026-12-21 | 2026-12-21 | menu link options render as `<a href>` | verified |
| K6 | 0.25.0 Windows bundle, asset `creation-flow-modal-Bp6_-QKZ.js` | shipped build | C | 2026-12-21 | 2026-12-21 | ofetch calls `globalThis.fetch` at call time | verified |
| K7 | 0.25.0 Windows bundle, asset `useQuery-CbyaYGX3.js` | shipped build | C | 2026-12-21 | 2026-12-21 | `VUE_QUERY_CLIENT` key | verified |
| K8 | 0.25.0 Windows bundle, asset `format-date-time-C86AbDHr.js` (vue-router) | shipped build | C | 2026-12-21 | 2026-12-21 | `$router`, `$route`, `Symbol(\`\`)` keys | verified |
| K9 | 0.25.0 Windows bundle, `index.html` | shipped build | C | 2026-12-21 | 2026-12-21 | one script nonce (Tally), no `<style>` | verified |
| K10 | 0.25.0 Windows bundle, assets `queue-flush-CkStFZXo.js`, `layout-CTlEa6rw.js`, `content-page-umHayXPj.js`, `screenshots-page-Ci5ePRXi.js`, `Index-DqaeBrjc.js` | shipped build | C | 2026-12-21 | 2026-12-21 | storage keys | verified |
| K11 | 0.25.0 Windows bundle, asset `dist-js-L40wtke_.js` | shipped build | C | 2026-12-21 | 2026-12-21 | API client uses plugin-http `fetch` | verified |
| K12 | 0.25.0 Windows bundle, asset `layout-CTlEa6rw.js` | shipped build | C | 2026-12-21 | 2026-12-21 | server page reads `.Tally`, loads `embed.js` | verified |
| K20 | `modrinth/code:apps/app-frontend/src/App.vue:132,283,343-369,529,653,818,1131,1147-1168,1335-1342,1403-1414,2003,2054,2089,2196,2199,2254,2264,2372`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads state, width consumers, credentials, nav | verified |
| K21 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/index.vue:95,160`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `.app-sidebar`, `<Promotion v-if="showAd">` | verified |
| K22 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/promotion.vue:83,90`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | upgrade link, `.ad-parent` | verified |
| K23 | `modrinth/code:apps/app-frontend/src/app/shell/sidebar/sidebar-size.ts:5-12`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | 300/336/1136, `useMediaQuery` | verified |
| K24 | `modrinth/code:apps/app-frontend/src/helpers/ads.js:5-33`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | ads command wrappers | verified |
| K25 | `modrinth/code:packages/ui/src/providers/page-context.ts:5-30`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `PageContext` fields | verified |
| K26 | `modrinth/code:packages/ui/src/providers/create-context.ts:36-47`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | registered-symbol keys | verified |
| K27 | `modrinth/code:apps/app-frontend/src/plugins/i18n.ts`, `src/i18n.config.ts`, `packages/ui/src/providers/i18n.ts:11`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | vue-i18n composition mode, `Symbol('i18n')` | verified |
| K28 | `modrinth/code:apps/app-frontend/src/main.js:17-46`, `src/routes.js:1,6`, `index.html:13`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | plugin order, web history, `#app` | verified |
| K29 | `modrinth/code:packages/ui/src/composables/server-queries.ts:5-6`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `['servers']` key | verified |
| K30 | `modrinth/code:apps/app-frontend/src/features/hosting/prefetch.ts:17-37`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `{ servers }` shape, prefetch | verified |
| K31 | `modrinth/code:apps/app-frontend/src/components/ui/SurveyPopup.vue:5,162,200`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `$fetch` of `/v2/surveys` | verified |
| K32 | `modrinth/code:apps/app-frontend/src/features/news/queries.ts:14`, `news-sidebar.vue:2`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | news feed URL, empty renders nothing | verified |
| K33 | `modrinth/code:apps/app-frontend/src/features/campaigns/pride-fundraiser-banner.vue:59`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `aria-label` anchor | verified |
| K34 | `modrinth/code:packages/ui/src/layouts/wrapped/hosting/manage/root.vue:945,1020-1045`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | survey notice opens `Tally.openPopup` | verified |
| K35 | `modrinth/code:packages/ui/src/layouts/wrapped/hosting/manage/index.vue:121-124`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | "New server" button | verified |
| K36 | `modrinth/code:packages/ui/src/composables/hosting-intercom.ts:43-44`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | launcher selector | verified |
| K37 | `modrinth/code:apps/app-frontend/src/features/settings/app-settings-modal/index.vue:91,220,337-339`, `context.ts`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | static tab array | verified |
| K38 | `modrinth/code:apps/app-frontend/src/components/ui/NavButton.vue`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `RouterLink` with class `nav-button` | verified |
| K39 | `modrinth/code:packages/ui/src/components/base/buttons/button-menu/ButtonMenuItem.vue:126-130`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | link options render `<a :href>` | verified |
| K40 | `modrinth/code:apps/app-frontend/src/helpers/user-campaigns.ts:3,9-11`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | Midas bit 0 | verified |
| K41 | `modrinth/code:apps/app-frontend/src/helpers/mr_auth.ts:28-29`, `helpers/cache.js:23-24`, `packages/app-lib/src/state/mr_auth.rs:10-15`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | credentials and user commands | verified |
| K42 | `modrinth/code:packages/api-client/src/platform/tauri.ts:61-72`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | API client over plugin-http | verified |
| K43 | `modrinth/code:apps/app/tauri.conf.json:62,72,82,103-111`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | identifier, label, CSP | verified |
| K44 | `modrinth/code:apps/app-frontend/src/components/ui/download-manager/download-manager-panel.vue:37,111`, `features/settings/account/privacy-settings.vue:19,124`, `features/settings/system/troubleshooting-settings.vue:35,187,287`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | `pageContext` consumers | verified |
| K45 | `modrinth/code:packages/ui/src/components/base/FloatingActionBar.vue:88-97,327`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | JS width consumer | verified |
| K50 | `tauri-apps/tauri:crates/tauri/scripts/ipc-protocol.js:17-90` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | IPC fetch, headers, response handling, fallback | verified |
| K51 | `tauri-apps/tauri:crates/tauri/scripts/core.js:13-20,81-113` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | `convertFileSrc` URL forms, `invoke` | verified |
| K52 | `tauri-apps/tauri:crates/tauri/src/manager/webview.rs:157-224,244-252,403-416` at the pinned rev (local copy) | source | A | pinned | 2026-12-21 | script order, origin, `protocol_scheme` | verified |
| K53 | `tauri-apps/tauri:crates/tauri/scripts/process-ipc-message-fn.js`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | body encoding (newer clone) | verified |
| K54 | `tauri-apps/tauri:crates/tauri/src/event/mod.rs:227-243`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | event delivery path (newer clone) | verified |
| K55 | `tauri-apps/tauri:crates/tauri/src/manager/mod.rs:82-157`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | style nonce only when token or hashes present | verified |
| K56 | `tauri-apps/tauri:crates/tauri/src/manager/webview.rs:578-590`@5dc4023 | source | A | 2026-12-21 | 2026-12-21 | webview data dir on Windows and Linux | verified |
| K57 | `tauri-apps/wry:src/webview2/mod.rs:1001`, `src/wkwebview/mod.rs:724`, `src/webkitgtk/mod.rs:355`@53c99f5 | source | A | 2026-12-12 | 2026-12-21 | frozen `window.ipc` | verified |
| K60 | [06-installed-build.md](06-installed-build.md) sections 3 and 5 | own report | C | 2026-12-21 | 2026-12-21 | surviving names, WebView2 data folder, nonce | verified |
| K61 | [03-ads.md](03-ads.md), [07-upsell.md](07-upsell.md) | own report | A | 2026-12-21 | 2026-12-21 | item list, `hasPlus` consumers | verified |
| K62 | P0 VM run, Windows 11 25H2, app 0.24.2 and 0.25.0 | measurement | C | 2026-12-21 | 2026-12-21 | our script runs before Tauri's init scripts; `$te` false for flat dotted ids, `$t` resolves them; route `/hosting/manage/` with trailing slash; `chrome.webview.postMessage` own and writable; runtime checks 1 to 16; live sidebar DOM of 0.25.0 (inline paddings, fade height, no spacer) | verified |
| K63 | P0 ads prototype VM run, Windows 11 25H2, app 0.25.0, signed out | measurement | C | 2026-12-21 | 2026-12-21 | `pin` and `ipc-css`: no ad webview (one renderer), pin before first read, sidebar 300 px above and below 1136 px with the shim (336 px with a pin alone), paddings and fade as without ads, no pixel difference between the strategies, no flicker in a one-second series, no console error or fallback warning, settings pages | verified |
| K64 | P1 VM acceptance run of the loader and the `ads` module, Windows 11 25H2, app 0.24.2 and 0.25.0, signed out | measurement | C | 2026-12-21 | 2026-12-21 | `pin` before first read on every start; same DOM and pixels as the prototype; `ipc-css` identical with `pin` broken; one reload then stock with notice when all broken; crash-loop guard, run-stock-once; cached ready before first paint, first check about 0.1 s after; first-ever start about 9 s against about 5 s stock, another first start 5.6 s; 0.24.2 fails closed (no wide-sidebar query); i18n anchor passes; app keys untouched | verified |
| K65 | `modrinth/code:packages/api-client/src/modules/archon/types.ts:792-793,834-852`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | the server list response holds `sftp_username` and `sftp_password` per server | verified |
| K66 | `modrinth/code:packages/ui/src/components/base/buttons/button-menu/button-menu.ts:28`@1fad8eee | source | A | 2026-12-21 | 2026-12-21 | menu keyboard navigation skips items with `data-button-menu-submenu-item` | verified |
| K67 | 0.25.0 Windows bundle, assets `index-BGAN2ROx.js` and `server-queries-BBn_XJ5P.js`; `modrinth/code:apps/app-frontend/src/App.vue:876-889`@1fad8eee | shipped build | C | 2026-12-21 | 2026-12-21 | the app fetches the `['servers']` list by itself once a signed-in session is ready | verified |
