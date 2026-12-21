# 07 - Self-promotion and upselling in the Modrinth App, and where a patch can hide it

Front R3, follow-up to [03-ads.md](03-ads.md). Source: `modrinth/code` at commit `1fad8eee` (2026-12-21), read locally. No web sources. "App" below means `apps/app-frontend` plus the parts of `packages/ui` it actually renders.

## Bottom line

- Promotion in the app is small and concentrated. Apart from the third-party ad there are about 15 items, most of them in two files: `App.vue` and the Hosting list page `packages/ui/.../hosting/manage/index.vue` [P1][P10].
- One value, `hasPlus` in `App.vue`, already hides the ad, the ad consent UI, the "Upgrade to Modrinth+" link (account menu and the one above the ad slot) and the wider ad sidebar. It is computed locally and sent nowhere. It does **not** touch Hosting, surveys, news or the fundraiser [P1].
- Hosting promotion can be removed while keeping Hosting for people who have a server: hide the left-nav "Modrinth Hosting" button only when the cached server list (`['servers']`) is empty, and render the empty-state sales page and "New server" button as nothing [P1][P10][P12]. Invite, play and server routes still work, because they navigate to `/hosting/manage/...` directly [P1].
- Remote-driven pieces that can change without an app update: the survey list (`api.modrinth.com/v2/surveys`), the news feed (`modrinth.com/news/feed/articles.json`), the campaign figures for the fundraiser banner, server notices on the Hosting server page (including `survey` notices that open a Tally popup on their own), and the Hosting product list [P5][P6][P7][P13][P10].
- Every proposed control point changes only local display, with two exceptions to avoid: calling `dismissNotice` (writes to the server) and calling the survey dismissal flow. Both are marked below.
- Correction to 03-ads.md: its "command palette entry" is the **account menu** entry `plus` (`App.vue:1334-1343`) [P1].

## Method

- Searched `apps/app-frontend/src` and `packages/ui/src` (sources, not locales or stories) for: `modrinth.plus`, `Modrinth+`, `midas`, `hasPlus`, `upgrade`, `premium`, `subscri`, `billing`, `purchase`, `stripe`, `hosting`, `/hosting`, `medal`, `pyro`, `tally`, `survey`, `intercom`, `campaign`, `pride`, `donat`, `news`, `notice`, and user-visible `defaultMessage` strings with "host", "server", "upgrade", "ad-free", "remove ads", "support Modrinth".
- A `packages/ui` component counts as reachable only if `apps/app-frontend` imports it, or a reachable `packages/ui` layout or component does. Checked per component (section "Reachability").
- `packages/app-lib` and `apps/app` (Rust): searched for `announcement`, `motd`, `promo`, `banner`, `marketing`, `campaign`. Nothing promotional found besides the ads plugin of 03 [P15].
- `packages/api-client` only supplies the endpoints named below; it renders nothing.

## Items

### A. Third-party ads (covered in 03-ads.md)

| # | What the user sees | Where | Condition |
|---|---|---|---|
| A1 | Ad webview, consent popup, "manage ad consent", "copy ad details", 336 px sidebar, download panel 250 px shorter | see 03 | `showAd`, `adConsentAvailable` (`App.vue:359-362`) [P1] |

Control point: force `hasPlus` (or the two computeds) as in 03, option 1. Nothing new here.

### B. Modrinth+ upsell

**B1. "Upgrade to Modrinth+" link above the ad slot.** Sidebar, bottom, every route with the sidebar. `promotion.vue:81-89` links to `https://modrinth.plus?app` [P2]. Shown with the ad: `<Promotion v-if="showAd">` (`sidebar/index.vue:160`) [P3]. Already hidden for Plus users and offline. Control point: same as A1; it goes with the ad component. Layout: none left once `<Promotion>` is gone; the paddings that make room for it are gated by `showAd` too (`sidebar/index.vue:40-45`) [P3]. Stability: medium (shell was refactored into `app/shell/`). Side effect: none.

**B2. "Upgrade to Modrinth+" in the account menu.** Click on the avatar in the left nav, entry `id: 'plus'`, `href: 'https://modrinth.plus?app'`, `shown: !hasPlus.value` (`App.vue:1334-1343`) [P1]. Already hidden for Plus users. Control point: `hasPlus`, or filter the option with `id === 'plus'` out of `modrinthAccountMenuOptions` (`App.vue:1327`). Layout: menu reflows by itself. Stability: high for the string `https://modrinth.plus?app` and the id `plus`. Side effect: none.

