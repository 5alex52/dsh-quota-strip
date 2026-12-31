# Changelog

## 0.12.1 — 2026-12-31

DSH 0.4 support. `engines.dsh` is now `^0.4.0-rc.2`; the old
`^0.3.0-rc.1` range made the plugin manager skip the bundle on
0.4.0-rc.2 with `incompatible-version`.

- No code changes: the `shell.bottom` seat, the `credentials` service, the
  `connection` lookup and the `webServer.register` route keep their shape
  in 0.4.
- Verified on 0.4.0-rc.2: the bundle loads, `GET /quota/status.json` answers
  200 and the strip's stylesheet is injected. Tests: 56 cases.
- DSH 0.3.x is no longer admitted by the range.

## 0.12.0 — 2026-12-17

### Added

- **Normal-pace line.** Each window bar can carry a faint vertical hairline at
  the share an even pace would have spent by now — 100% spread over the
  window's own length, so a monthly window is about 3.3% a day. A `normal pace`
  switch under the card's rows turns it on; the choice is stored in the
  browser's `localStorage` and is off by default. The strip bar carries the
  same line for its shown window, and the card's hover view now accepts the
  pointer so the switch can be reached without pinning.

## 0.11.5 — 2026-12-14

DSH 0.3 support. `engines.dsh` is now `^0.3.0-rc.1`; the old
`>=0.2.0-rc.1 <0.3.0-0` range made the plugin manager skip the bundle on
0.3.0-rc.1 with `incompatible-version`.

- No code changes: the `shell.bottom` seat, the `credentials` service and the
  `webServer.register` route are unchanged in 0.3.
- Verified on 0.3.0-rc.1: the bundle loads, `GET /quota/status.json` answers
  200 and the strip's stylesheet is injected. Tests: 53 cases.
- DSH 0.2.x is no longer admitted by the range.

## 0.11.4 — 2026-12-04

### Fixed

- **The strip on a phone.** The cells were real overlap, not a wrap problem: a cell
  could shrink below its content while `white-space: nowrap` kept the text at full
  width, so the tail of one cell painted over the next. A cell now refuses to
  shrink (`flex: none`) and the row scrolls sideways, scrollbar hidden, when it
  runs out of room. Below 640 px the window name, the span and the snapshot clock
  step aside — the card still spells all three out — and the bar narrows, so
  TP / GO / OR fit a 375 px screen exactly. Verified in the Web app at 390, 375,
  360 and 320 px: no overlapping boxes at any of them.
- The mobile media query set `overflow-x: auto` on the cell row, but an inline
  `overflow: hidden` won over it and the row kept clipping. The rule now lives in
  the stylesheet alone.

### Changed

- The card's last line says how old its number is: `read 4 min ago`. The Host
  already refreshes every `refreshSeconds` (300 s) and the strip re-reads every
  30 s; what was missing was saying so, where a slow monthly wall makes the digits
  look frozen.
- A provider whose last poll failed keeps the last good number — dimmed in the
  strip, labelled in the card — instead of collapsing to a bare `?`. Retrying is
  not the same as broken, and the one usable value should not be thrown away.

## 0.11.3 — 2026-12-02

### Fixed

- The strip no longer overlaps its cells on narrow viewports (≤ 640 px). Gaps
  shrink, the progress bar narrows, and the cell row scrolls sideways with a
  hidden scrollbar instead of clipping text that has no room.

## 0.11.2 — 2026-12-02

### Added

- Plugin-card metadata in `locale/{en,ru,zh}.json`, reachable through the
  `./locale/*.json` export: the Plugins page shows a title and a description
  instead of the package id.
- A screenshot of a quota card in `assets/`, shipped in the tarball and shown
  at the top of the README on GitHub and npm.

### Fixed

- The card formats its clock and dates in `en-US`. The words around them are
  English (`resets`, `1 week`), so on a Russian or Chinese host the line read
  `resets 3 дек., 12:59`; it now reads `resets Dec 3, 12:59 PM`.

## 0.11.1 — 2026-12-02

The first version the release workflow publishes: the npm name is claimed and
its trusted publisher is configured, so a pushed tag now publishes without a
local `npm publish`.

### Changed

- `RELEASING.md` records that `dsh-quota-strip@0.0.0-stage` is npm's
  placeholder for this name, that `latest` moves to the first real version,
  and how to claim a fresh name before configuring its publisher.
- No runtime change: the strip, the route and the payload are identical to
  0.11.0.

