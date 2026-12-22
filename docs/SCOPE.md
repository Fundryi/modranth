# Scope

modranth adds optional features to the Modrinth App a user already has installed, and keeps them working after the app updates itself.
v1 removes third-party ads and Modrinth's own upselling on Windows. Later phases port features of the `modrinth-extras` browser extension and add Linux and macOS.
Every feature is a module with its own switch. A module whose anchor is gone switches itself off and says so.
This document says what is in and out. How it works is in [DESIGN.md](DESIGN.md); the order of work is in [PLAN.md](PLAN.md).

## What it is, and what it is not

- It is a small native hook per OS that loads one JavaScript bundle into the app's main window at document start.
- It is a set of modules in that bundle that change what the app shows on this machine.
- It is a short-lived command-line installer that places the hook and removes it again.
- It is not a fork, a rebuilt app or a separate update channel. The user keeps the official app and its updater.
- It is not a background program. Nothing of ours runs while the app is closed.
- It is not an account tool. It never pretends the user has Modrinth+ and never writes to Modrinth's servers.
- It is not affiliated with Modrinth and ships no Modrinth branding.

## Hard rules

1. Our code runs only inside the app's own process, or as a short-lived process the user starts (installer) or the app starts (update install); no service, scheduled task, login item, file watcher or tray helper.
2. Changing the app's program files is allowed, and the user can always return to the stock app.
3. After the app updates itself, the next start on every start route (shortcut, `modrinth://` link, `.mrpack` file, the updater's relaunch, the single-instance hand-off) detects the change and re-applies, automatically or after asking, as the user set it.
4. Every module fails closed: when one of its anchors is missing it stays off, reports it, and the app runs unpatched for that feature.
5. Every module is independent: own switch, own anchors, no shared state with another module, never calls another module.
6. The hook fails closed too: on any native error it does nothing more and the app starts stock.
7. The patcher never reads or writes the app's user data: profiles, worlds, accounts, `app.db`, files in the app data folder, and the app's own `localStorage` keys and feature flags.
8. Our own settings and state live in the webview's `localStorage` under the prefix `modranth:`; that is our data stored beside the app's, not the app's data.
9. Promotion modules change local display only: no faked account state, no call that writes to Modrinth's servers (`dismissNotice`, survey dismissal and similar). Modules make no network requests. In particular no module requests the user's server list, because that response carries SFTP credentials for every server [K65]; modules read only whether the app's own loaded list is present, how many entries it has, and whether the app's request failed.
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

Verdicts: **P5** = ported in phase P5 (no third-party host); **P7** = needs a third-party host, ported after the native HTTP bridge exists; **n/a** = not applicable to the app; **app has it** = the app already does this. "First five" is the order of the first P5 ports [E21][E47][E27][E36][E29]. Cost S, M, L as judged in report 01.

### Feature folders

| Folder | What it gives | Verdict | Cost | Third-party host | Sources |
|---|---|---|---|---|---|
| `accent-color` | Custom accent colour with a contrast warning | P5, first five #1 (with `themes`) | S | no | [E20][E53] |
| `account` | Caches the signed-in user for other features | n/a: the app has its own signed-in state and client | - | no | [E43][E55] |
| `activity` | Release-per-day sparkline in the project header | P5 | S | no | [E22][E52] |
| `collection-download` | Build a `.mrpack` from a collection | P5, reshaped as "instance from collection" on the user page, using the app's import and loader data | M | no (`meta.quiltmc.org` replaced by the app's own loader data; unverified) | [E23][E57][E48] |
| `creator` | Revenue, payouts and analytics | not planned: website dashboard, would be a new app page | L | no | [E24][E51] |
| `curseforge` | "Open on Modrinth" button on CurseForge pages | n/a: the app shows no CurseForge pages | - | - | [E25] |
| `decompilers` | Decompile and compare links on versions | P5 | S | no (third parties only opened as links in the system browser) | [E26] |
| `dependencies` | Dependency card and interactive dependency graph | P5, first five #3 | M | no | [E27][E56] |
| `hosting` | Hosting servers with start, stop, restart | app has it (`/hosting/manage`) | - | - | [E28][E51] |
| `notifications` | Inbox bell with grouping and team invites | P5, first five #5, using the app's client and placed in the title bar | M | no | [E29][E55] |
| `platforms` | Same project on CurseForge, Hangar, SpigotMC, Smithed | P7 | M | yes | [E30][E48] |
| `prompts` | Donate and Discord prompts of the extension | n/a | - | - | [E31] |
| `quick-actions` | Follow and add-to-collection on browse cards (download dropped: the app installs) | P5 | M | no | [E32][E54] |
| `repository` | Stars, forks, issues of the source repo | P7 | M | yes (GitHub, GitLab, Codeberg, Bitbucket) | [E33][E48] |
| `review-estimate` | Moderation queue estimate | n/a: website-only page | - | - | [E34] |
| `reviews` | Reviews tab from ModDex, CurseForge, SpigotMC | P7 | M to L | yes | [E35][E48] |
| `search` | Ctrl+K quick search palette with recent searches | P5, first five #4, navigating to the app's browse routes | M | no | [E36][E51] |
| `sidebar-layout` | Reorder and hide sidebar cards | P5, only once two or more sidebar cards exist | M | no | [E37] |
| `snow` | Seasonal snowfall | P5, low value; logo hats dropped | S | no | [E38] |
| `themes` | Preset colour themes and a theme editor | P5, first five #1 (with `accent-color`), picker in the app's appearance settings | M | no | [E21][E53] |
| `tour` | Extension intro tour | n/a | - | - | [E39] |
| `translation` | "Translate" bar on project descriptions | P5, only where the webview exposes the on-device Translator API (unknown on WebView2; likely absent on WebKit) | M | no | [E40] |
| `update-notice` | Banner after an extension update | n/a: our own notice replaces it | - | - | [E41] |
| `wrapped` | Yearly creator recap | n/a: website dashboard feature | L | no | [E42] |