**B3. Sidebar width tied to the ad.** 336 px instead of 300 px for non-Plus users on windows ≥ 1136 px (`sidebar-size.ts:5-13`) [P4]. Control point: `hasPlus` passed to `useSidebarSize` (`App.vue:349`). Covered in 03.

**B4. "Modrinth+ Member" badge on user profiles.** `/user/:id` page, badge list. Shown when the viewed user has the Midas badge bit or an active Pride Midas grant (`user-profile/layout.vue:409, 889-890`); its tooltip links to `https://modrinth.com/plus` with "Click to learn more about how you can become a member" (`UserBadges.vue:180-205`) [P8]. No hidden state. Control point: drop the `link` of the `midas` badge, or the badge entry. Stability: medium. Side effect: hides a true fact about another user if the badge itself is removed; dropping only the link avoids that. Low value; suggest leaving it unless the owner wants it.

Not found in the app: "remove ads" prompts, locked-feature teasers or tooltips behind `hasPlus`, Plus modals, Plus toasts, Plus onboarding steps, Plus settings entries. The Plus checkout `PurchaseModal` exists in `packages/ui` but only the website uses it (see "Excluded").

### C. Modrinth Hosting promotion

**C1. House ad "Get your next server on Modrinth."** Sidebar ad slot, images `https://cdn.modrinth.com/hosting-oct-26-{light,dark}.webp`, links to `/hosting/manage` (`promotion.vue:90-104`) [P2]. Shown with the ad (`showAd`). Goes away with A1/B1. Stability: the image names change with each campaign; anchor on the component, not the URL.

**C2. Left-nav button "Modrinth Hosting".** Always shown, every route, for everyone (`App.vue:2087-2098`, label message `app.nav.modrinth-hosting` at `App.vue:608-611`) [P1]. No hidden state. Control point: render the `NavButton` with `to="/hosting/manage"` only when the query cache `['servers']` (key from `serverKeys.list()`, `server-queries.ts:5-6`) holds at least one server, owned or shared [P12]. The cache is filled at sign-in by `prefetchHostingData` (`App.vue:876-889`, `features/hosting/prefetch.ts:33`) [P11]. Layout: the left nav is a flex column; it reflows. Side effect: someone without a server loses the entry point to buy one, which is the goal. Owners and members keep it. Server invites, the play handler and breadcrumbs still reach `/hosting/manage/<id>` directly (`App.vue:1473`, `use-browse-breadcrumbs.ts:88`) [P1]. Stability: medium (anchor: `to="/hosting/manage"` next to `app.nav.modrinth-hosting`).

**C3. Hosting page empty state (sales page).** `/hosting/manage` when the user has no server: `ServerListEmpty` with feature list, preview, "New server" (opens checkout) and "Learn more" to `https://modrinth.com/hosting` (`hosting/manage/index.vue:144-152`; `ServerListEmpty.vue:46-58`) [P10][P9]. Signed out: same component with a sign-in button (`ServerListEmpty.vue:64-70`). Condition: `showEmptyState = !loading && owned.length === 0 && shared.length === 0 && !polling` (`index.vue:513-519`) [P10]. Control point: render `ServerListEmpty` as an empty element, or redirect `/hosting/manage` to `/` when `showEmptyState`. Layout: the page then shows nothing; a redirect is cleaner. With C2 in place the page is only reachable by typing the route or from the sidebar house ad, so this is a backstop. Stability: medium. Side effect: none for owners.

**C4. "New server" button in the Hosting list header.** Shown to users who already have a server (`index.vue:97-127`, button at 121-124) [P10]. Opens the purchase flow. Control point: hide the button. Layout: the header keeps the search field; no gap. Side effect: an owner who wants a second server must buy on the website. Mark as optional inside module C.

**C5. Purchase flow.** `ServersGuestPlanModal`, `ModrinthServersPurchaseModal` (plan, region, review; Stripe), mounted on the Hosting list page (`index.vue:7-46`); intent provider `createHostingPurchaseIntentContext` (`index.vue:682-701`) [P10]; the region step links to `https://surveys.modrinth.com/servers-region-waitlist` (`ServersPurchase1Region.vue:256`) and `ServersSpecs.vue:76` links to `https://modrinth.com/hosting#cpu-burst` [P9]. Reached only from C3, C4 and C7. Control point: none needed once C3, C4 and C7 are hidden. Stripe and Intercom are allowed by the CSP (`tauri.conf.json:106-111`) [P14].