## 0.11.0 — 2026-12-01

First public release. The package ships as `dsh-quota-strip`: the name says
what it draws — a strip of quotas at the foot of the window — and it is free on
npm, where `dsh-quota-bar` already belongs to another project (published
27 October 2026).

### Changed — breaking

- The npm name, the client module id, the injected stylesheet id and the mount
  key in your `cordis.patch.yml` are all `dsh-quota-strip` now. The plugin row
  id stays `quota` and the route stays `/quota/status.json`; the payload and
  the client markup are unchanged, so the rename is the only thing to notice.
- Provider-module warnings are tagged `quota-strip:`, and the optional
  `x-client` header helper documents `quota-strip`.

## 0.10.0 — 2026-12-01

The package is called `dsh-quota-bar` again: the name says what it draws, a bar
of quotas, rather than where one vendor happened to put it.

### Changed — breaking

- The npm name, the plugin id the bundle registers, the sheet id it injects and
  the mount key in your `cordis.patch.yml` are all `dsh-quota-bar` now. The
  config entry has to be renamed with them: a mount block still named
  `dsh-touchbar-quota` will not resolve.
- The log tag on provider warnings is `quota-bar:`, and the optional
  `x-client` header helper documents `quota-bar`.
- Nothing on the wire moved: the route (`/quota/status.json`), the payload and
  the client's markup are unchanged, so a rename is the only thing to notice.

## 0.9.2 — 2026-12-01

A cell says how much of its window is left, not only how much is spent.

### Added

- The span after the number — `· 35m`, `· 5h`, `· 2d` — is the time that window
  still has. It is read from the `reset` the adapter already reported, measured
  on the client's clock and cut to three characters, so the cell keeps its 21 px
  height and its R8 contour. It was already on the wire for the card; the strip
  just had no room for the moment itself.
- The card keeps the exact moment (`resets Dec 5, 14:30`): the cell answers how
  urgent it is, the card answers when.

### Changed

- A provider that reports no reset, and a window that has already turned over,
  draw no span and look exactly as they did before.

## 0.9.1 — 2026-12-01

The cells get room to breathe, and every rounded shape now sits on the shell's
radius scale.

### Changed

- A cell carries 4 px above and below and 8 px at the sides, which leaves it
  21 px tall: the compact-control band, so it takes R8 (`--dsw-radius-sm`)
  instead of the R4 an 18 px row got. The gap between cells grew to 24 px so two
  hover washes never meet, and the wash is the cell's own contour.
- The bars are true capsules — `999px` with `corner-shape: round`. The theme
  bends every rounded surface along `superellipse(1.5)`, which squares off a
  2 px cap on a 4 px track; opting out restores the round ends and changes no
  geometry.
- The card's radius is `--dsw-radius-lg`, 16 px — the value the token actually
  has. Its fallback said 10 px, which is not on the scale.

## 0.9.0 — 2026-12-01

A hover card replaces the browser's own tooltip, and a press no longer takes the
strip off the screen.

### Fixed

- Opening a card crashed the strip for every provider, not only OpenRouter: the
  click handler read the cell's rectangle inside the React state updater, which
  runs after the event has been recycled and its `currentTarget` is `null`.
  React then unmounted the whole slot, so the strip simply vanished until a
  reload. The anchor is now read in the handler, reduced to two numbers, and the
  updater receives only those; an anchor that cannot be measured leaves the card
  as it was instead of throwing.

### Added

- The card on hover: pointing at a cell shows the same table the press used to
  open — a row per window with the reset moment beside the name, the used share
  on the right and a bar underneath. It rises 3 px over 140 ms, honours
  `prefers-reduced-motion`, and never hides behind an animation that a
  throttled window might not run.
- Keyboard parity: Tab shows the card, Enter or Space pins it.
- Tests: the same cell closes and another moves the card; an emptied event is
  not a reason to throw; the pinned card is a `dialog` and the glance a
  `tooltip` drawn by one component.

### Changed

- The pinned card and the glance are one component, so they cannot disagree; a
  pinned card suppresses the glance.
- The card borrows the shell's surfaces — `bg-layer-2`, `elevation-panel`, the
  large radius — and its type and colour aliases, so it sits right on both
  themes. Numbers are tabular.
- The native `title` tooltip is gone: one card, not two.
- The money row carries the sum alone: its bar already shows the share, so the
  percentage no longer splits "limit" from "$42.00 of $100.00".