### Page add-ons without their own folder

| Add-on | What it gives | Verdict | Cost | Third-party host | Sources |
|---|---|---|---|---|---|
| Gallery background | Featured image behind the project page | P5, first five #2 | S | no (`img-src https:` allows it) | [E47][E48] |
| Monetization badge | "Monetized" in sidebar details | P5 | S | no | [E47] |
| Modpacks card | Modpacks that include the project | P5 | S | no | [E46] |
| Tools card | packwiz, ferium, pakku, lucy commands; decompile and Modfolio links | P5 | S | no | [E45] |
| Discord card | Server name, icon and member counts | P7 | S | yes (`discord.com`) | [E44][E48] |
| Modgrade card | Modgrade score | P7 | S | yes (`modgrade.com`) | [E44][E48] |
| Error notice | Link to the extension's issues on 5xx pages | n/a | - | - | [E16] |
| Footer badge | Extension credit in the website footer | n/a | - | - | [E16] |
| Popup search | Search from the toolbar popup | app has it (browse page) | - | - | [E9][E54] |

Ports reuse the extension's logic (API calls, graph, resolver, theme maths) and rewrite every anchor and the auth path for the app [E6][E8][E12]. Third-party hosts are blocked by the app's CSP `connect-src` and HTTP plugin scope, which our page code cannot change; P7 adds a native HTTP bridge in the hook with its own host allowlist [E48][E49].

## Platforms and install formats

| Platform | Format | Phase | Notes | Sources |
|---|---|---|---|---|
| Windows x64 and arm64 | Official NSIS per-user installer (also what winget installs) | P0 to P3 | One proxy DLL build per architecture. Windows 11: proven on 25H2 x64 in a test VM. Windows 10 and arm64: untested | [U12][U26][H27] |
| Windows | Custom install folder | P3 | Found through the uninstall key or given on the command line | [L14] |
| Windows | Old per-machine install | out | The official installer migrates it to per-user | [U10] |
| Linux x64 and arm64 | Official AppImage | P4 | Our hook lives outside the AppImage, so updates leave it alone | [H3][H24] |
| Linux | Official deb and rpm | P4 | System files are not touched; only user-level entries. These builds do not self-update in practice | [H3][U19] |
| Linux | AUR `modrinth-app-bin` | P4, best effort | Repackaged official binary; not tested | [U24] |
| Linux | Flatpak | out | The environment and our `.so` must reach the sandbox; not studied; its updates are external | [U23][H25] |
| Linux | Nix, AUR `-git` | out | Read-only store or stale source builds | [U24][U25] |
| macOS universal | Official dmg (also what Homebrew installs) | P6 | Needs a test Mac; costs notarisation (owner decision) | [U12][U26] |
| Any | More than one install on one machine | out in v1 | The CLI handles one install | - |

## Non-goals

- Faking a Modrinth+ account, including rewriting the credentials or user response to set the Midas badge [K40][K41].
- Anything that writes to Modrinth's servers, including `dismissNotice` and survey dismissal.
- Hiding the critical announcement.
- Telemetry or any network call of our own in v1, including auto-update of our files.
- A background process of any kind.
- A fork or rebuilt copy of the app, or a separate update channel.
- Changing the app's CSP, capabilities or Rust behaviour.
- Blocking ad hosts at OS or DNS level.
- Writing to the app's settings, feature flags, `localStorage` keys or database, even when that would be the simpler switch (the fundraiser flag, the "share servers" key).
- Shipping Modrinth logos, icons or the wordmark.