**C6. Medal trial servers: "Upgrade" button and countdown.** Users with a free Medal trial server see `MedalServerListing` with an "Upgrade" button (`index.vue:183-189, 215-219`; `MedalServerListing.vue:132, 276-288`) and `MedalServerCountdown` on the server page (`root.vue:249`) [P10][P9][P13]. Condition: `server.is_medal`. Control point: hide the upgrade button and countdown. Side effect: real. When the trial ends the server is suspended and upgrading is the only way to keep it ("Your Medal server trial has ended ... Please upgrade to continue"). Recommend leaving C6 on by default.

**C7. "Share servers with friends" update notification and modal.** Popup notification, then `ServerSharingUpdateModal`. For users without a server but with a past `pyro` subscription it says "Get a server ..." and links to `${siteUrl}/hosting` (`use-notification.ts:28-33`; `target.ts:53-62`; `ServerSharingUpdateModal.vue:357-368`) [P16]. Condition: only when the app updated to a `0.23.*` version (`use-notification.ts:129-133`), once, stored in `localStorage['server-sharing-update-notification-shown']` (`show-notification.ts:1-20`). Dormant on 0.25. Control point: setting that localStorage key writes the app's own storage: not used. Display rule needed (do not render the notification and modal); nothing is needed on 0.25. Stability: low (one-off per release). Kept in the list because the next feature launch will likely reuse the pattern (guess).

**C8. Hosting Intercom messenger.** Support chat bubble on `/hosting*` routes for signed-in users (`App.vue:274-286`, app id `ykeritl9`; `hosting-intercom.ts:102`) [P1][P17]. A support channel for customers, not an ad; Intercom can push its own messages (guess, Intercom product behaviour). Listed under module D.

Not promotional, kept: `HostingUpdateRequired` (asks to update the app before using Hosting, `App.vue:262-267, 2239`), server manage pages, resubscribe for cancelled servers (`ServerListing.vue:229-235`), billing link for owners (`manage/layout.vue:11`), "Install to server" in Browse (`use-server-install.ts:299-307`) [P1][P9][P18].

### D. Surveys, Intercom, marketing notices, campaigns

**D1. User survey popup (Tally).** Card at the bottom right: "Take survey" / "No thanks" (`SurveyPopup.vue:197-220`), rendered in `App.vue:2199` [P5][P1]. Condition: Windows only (`SurveyPopup.vue:185-192`); fetches `https://api.modrinth.com/v2/surveys` and shows the first survey with `type === 'tally_app'`, not yet shown locally, and either `condition === 'active_player'` (an instance played within 14 days that is older than 14 days) or the user listed in `assigned_users` and not in `dismissed_users` (`SurveyPopup.vue:141-183`). Dismissal: `localStorage['survey-<id>-display']` (`SurveyPopup.vue:135-138`). The Tally script is loaded for everyone in `index.html:14` [P19]. Control point: render `SurveyPopup` as nothing, or filter the `/v2/surveys` response to `[]`. Both display-only. Do not pre-set dismissal keys: ids are unknown in advance. Layout: floating, no gap. Stability: high (`v2/surveys`, `tally_app` strings). Side effect: none. While shown it also takes an ad hold (`SurveyPopup.vue:99-131`).

**D2. Server survey notices.** On a Hosting server page, a notice with `level === 'survey'` opens a Tally popup by itself on load (`root.vue:943-945, 1027-1045, 1503-1506`) [P13]. Remote (Archon server data). Control point: drop `survey`-level notices from `surveyNotice` in display. **Do not** call `dismissNotice`: it writes to the server (`root.vue:947-961`). Stability: medium.

**D3. Hosting Intercom messenger** (C8). Control point: keep `useHostingIntercom` disabled (`enabled` false, `hosting-intercom.ts:26, 129-130, 261-275`) or hide the launcher via its CSS variables (`hosting-intercom.ts:44-50`) [P17]. Side effect: hides the only in-app support chat for server owners. Optional, default off.