- A fixed card clears on scroll and resize, so it never drifts from its cell.
- The cell keeps a padding of its own, so the hover wash has room and the strip's
  rhythm does not move; a focus ring shows where the keyboard is.

## 0.8.0 — 2026-12-01

A click on a cell now answers the question the strip cannot: what the windows
actually are. The OpenCode row says `GO` rather than `OC`.

### Added

- The breakdown panel: clicking a cell opens it above the strip, with one line
  per window (`5 hours`, `1 week`, `1 month`), its own bar, its used share and
  the moment it resets. A provider without windows — OpenRouter reports a single
  credit balance — shows the sum it is limited to instead, and a provider that is
  not `ok` shows its state rather than numbers.
- `windows[].reset`: `bl` reports epoch milliseconds per window, OpenCode
  `resetsAt`; both reach the panel as ISO strings.
- `amount: { used, limit, unit }`: a limit expressed in money rather than a
  share. Only an adapter that declares a unit produces one, so a percentage
  provider never prints as dollars.
- The cell is a button: `role`, `aria-expanded`, Enter and Space open the
  panel, Escape or a press outside closes it, and a second click on the cell
  toggles it.

### Changed

- The OpenCode row is titled `GO` (was `OC`) in the defaults, the bundle patch,
  the configuration examples and the READMEs.

## 0.7.0 — 2026-12-01

The strip draws the vendors' own logos instead of the text glyphs that used to
stand before each title, and it draws them in the text colour, so the bar keeps
the only colour code on the row.

### Added

- `LOGOS` in the client half: the real path data of Alibaba Cloud, OpenCode and
  OpenRouter, each fitted into a 14 px box and drawn with `currentColor`.
  OpenCode's card keeps its block as a hole (`fill-rule: evenodd`), so it reads
  the same on both themes; OpenRouter's glyph is cropped to its own edges.
- `kind` on every wire entry, so the client picks the mark by adapter kind
  instead of the provider id a user is free to rename.
- Tests: every known kind ships a mark with its own box, a cell draws it instead
  of the glyph, and an unknown kind still falls back to `icon`.

### Changed

- `icon` is a fallback now rather than a decoration: it is drawn only when the
  kind has no mark (a custom adapter, the `http` kind). A known kind always draws
  its own, so a glyph left behind in an older configuration never hides it.
- The default providers in `cordis.patch.yml`, the configuration examples and
  the READMEs no longer set `icon`.

## 0.6.0 — 2026-12-01

The quota moved out of the Touch Bar and into the DSH Web UI. One plugin, two
halves: the Host polls and serves, the client draws one strip at the foot of the
window. MTMR, the preset, the shell script and the snapshot files are gone.

### Added

- A client half (`client.js`, declared by `dsh.client` in `package.json`) that
  mounts into the shell's `shell.bottom` seat: one cell per provider with the
  icon, the title, a 46 px bar and the used share, then the time of the snapshot.
  Hovering a cell lists every window the strip has no room for.
- `GET /quota/status.json`: the folded snapshot as JSON, admitted by the
  browser credential, `GET` and `HEAD` only, `cache-control: no-store`. The strip
  reads it every 30 s and keeps the last numbers when a read fails.
- `lib/payload.js`: the wire body. It decides which window is drawn
  (`show`), which colour it carries, and what a provider without a number looks
  like (`mark`), while `windows` keeps every window for the hover text.
- A `limitless` entry for a key without a limit, drawn as `∞` instead of a bar.
- Tests for the payload rules, the Host route (admitted, refused, methods, no
  answer after stop) and the client bundle (registration, exports, element tree).

### Removed

- MTMR, `touchbar/items.json`, `touchbar/block.sh` and the whole SF-Symbol
  preset, along with the system keys it had to carry.
- `lib/files.js` and `blocks/<id>.json`, `bar.ansi`, `status.json`: nothing is
  written to disk any more, so the atomic write, the orphan cleanup and the
  `outputDir` setting are gone with them.
- `lib/render.js` and its SGR/ANSI rendering: the strip is HTML, so the eighth
  cell glyphs, the `▓` track measurements and the cell-count tuning have no
  meaning in a browser.
- `symbol` per provider (an SF Symbol name) and the terminal `width` concerns.

### Changed

- `percent` stays the remaining share, but everything the strip shows — the bar,
  the number, the colour thresholds — is the used share.
- The loader row id is `quota` (was `touchbar-quota`), the log tag `quota:`, and
  the route lives under `/quota/`. The package name is unchanged.
