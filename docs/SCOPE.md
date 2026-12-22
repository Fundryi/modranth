# Scope

modranth adds optional features to the Modrinth App a user already has installed, and keeps them working after the app updates itself.
It removes third-party ads and Modrinth's own upselling, and offers features ported from the `modrinth-extras` browser extension, all off by default. Windows first, then Linux and macOS.
Every feature is a module with its own switch. A module whose anchor is gone switches itself off and says so.
This document says what is in and out. How it works is in [DESIGN.md](DESIGN.md); the order of work is in [PLAN.md](PLAN.md).

## What it is, and what it is not

- It is a small native hook per OS that loads one JavaScript bundle into the app's main window at document start.
- It is a set of modules in that bundle that change what the app shows on this machine.
- It is a short-lived command-line installer that places the hook and removes it again.
- It is not a fork, a rebuilt app or a separate update channel. The user keeps the official app and its updater.
- It is not a background program. Nothing of ours runs while the app is closed.
- It is not an account tool. It never pretends the user has Modrinth+. Only two feature modules act on the account, on a click: `notifications` and `quick-actions`.
- It is not affiliated with Modrinth and ships no Modrinth branding.

## Hard rules

1. Our code runs only inside the app's own process, or as a short-lived process the user starts (installer) or the app starts (update install); no service, scheduled task, login item, file watcher or tray helper.
2. Changing the app's program files is allowed, and the user can always return to the stock app.
3. After the app updates itself, the next start on every start route (shortcut, `modrinth://` link, `.mrpack` file, the updater's relaunch, the single-instance hand-off) detects the change and re-applies, automatically or after asking, as the user set it.
4. Every module fails closed: when one of its anchors is missing it stays off, reports it, and the app runs unpatched for that feature.
5. Every module is independent: own switch, own anchors, no shared state with another module, never calls another module. `sidebar-layout` orders the cards of other modules by CSS only.
6. The hook fails closed too: on any native error it does nothing more and the app starts stock.
7. The patcher never reads or writes the app's user data: profiles, worlds, accounts, `app.db`, files in the app data folder, and the app's own `localStorage` keys and feature flags.
8. Our own settings and state live in the webview's `localStorage` under the prefix `modranth:`; that is our data stored beside the app's, not the app's data.
9. Promotion modules change local display only: no faked account state, no call that writes to Modrinth's servers (`dismissNotice`, survey dismissal and similar). They make no network requests. Feature modules read public data from `api.modrinth.com` and images from Modrinth's CDN; with the user's login they make only the calls listed in their manifest, and write only on a click. No module gets the session. No module requests the user's server list, because that response carries SFTP credentials for every server [K65]; modules read only whether the app's own loaded list is present, how many entries it has, and whether the app's request failed.
10. Removing an item also removes the space it took: no empty slot, gap, placeholder, leftover padding, divider or fade, and nothing that shows first and vanishes. A module that cannot reach that on the running app version stays off and the app shows its stock layout.
11. The critical announcement channel (`appCriticalAnnouncement.json`) is never hidden, by default or by option [P23].
12. Telemetry is never added and never ported from the extension [E10].
13. Platforms: every OS the app ships for, in the order of [PLAN.md](PLAN.md).
14. The repository is public: no personal data, no upstream source or binaries, no Modrinth branding assets.

## Promotion removal

Defaults: **on** = active after install; **opt-in** = off until the user turns it on; **option** = a checkbox under its module, off until the user turns it on; **never hidden** = no switch exists. Item ids (A1, B1, ...) follow report 07.

### Module `ads`

| Item | What the user sees today | Default | Control point | Sources |
|---|---|---|---|---|
| A1 ad webview | Native third-party ad over the bottom of the right sidebar (Windows, macOS; never created on Linux) | on | Pin `pageContext.showAds` to false; IPC answers for `plugin:ads|*` as backstop | [D1][D10][K1][K20][K50] |
| A1 consent UI | Consent popup (Manage / Reject / Accept), "manage ad consent" in Privacy, "copy ad details" in Troubleshooting | on | Pin `pageContext.adConsentAvailable` to false; answer `should_show_ads_consent_popup` with `false` | [D10][D11][K1][K44] |
| A1 slot and house ad | Reserved slot with a Modrinth Hosting picture under the ad, paddings, bottom fade, download panel 250 px shorter | on | Follows `showAds`; CSS backstop on `.ad-parent` | [D12][D13][K1][K21] |
| B3 wide sidebar | Right sidebar 336 px instead of 300 px on windows at least 1136 px wide | on | `matchMedia` shim for `(min-width: 1136px)`; CSS variable rule as fallback | [D14][K1][K23] |

### Module `plus-upsell`

| Item | What the user sees today | Default | Control point | Sources |
|---|---|---|---|---|
| B1 sidebar link | "Upgrade to Modrinth+" above the ad slot | on | CSS on `a[href="https://modrinth.plus?app"]`; also gone with `ads` | [P2][K1] |
| B2 account menu | "Upgrade to Modrinth+" entry in the avatar menu | on | Same CSS rule; a divider left doubled or dangling by the hidden entry is hidden with it; keyboard navigation of the menu skips the hidden entry | [P1][K5][K66] |
| B4 profile badge link | "Modrinth+ Member" badge tooltip links to the Plus page | option `badgeLink` (the badge stays, it is a true fact) | The link is made inert by CSS, not removed; its line in the tooltip is hidden by i18n text | [P8] |

### Module `hosting-promo`

Keeps Hosting fully usable for people who own or share a server.

| Item | What the user sees today | Default | Control point | Sources |
|---|---|---|---|---|
| C1 house ad | "Get your next server on Modrinth." picture in the ad slot | on | Gone with `ads`. With `ads` off: Windows and macOS hide only the picture, because the native ad covers the slot; Linux, which has no native ad, collapses the slot with its paddings, fade and download panel height, while the sidebar keeps its stock width (336 px on wide windows) | [P2][D1][K1] |
| C2 nav button | "Modrinth Hosting" button in the left nav, for everyone | on: hidden, and shown once the app's own server list holds a server. In doubt it shows and stays for that document: list request failed, no list after 10 seconds, or a server page was opened. Owners see it from the first paint on later starts | Root class plus CSS, from the app's account state and the length and failure of its `['servers']` query; one remembered yes-or-no value. One vanish remains: after the account lost its last server, or a switch to an account without one, the button shows once and then goes | [P1][P12][K1][K29][K67] |
| C3 sales page | Empty-state sales page on the route `/hosting/manage/` for users without a server | on when signed out, or once the app has loaded an empty list; not in the doubt cases of C2 | Router guard and redirect to `/`; DOM hide by i18n text as backstop | [P10][K1][K35] |
| C4 "New server" button | Buy button in the Hosting list header (owners only) | option `newServerButton` (hiding it makes owners buy on the website) | DOM hide by i18n text, header only | [P10][K35] |
| C5 purchase flow | Plan, region and payment dialogs | no rule of its own | Not reachable from the list page once C2 and C3 apply. In the doubt cases of C2, and by a direct link before the app has loaded an empty list, a signed-in user can reach it; server owners keep it through C4 | [P10] |
| C6 Medal trial upgrade | "Upgrade" button and countdown on free Medal trial servers | option `medalUpgrade` (the trial server is suspended without an upgrade) | CSS on the Medal listing and countdown | [P10][P13] |
| C7 "Share servers" popup | One-off update popup with a "Get a server" link (dormant on 0.25.0) | no rule in v1 | A display rule is added when a release reuses the pattern; never the app's `localStorage` key | [P16] |

### Module `nags`

| Item | What the user sees today | Default | Control point | Sources |
|---|---|---|---|---|
| D1 survey popup | Tally survey card at the bottom right (Windows only) | on | Answer `https://api.modrinth.com/v2/surveys` with `[]` | [P5][K1][K6] |
| D2 server survey | A Tally popup that opens by itself on a Hosting server page | on | `window.Tally` accessor whose `openPopup` does nothing and calls no callback, so no dismissal is sent | [P13][K1][K12] |
| D3 Intercom | Support chat bubble on Hosting pages | option `intercom` (it is the only in-app support chat) | CSS on the launcher selectors the app itself uses | [P17][K36] |
| D4 campaign banner | Fundraiser card in the sidebar (expired by date in 0.25.0) | on | CSS `:has` on the banner's `aria-label`, its divider included | [P6][K33] |
| D5 marketing toasts | None found | - | - | [P1] |

### Module `news`

| Item | What the user sees today | Default | Control point | Sources |
|---|---|---|---|---|
| E1 news sidebar | Four news cards and "View all news"; the feed mixes product news and marketing | off, opt-in (own switch; the feed also carries real product news) | Answer `https://modrinth.com/news/feed/articles.json` with `{"articles":[]}`; a divider left dangling is hidden | [P7][P21][K1][K32] |

### Never hidden

| Item | What the user sees | Why it stays | Sources |
|---|---|---|---|
| E2 server notices | Service banners on a Hosting server page | Maintenance and migration notices, not marketing | [P13] |
| E4 critical announcement | Admonition at the top of the page when Modrinth publishes one | Safety channel | [P23][K1] |
| Onboarding checklist, Pride skins for donors, creator donation links, update toasts | Functional or third-party content | Not promotion | [P22] |

## Features from `modrinth-extras`

Verdicts: **built** = a module, off by default, tested in the real app without an account [K73][K74]; **open** = waits for a decision; **P7** = needs a third-party host, after the native HTTP bridge exists; **n/a** = not applicable to the app; **app has it** = the app already does this. All built modules hook into app versions 0.25.0 and 0.25.1 [K68].

### Feature folders

| Folder | Verdict | Module, and what differs from the extension | Sources |
|---|---|---|---|
| `accent-color` | built | `themes`: custom accent colour. The app's own logo takes the colour too | [E20][E53] |
| `account` | n/a | The app has its own signed-in state and client | [E43][E55] |
| `activity` | built | `activity`: releases of the last 90 days as a small chart in the project header; hidden where it does not fit | [E22][E52] |
| `collection-download` | open (OW4) | Not built. Creating an instance ends in an app command, which no module may send [K71]. Saving the collection as a file does not work either: a page download does nothing in the app on Windows [K70] | [E23][E57] |
| `creator` | not planned | Website dashboard: revenue, payouts, analytics | [E24][E51] |
| `curseforge` | n/a | The app shows no CurseForge pages | [E25] |
| `decompilers` | built | `version-links`: "Compare" and "Decompile" open modsrc.dev in the system browser. On the version page only, not in version lists. Compares with the previous version for the same loader and game version; no choice of versions | [E26] |
| `dependencies` | built | `dependencies`: sidebar card and interactive graph, limited in depth and number of projects; it says when it is cut | [E27][E56] |
| `hosting` | app has it | `/hosting/manage` | [E28][E51] |
| `notifications` | built | `notifications`: bell in the title bar when signed in. Groups project updates, marks as read. No accept or decline for team invites; they are answered on the website. No polling | [E29][E55] |
| `platforms` | P7 | Same project on CurseForge, Hangar, SpigotMC, Smithed | [E30][E48] |
| `prompts` | n/a | Donate and Discord prompts of the extension | [E31] |
| `quick-actions` | built | `quick-actions`: one button on browse cards when signed in, to follow a project or add it to collections. No download, the app installs | [E32][E54] |
| `repository` | P7 | Stars, forks, issues of the source repo | [E33][E48] |
| `review-estimate` | n/a | Website-only page | [E34] |
| `reviews` | P7 | Reviews from ModDex, CurseForge, SpigotMC | [E35][E48] |
| `search` | built | `quick-search`: Ctrl+K palette with recent searches and up to six projects. No sort, licence or environment filters | [E36][E51] |
| `sidebar-layout` | built | `sidebar-layout`: moves and hides our own sidebar cards only, with buttons, no dragging. The app's own sections stay | [E37] |
| `snow` | built | `snow`: falling snow only, no piles and no hats. Stops in the background and with reduced motion | [E38] |
| `themes` | built | `themes`: 39 colour schemes, no theme editor. Chosen in our settings panel, not in the app's. The app's own theme setting is not touched | [E21][E53] |
| `tour` | n/a | Extension intro tour | [E39] |
| `translation` | built | `translation`: a bar on descriptions in another language, using the web view's own translator on the device. It works only where that translator is available; on the tested Windows machine it answered "unavailable" [K70], and the module then says "Not available here". Language data loads only on a click; embeds become a line of text | [E40] |
| `update-notice` | n/a | Our own notice replaces it | [E41] |
| `wrapped` | n/a | Yearly creator recap of the website | [E42] |

### Page add-ons without their own folder

| Add-on | Verdict | Module, and what differs from the extension | Sources |
|---|---|---|---|
| Gallery background | built | `gallery-background`: the featured image only, faded, without blur | [E47][E48] |
| Monetization badge | built | `project-cards`: a line in the sidebar details | [E47] |
| Modpacks card | built | `project-cards`: the 20 most downloaded modpacks that include the project | [E46] |
| Tools card | built | `project-cards`: copies packwiz, Ferium and Pakku commands, no lucy; links to slicer, modsrc and Modfolio | [E45] |
| Discord card | P7 | Server name, icon and member counts | [E44][E48] |
| Modgrade card | P7 | Modgrade score | [E44][E48] |
| Error notice | n/a | Link to the extension's issues on 5xx pages | [E16] |
| Footer badge | n/a | Extension credit in the website footer | [E16] |
| Popup search | app has it | Browse page | [E9][E54] |

With `ads` off, the native ad can cover part of the `quick-search` palette and of the `dependencies` graph.

Ports reuse the extension's logic and rewrite every anchor and the login path for the app [E6][E8][E12]. Third-party hosts are blocked by the app's CSP `connect-src` and HTTP plugin scope, which our page code cannot change; P7 adds a native HTTP bridge in the hook with its own host allowlist [E48][E49].

## Platforms and install formats

| Platform | Format | Phase | Notes | Sources |
|---|---|---|---|---|
| Windows x64 and arm64 | Official NSIS per-user installer (also what winget installs) | P0 to P3 | One proxy DLL build per architecture. Windows 11 x64: installer and all modules tested on 25H2, signed out. Windows 10: untested. arm64: not built | [U12][U26][H27][H30] |
| Windows | Custom install folder | P3 | Found through the uninstall key or given on the command line | [L14] |
| Windows | Old per-machine install | out | The official installer migrates it to per-user | [U10] |
| Linux x64 | Official AppImage | P4 | Tested, signed out. The hook lives outside the AppImage and survives its self-update. Needs glibc 2.34 or newer; arm64 is not built | [H3][H24][H31] |
| Linux x64 | Official deb and rpm | P4 | deb: tested, signed out. rpm: untested. System files are not touched, only user-level entries. These builds do not self-update in practice | [H3][U19][H31] |
| Linux | AUR `modrinth-app-bin` | P4, best effort | Repackaged official binary; not tested | [U24] |
| Linux | Flatpak | out | The environment and our `.so` must reach the sandbox; not studied; its updates are external | [U23][H25] |
| Linux | Nix, AUR `-git` | out | Read-only store or stale source builds | [U24][U25] |
| macOS universal | Official dmg (also what Homebrew installs) | P6 | Needs a test Mac; costs notarisation (owner decision) | [U12][U26] |
| Any | More than one install on one machine | out in v1 | The CLI handles one install | - |

## Non-goals

- Faking a Modrinth+ account, including rewriting the credentials or user response to set the Midas badge [K40][K41].
- Promotion removal that writes to Modrinth's servers, including `dismissNotice` and survey dismissal.
- Hiding the critical announcement.
- Telemetry, auto-update of our files, or requests to hosts other than Modrinth's before P7.
- A background process of any kind.
- A fork or rebuilt copy of the app, or a separate update channel.
- Changing the app's CSP, capabilities or Rust behaviour.
- Blocking ad hosts at OS or DNS level.
- Writing to the app's settings, feature flags, `localStorage` keys or database, even when that would be the simpler switch (the fundraiser flag, the "share servers" key).
- Shipping Modrinth logos, icons or the wordmark.