**D4. Pride fundraiser banner.** Sidebar card with progress bar and supporters, opens `https://modrinth.com/pride?from=app` (`pride-fundraiser-banner.vue:33-34, 54-105`), rendered in `sidebar/index.vue:142` [P6][P3]. Condition: feature flag `pride_fundraiser` (default `true`, `use-app-settings.ts:10`) and `Date.now() < 2026-07-01` and not dismissed and `target_usd > 0` from `campaign_internal.getPride26()` (`pride-fundraiser-banner.vue:10-30`). Dismissal: `localStorage['pride-fundraiser-2026-dismissed']`. Already expired by date. The flag is a local setting the user can switch in the Feature flags tab (`feature-flag-settings.vue:35-36`) [P20]. Control point: render the banner as nothing. Setting the flag off writes the app's own storage: not used. Stability: low (per campaign); the pattern `features/campaigns/` is the anchor for future ones.

**D5. Marketing toasts.** Not found. Live notifications are handled only for shared instance invites, lock notices and `server_invite` (`App.vue:1493-1525`) [P1]; all are functional.

### E. Remote announcements

**E1. News sidebar.** "News" section with 4 article cards and "View all news" (`news-sidebar.vue:30-48`), rendered in `sidebar/index.vue:145` [P7][P3]. Source: `https://modrinth.com/news/feed/articles.json`, field `articles[]` (title, summary, link, thumbnail), first 4 shown (`news/queries.ts:14-18`) [P7]. The feed mixes product news with marketing (the website has articles such as `free-server-medal` and `carbon-ads`, from `apps/frontend/src/public/news/article/`) [P21]. No hidden state, no dismissal. Control point: hide the section, or filter articles by link or title keyword. Layout: the sidebar column just ends earlier. Stability: high for the feed URL. Side effect: loses real news (app changelogs live elsewhere, `App.vue:1897`).

**E2. Server notices (non-survey).** Banner list at the top of a Hosting server page, from `serverData.notices` (`root.vue:2-19, 943`) [P13]. Mostly service messages (maintenance, migrations); text fully remote. Recommend leaving them; they are not marketing by design.

**E3. Remote values behind other items.** Survey list (D1), campaign totals (D4), Hosting products and stock in the purchase flow (`servers-page.vue:23-26`) [P18][P10], and the ad page itself (03). The website-hosted image names of the house ad (C1) change per campaign.

**E4. Critical announcement.** On startup the app fetches `https://api.modrinth.com/appCriticalAnnouncement.json?version=<app version>` and, if it has a `header` and `body`, shows them as a critical admonition at the top of the page (`App.vue:817-829, 2223-2230`) [P23]. A safety notice, not marketing. Not hidden.

No remote config or remote feature-flag endpoint exists in the app: feature flags are local settings stored by `app-lib` (`settings.rs:88`) [P15][P20].

## Modules

Proposal judged: the five modules hold. Two changes: news is its own switch (it is also real news), and Medal trial upsell and Intercom stay opt-in because hiding them can cost the user something.

| Module | Items | Shared control point |
|---|---|---|
| (a) Third-party ads | A1, B3 | `hasPlus` or `showAd`/`adConsentAvailable` |
| (b) Modrinth+ upsell | B1, B2, (B4 link only, optional) | `hasPlus` covers B1, B2; B4 own point |
| (c) Hosting promotion, servers kept | C1, C2, C3, C4 (optional), C7, C5 implicitly; C6 opt-in | C1 via `<Promotion>`; C2 needs the `['servers']` check; C3, C4 own points; C5 needs nothing |
| (d) Surveys, Intercom, campaigns | D1, D2, D4; D3 opt-in | each own point |
| (e) Remote announcements | E1 (own switch "news"); E2 and E4 left alone | own point |

Shared control points: `hasPlus` hides A1, B1, B2, B3 and C1 at once. `<Promotion>` not rendered hides B1 and C1 together. Everything else needs its own point.

### The single value: `hasPlus`

`hasPlus = !!credentials.user && (hasMidasBadge(user) || hasActivePride26Midas(...))` (`App.vue:343-348`) [P1]. Treating it as true changes exactly:

1. `showAd` and `adConsentAvailable` false: no ad webview, no consent popup, privacy "manage ad consent" hidden, troubleshooting "copy ad details" disabled, download panel full height (`App.vue:359-362`; see 03).
2. Sidebar width fixed at 300 px (`App.vue:349`, `sidebar-size.ts:13`), and with it every reader of that width: the Intercom launcher's horizontal padding, the floating action bar's right offset, and `--right-bar-width` on the app contents and the notification panel (`App.vue:280-285, 369, 2196, 2264`). These only follow the layout.
3. Account menu entry `plus` hidden (`App.vue:1342`).
4. Prop `has-plus` passed to `AppSidebar` (`App.vue:2253`); declared but unused inside (`sidebar/index.vue:20`) [P3].