- `refreshSeconds` still defaults to 300 s; the client reads the snapshot every
  30 s instead of an external process polling a file.

## 0.5.0 — 2026-12-01

The row reads as a Touch Bar again: real icons, a bar with a texture, and the
system keys MTMR had taken away.

### Added

- `symbol` per provider: the block's icon is an SF Symbol drawn by MTMR
  (`cloud.fill`, `chevron.left.forwardslash.chevron.right`,
  `arrow.left.arrow.right`), not a glyph glued into the title. Blocks answer
  MTMR with JSON — `{"title": "…", "image": {"systemName": "…"}}` — which is the
  shell-script result format MTMR already parses; `icon` stays as the text icon
  of the legacy `bar.ansi` line.
- `blocks/<id>.json` instead of `blocks/<id>.ansi`. Leftover `.ansi` files from
  0.4.0 are cleaned up with the other orphans.
- The preset carries the system keys: `escape`, `brightnessDown`,
  `brightnessUp`, `volumeDown`, `volumeUp`, `mute`, all `align: left`.
  MTMR replaces the app region of the Touch Bar whole, so without them `esc` and
  the brightness/volume keys simply vanish — which is what happened in 0.3.0 and
  0.4.0.
- `symbolOf`, `worstWindow` and `CELLS` in the renderer, and tests for each.

### Changed

- A block shows **one** window — the most pressured one, labelled when the
  provider reports several — instead of every window side by side. Three blocks
  plus six system keys no longer fit otherwise, and the loud window is the one
  worth the space.
- The bar's track is `▓` rather than a dimmed `█`: a grey full cell read as a
  filled bar with a hole in it. `▓` is 14.94 pt against 15.00 pt for `█`, so the
  block still does not shift as it fills.
- Blocks are 4 cells everywhere (3 for a provider with several windows is gone,
  since only one window is drawn now), and the `│` divider is gone: the icon
  already separates them, and the row is short of width.
- `renderBlock` no longer prints a title when the provider has an icon; a
  provider without one keeps its title as text so it does not become anonymous.

### Removed

- The `matchAppId` scoping added in 0.4.0. The row is global again: it is on the
  Touch Bar for every app, which is what the preset needs to also carry the
  system keys.

## 0.4.0 — 2026-12-01

The blocks belong to the app the harness window lives in, not to the whole Mac.

### Added

- `matchAppId` on every MTMR item: a bundle-id regex, which is how MTMR scopes
  a preset to one application (its own Codex preset uses the same key). While
  another app is frontmost MTMR dismisses and the system Touch Bar comes back.
  The preset ships one scope for all three blocks — the app is the scope, the
  three blocks are one row. The default covers `com.officecommun.search`
  (the browser this preset was written in) and
  `io.github.steven-kid.deepseek-harness-desktop` (`DeepSeek Harness.app`).
- `test/preset.test.mjs`: the preset is a three-item array, no item carries a
  fixed `width`, and the scoped items share one compilable, anchored pattern.

### Changed

- Scope is per application, not per window or tab: MTMR matches the frontmost
  bundle id and cannot tell two windows of one app apart, so with the harness in
  Safari the row also shows in Safari's other windows.
- Polling still ignores focus: a Host plugin is a server and has no notion of an
  active window, and the numbers have to be fresh at the moment the window gains
  focus. Three requests every five minutes either way.

## 0.3.0 — 2026-12-01

The percentage is no longer cut off, the bar says what the number says, and the
blocks are told apart at a glance.

### Fixed

- **The number was truncated.** MTMR wraps a fixed `width` around a button and
  truncates the overflow with `…` (`lineBreakMode = .byTruncatingTail`), tail
  first. With `width: 150` the 196 pt `TP 1m █████░░░ 66%` lost the percentage,
  which is why the Alibaba block looked wrong. The preset sets no `width` now:
  the item is as wide as its text.
- The bar disagreed with the printed share. Rounding to whole cells drew 65.8%
  as five of eight cells (62.5%) while the label said 66%. The last cell is now
  an eighth block (`▏▎▍▌▋▊▉`), so a 65.8% quota fills 65.8% of the bar.
- The percentage keeps the decimal it was reported with (65.8%, not 66%), and
  the track is the same `█` glyph as the fill, so the bar no longer changes
  width as it fills.

### Added

- An icon in front of every title (`☁` Alibaba, `❯` OpenCode, `⇄`
  OpenRouter), configurable per provider with `icon`, defaulted by kind.
- A dim `│` divider before every block after the first, so the providers read
  as separate segments.
