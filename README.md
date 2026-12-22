# modranth

Modular patcher for the installed [Modrinth App](https://github.com/modrinth/code). It adds optional features to the app you already have and re-applies them after the app updates itself.

Not affiliated with or endorsed by Modrinth.

## Status

Five modules (ads, Modrinth+ upselling, Hosting promotion, surveys and campaign banners, news) and a settings panel are built. Ad removal has passed in a test VM; the test run of the rest is in progress. An installer for Windows exists and is being tested. Windows only so far. There is still nothing to download.

## Goals

- Works on the stock app as installed by the official installer. No fork to maintain, no separate update channel.
- Survives app updates: each patch finds its place again, or switches itself off and says so.
- Every feature is a separate module with its own switch.
- Windows, macOS and Linux.

## Documents

- `docs/SCOPE.md` what is in and out, feature list, platforms
- `docs/DESIGN.md` architecture, hook, loader, module contract, tests and results
- `docs/PLAN.md` phases P0 to P7
- `docs/UPSTREAM.md` how to check upstream changes, on request only
- `docs/recon/` research reports and the source register
- `AGENTS.md` project rules

## License

AGPL-3.0-or-later.