It unlocks no feature: no app code gates a function on it. It is not sent to any server and not stored. It does not change what the profile page shows: profiles compute their own `hasMidas` from server data [P8]. Risk: none found beyond the four points; but a future release may gate a real Plus feature on the same computed, so a patch should force the two derived values (`showAd`, `adConsentAvailable`) plus the sidebar argument and the menu entry, rather than `hasPlus` itself. That keeps the account state truthful to any future consumer.

### Beyond display

- `dismissNotice` (D2): server write. Do not use.
- Survey "No thanks" / opening the survey: writes only localStorage; opening Tally sends data to Tally. Do not trigger either.
- Setting `pride_fundraiser` off (D4): writes the app's own storage: not used. Display-only alternative: render the banner as nothing (D4).
- Setting `server-sharing-update-notification-shown` (C7): writes the app's own storage: not used. Display rule needed; nothing is needed on 0.25.
- Everything else in the table only changes what is rendered.

## Reachability and excluded website-only items

Reachable from the app (import chain checked): `ServerListEmpty`, `ServersGuestPlanModal`, `ModrinthServersPurchaseModal`, `ResubscribeModal`, `ServersUpgradeModalWrapper`, `MedalServerListing` (all via `ServersManagePageIndex`, imported by `platform/adapters/hosting/servers-page.vue`), `MedalServerCountdown` and `ServerNotice` (via `ServersManageRootLayout`), `ServerSharingUpdateModal` (via `features/updates/new-update-modal`), `UserBadges` (via `UserProfilePageLayout` in `pages/User.vue`), `NewsArticleCard` (via `features/news`) [P10][P13][P16][P8][P7].

Excluded, website only (not imported by the app):
- `packages/ui/src/components/billing/PurchaseModal.vue`: Modrinth+ checkout ("Subscribe to Modrinth+!").
- `packages/ui/src/components/billing/BillingChargeRow.vue`: billing history rows.
- `apps/frontend/src/components/ui/servers/marketing/MedalPlanPromotion.vue`: Medal plan promo.
- `apps/frontend/src/components/ui/AdPlaceholder.vue`: website ad slot.
- `apps/frontend/src/components/ui/AdsConsentNotification.vue`: website ad consent.
- `apps/frontend/src/pages/plus.vue`: Modrinth+ landing page.
- `apps/frontend/src/components/ui/banner/SubscriptionPaymentFailedBanner.vue`: website billing banner.
- `apps/frontend/src/plugins/promote-sign-in-oauth-provider.client.ts`: website sign-in prompt.
- `apps/frontend/src/public/promo-frame.html`: ad page, loaded remotely into the app's ad webview (03, not the app bundle).

Not promotional, excluded on purpose: onboarding checklist (create instance, sign in to Minecraft and Modrinth; `features/onboarding/checklist.vue:50-62`), Pride skins (a reward shown only to donors, `Skins.vue:296-301`), creator donation links on project pages (third-party creators), the shared instance limit notice (`pages/instance/share/index.vue:97-105`), app update toasts and changelog link [P22].

## Open questions

- Will future campaigns reuse `features/campaigns/` and a feature flag? Settles by comparing the next releases' bundles for new flags in `DEFAULT_FEATURE_FLAGS`.
- How does the installed bundle name these strings after minification? The anchors above are chosen as string literals (`https://modrinth.plus?app`, `/hosting/manage`, `app.nav.modrinth-hosting`, `v2/surveys`, `news/feed/articles.json`, `pride-fundraiser-`), but this needs a check against the 0.25.0 bundle (install-analysis front).
- Does the `['servers']` query cache exist early enough for C2 on cold start? `prefetchHostingData` runs after sign-in state is ready, so the button may appear late or flicker. Settles by a real run.
- Does Intercom deliver marketing messages to app users? Not visible in source.

## Table