- `titleOf`, `barParts`, `renderBarCells`, `percentLabel` and the `icon`
  field in `status.json`.
- `touchbar/block.sh` takes `<id> [icon] [title]` and prints the icon with its
  fallbacks too.

### Changed

- Bars are 4 cells for a single window and 3 for several (32 and 24 steps with
  the cap), so the whole row measures about 654 pt against the ~684 pt app
  region next to the collapsed Control Strip.
- The block drops the window label when a provider has only one window: it
  repeated nothing useful, and the space was needed.
- `bar.ansi` prints the used share and the icons, matching the blocks.

## 0.2.0 — 2026-12-01

One block per provider instead of one shared line, and the number on it is now
the **used** share with a progress bar, not the remaining share.

### Added

- `blocks/<id>.ansi`, one file per provider, rendered as `TP 1m █████░░░ 66%`.
  The bar is 8 cells for a provider with one window and 4 cells for a provider
  with several, so three windows still fit on one line.
- Every limit window gets its own bar and its own colour, so a red 5-hour
  window no longer paints a calm weekly one: OpenCode reports `5h`, `1w`,
  `1m`, and the Alibaba adapter now surfaces every window `bl` returns
  (`per5Hour`, `per1Day`, `per1Week`, `per1Month`).
- Adapters may answer `windows: [{ label, used }]`; `status.json` carries the
  same list.
- An MTMR preset of three left-aligned items (150/330/140 px) that each run
  `touchbar/block.sh <id> <title>` through a `source.inline` command, which
  is how MTMR passes arguments. A tap opens that provider's console.

### Changed

- Colour thresholds now compare the used share directly (`colorForUsed`); the
  background-coloured single line stays as `bar.ansi` for one-string readers,
  and the per-window bars use foreground colour.
- A block file left behind by a provider removed from the configuration is
  deleted on the next poll.

## 0.1.1 — 2026-12-01

Renamed from `dsh-quota-bar` to `dsh-touchbar-quota` before the first
public release. The npm name, the plugin row id (`touchbar-quota`), the log
tag, the button script and the snapshot directory
(`<DSH_HOME>/storages/touchbar-quota`) all follow the new name; nothing else
changes.

`apply` is also wrapped in one guard now: a failing poll loop reports through
the Host log instead of propagating into the plugin tree.

## 0.1.0 — 2026-12-01

First release: subscription limits on the Touch Bar, read by a Host plugin and
printed by an MTMR button.

### Added

- A Host-only plugin that polls every configured subscription in parallel and
  writes `bar.ansi` and `status.json` under
  `${DSH_HOME:-~/.dsh}/storages/touchbar-quota/` through a temporary file and
  a rename.
- A one-line button with up to two providers ordered by pressure, a `+N`
  counter for the rest, and short grey state marks (`—` no key, `⇢` expired
  login, `!` error, `?` unsupported or stale) instead of a misleading 0%.
- Background colour from the used share: green below `warnPercent`, yellow at
  it, red at `criticalPercent`.
- Three adapters:
  - `alibaba-token-plan` through `bl usage token-plan --output json`, picking
    the window with the least left and mapping exit code 3 to `needs-login`;
  - `openrouter-key` through `GET /api/v1/key`, with `limit: null` as a
    healthy unlimited `ok`;
  - `opencode-go` through the official `/zen/go/v1/usage` endpoint, reporting
    the most used of the rolling, weekly and monthly windows.
- Two extension seams: the declarative `http` kind (`url`, `tokenRef`,
  `headers`, `jsonPath`, `scale`) and `<kind>.mjs` modules loaded once from
  the profile's `providers/` directory.
- Per-provider timeout (15 s), exponential backoff after failures, credential
  resolution per poll, and a graceful stop that rewrites the snapshot as
  `stale`.
- An MTMR preset (`touchbar/items.json`) and a script that shows `TP ?` when
  the file is older than three refresh intervals, so a stopped DSH does not
  leave a stale number on the button.
- `node --test` coverage for CLI parsing and failure states, both HTTP
  providers, the render rules, the atomic write and one end-to-end poll loop
  with a custom adapter.

### Notes

- `percent` in `status.json` is the share still available; colour thresholds
  compare the complementary used share.
- No client half, web widget, HTTP route, authorization flow, model tool or
  secret storage. `tokenRef` is resolved through `ctx.credentials` and never
  written.
- Requires DSH `>=0.2.0-rc.1 <0.3.0` and Node.js 22 or newer.