| Item | Module | Control point | File:line | Stability | Side effect |
|---|---|---|---|---|---|
| Ad webview + consent | a | force `showAd`, `adConsentAvailable` false | App.vue:359-362 | medium | consent settings hidden |
| Wide ad sidebar | a | `useSidebarSize(true)` | App.vue:349; sidebar-size.ts:13 | medium | none |
| "Upgrade to Modrinth+" over ad | b | `<Promotion>` not rendered (follows `showAd`) | promotion.vue:81-89; sidebar/index.vue:160 | medium | none |
| Account menu "Upgrade to Modrinth+" | b | filter option `id: 'plus'` | App.vue:1334-1343 | high | none |
| Plus badge link on profiles | b (optional) | drop `link` of midas badge | UserBadges.vue:180-205 | medium | none if only the link goes |
| House ad Hosting image | c | `<Promotion>` not rendered | promotion.vue:90-104 | medium | none |
| Left-nav "Modrinth Hosting" | c | show only if `['servers']` cache non-empty | App.vue:2087-2098; server-queries.ts:5-6 | medium | non-owners lose the buy entry (intended) |
| Hosting empty-state sales page | c | render empty or redirect when `showEmptyState` | hosting/manage/index.vue:144-152, 513-519; ServerListEmpty.vue:46-58 | medium | none for owners |
| "New server" header button | c (optional) | hide button | hosting/manage/index.vue:121-124 | medium | owners buy more on website |
| Purchase flow | c | nothing (unreachable once above hidden) | hosting/manage/index.vue:7-46, 682-701 | n/a | none |
| Medal trial upgrade + countdown | c (opt-in) | hide upgrade button, countdown | MedalServerListing.vue:132; root.vue:249 | medium | user may lose trial server |
| "Share servers" update popup | c | display rule needed (the localStorage key writes the app's own storage: not used) | use-notification.ts:129-133; show-notification.ts:1 | low | none (dormant on 0.25) |
| Survey popup (Tally) | d | not rendered, or `/v2/surveys` → `[]` | App.vue:2199; SurveyPopup.vue:141-192 | high | none |
| Server survey notice | d | drop `level === 'survey'` in display; never call `dismissNotice` | root.vue:943-945, 1503-1506 | medium | none |
| Hosting Intercom | d (opt-in) | `enabled` false or launcher hidden | App.vue:274-286; hosting-intercom.ts:44-50, 129-130 | medium | no support chat |
| Pride fundraiser banner | d | not rendered (flag off writes the app's own storage: not used) | sidebar/index.vue:142; pride-fundraiser-banner.vue:10-30 | low | none |
| News sidebar | e (own switch) | hide section or filter feed | sidebar/index.vue:145; news/queries.ts:14 | high | loses real news |
| Server notices (other) | e (leave) | none | root.vue:2-19 | n/a | would hide service messages |
| Critical announcement | e (leave) | none, not hidden | App.vue:817-829, 2223-2230 | n/a | would hide safety notices |

## Sources

| Id | Title and URL or repo path@commit | Kind | Grade | Source date | Checked | Supports | Status |
|---|---|---|---|---|---|---|---|
| P1 | modrinth/code@1fad8eee:apps/app-frontend/src/App.vue:262-286,343-362,608-611,876-889,1327-1343,1493-1525,1897,2087-2098,2199,2239,2253 | Source code | A | 2026-12-21 | 2026-12-21 | `hasPlus`, nav button, account menu, Intercom, survey mount, notifications | verified |
| P2 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/promotion.vue:19,81-104 | Source code | A | 2026-12-21 | 2026-12-21 | Upgrade link, house ad | verified |
| P3 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/index.vue:20,40-45,142,145,160 | Source code | A | 2026-12-21 | 2026-12-21 | Sidebar slots for promotion, fundraiser, news | verified |
| P4 | modrinth/code@1fad8eee:apps/app-frontend/src/app/shell/sidebar/sidebar-size.ts:5-13 | Source code | A | 2026-12-21 | 2026-12-21 | Width tied to Plus | verified |
| P5 | modrinth/code@1fad8eee:apps/app-frontend/src/components/ui/SurveyPopup.vue:99-220 | Source code | A | 2026-12-21 | 2026-12-21 | Survey fetch, conditions, dismissal | verified |
| P6 | modrinth/code@1fad8eee:apps/app-frontend/src/features/campaigns/pride-fundraiser-banner.vue:10-105 | Source code | A | 2026-12-21 | 2026-12-21 | Fundraiser banner | verified |
| P7 | modrinth/code@1fad8eee:apps/app-frontend/src/features/news/{news-sidebar.vue:21-48, queries.ts:10-25} | Source code | A | 2026-12-21 | 2026-12-21 | News feed | verified |
| P8 | modrinth/code@1fad8eee:packages/ui/src/components/user/UserBadges.vue:180-205,440-452; packages/ui/src/layouts/shared/user-profile/layout.vue:409,889-890 | Source code | A | 2026-12-21 | 2026-12-21 | Plus badge on profiles | verified |
| P9 | modrinth/code@1fad8eee:packages/ui/src/components/{servers/server-list-empty/ServerListEmpty.vue:30-70, servers/marketing/MedalServerListing.vue:132,222,276-307, servers/ServerListing.vue:229-235, billing/ServersPurchase1Region.vue:256, billing/ServersSpecs.vue:76} | Source code | A | 2026-12-21 | 2026-12-21 | Empty state, Medal upgrade, purchase links | verified |
| P10 | modrinth/code@1fad8eee:packages/ui/src/layouts/wrapped/hosting/manage/index.vue:7-46,97-152,183-219,513-519,654-701 | Source code | A | 2026-12-21 | 2026-12-21 | Hosting list page, purchase flow | verified |
| P11 | modrinth/code@1fad8eee:apps/app-frontend/src/features/hosting/prefetch.ts:17-58 | Source code | A | 2026-12-21 | 2026-12-21 | Server list prefetch | verified |
| P12 | modrinth/code@1fad8eee:packages/ui/src/composables/server-queries.ts:5-66 | Source code | A | 2026-12-21 | 2026-12-21 | `['servers']` query key | verified |
| P13 | modrinth/code@1fad8eee:packages/ui/src/layouts/wrapped/hosting/manage/root.vue:2-19,249,943-961,1027-1045,1503-1506 | Source code | A | 2026-12-21 | 2026-12-21 | Server notices, survey notice, Medal countdown | verified |
| P14 | modrinth/code@1fad8eee:apps/app/tauri.conf.json:106-111 | Config | A | 2026-12-21 | 2026-12-21 | CSP allows Stripe, Intercom, Tally | verified |
| P15 | modrinth/code@1fad8eee:packages/app-lib/src/state/settings.rs:88; packages/app-lib/src (search) | Source code | A | 2026-12-21 | 2026-12-21 | No promo in app-lib; flags local | verified |
| P16 | modrinth/code@1fad8eee:apps/app-frontend/src/features/updates/new-update-modal/{use-notification.ts:21-150, show-notification.ts:1-20}; packages/ui/src/components/sharing/server-sharing-update/{target.ts:40-77, ServerSharingUpdateModal.vue:357-368} | Source code | A | 2026-12-21 | 2026-12-21 | Server sharing update popup | verified |
| P17 | modrinth/code@1fad8eee:packages/ui/src/composables/hosting-intercom.ts:26,44-120,129-130,261-291 | Source code | A | 2026-12-21 | 2026-12-21 | Intercom launcher, its CSS variables and `enabled` gate | verified |
| P18 | modrinth/code@1fad8eee:apps/app-frontend/src/platform/adapters/hosting/{servers-page.vue:1-36, manage/layout.vue:11-15}; packages/ui/src/layouts/shared/browse-tab/composables/use-server-install.ts:299-307 | Source code | A | 2026-12-21 | 2026-12-21 | Hosting routes, products query, functional links | verified |
| P19 | modrinth/code@1fad8eee:apps/app-frontend/index.html:14 | Source code | A | 2026-12-21 | 2026-12-21 | Tally script loaded globally | verified |
| P20 | modrinth/code@1fad8eee:apps/app-frontend/src/{composables/use-app-settings.ts:3-36, features/settings/display/feature-flag-settings.vue:35-73} | Source code | A | 2026-12-21 | 2026-12-21 | Local feature flags, `pride_fundraiser` default | verified |
| P21 | modrinth/code@1fad8eee:apps/frontend/src/public/news/article/ (folder names) | Source code | A | 2026-12-21 | 2026-12-21 | Feed contains marketing articles | verified |
| P22 | modrinth/code@1fad8eee:apps/app-frontend/src/{features/onboarding/checklist.vue:50-92, pages/Skins.vue:296-301, pages/instance/share/index.vue:97-105} | Source code | A | 2026-12-21 | 2026-12-21 | Items judged not promotional | verified |
| P23 | modrinth/code@1fad8eee:apps/app-frontend/src/App.vue:817-829,2223-2230 | Source code | A | 2026-12-21 | 2026-12-21 | Critical announcement fetched at startup and shown as an admonition | verified |
