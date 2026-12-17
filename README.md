# dsh-quota-strip

[![npm](https://img.shields.io/npm/v/dsh-quota-strip?cacheSeconds=3600)](https://www.npmjs.com/package/dsh-quota-strip)
[![npm downloads](https://img.shields.io/npm/dm/dsh-quota-strip?cacheSeconds=3600)](https://www.npmjs.com/package/dsh-quota-strip)
[![license](https://img.shields.io/github/license/5alex52/dsh-quota-strip)](LICENSE)
[![ci](https://github.com/5alex52/dsh-quota-strip/actions/workflows/ci.yml/badge.svg)](https://github.com/5alex52/dsh-quota-strip/actions/workflows/ci.yml)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.1%20%3C0.4.0-4B5563)](https://github.com/deepseek-ai/deepseek-harness)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)


Subscription quota inside the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
Web UI: the Host polls your subscriptions and a strip at the bottom of the window
shows how much of each limit is already spent.

![The GO quota card: 5 hours 2 %, 1 week 27 %, 1 month 99 %](assets/details.png)

```
TP ███▁ 1m 65.8% · 18d    GO ████ 1m 91% · 2d    OR ██▁▁ 52%               12:31
```

Each title is preceded by the vendor's own mark: the Alibaba Cloud brackets, the
OpenCode card, the OpenRouter routing glyph.

The strip is a normal DSH plugin surface: a Host half that talks to the providers
and a client half that draws one row in the shell's full-width bottom seat. There
is nothing to install outside DSH and nothing to poll from another process.

## What it does

- Polls every configured subscription in parallel, each with its own timeout.
- Serves the folded snapshot at `GET /quota/status.json`, admitted by the same
  browser credential as the rest of the Web app.
- Draws the vendor's own mark before each title, so a cell is recognised before
  its two-letter label is read.
- Shows the breakdown on hover and pins it on a press: every window the
  provider reported, each with its own bar and reset time, or the sum the key is
  limited to. One component draws both, so the glance and the pinned card cannot
  disagree.
- Draws the **used** share of each limit: it is the number that grows, and a bar
  filled to that share reads correctly. The colour is the same axis: green below
  `warnPercent`, yellow at it, red at `criticalPercent`.
- Draws the most pressured limit window and names it (`5h`, `1w`, `1m` for
  OpenCode, whatever `bl` reports for Alibaba). The card above the cell lists
  every window the strip has no room for.
- Prints how long that window still has beside its share (`· 2d`): a share
  without a deadline does not say whether it is late — 91% is calm with three
  weeks left and a fire with three hours. The card keeps the exact moment.
- Optionally draws the even-pace level as a faint hairline in every bar: 100%
  is spread over the window's own length, so a monthly window spends about
  3.3% a day. The switch lives in the card and the browser remembers it.
- Never invents a number for a provider that is not healthy: no key, an expired
  login and an error become a short mark (`—`, `⇢`, `!`, `?`) instead of a
  misleading 0%. A key without a limit shows `∞`.
- Keeps one failing provider from affecting the others: each has its own
  backoff.
- Writes no files. The snapshot lives in memory for as long as the Host runs.

It does not ship a model tool, a settings card, secret storage or a database.
Secrets are read through credential references and never written anywhere.

## Requirements

| Item | Value |
| --- | --- |
| DSH | `>=0.3.0-rc.1 <0.4.0`, running `dsh web` |
| Node.js | 22 or newer |
| Alibaba | the `bl` CLI from Bailian, with `bl auth login --console` done |
| OpenRouter / OpenCode | an API key in the DSH credential store |

The client half needs the Web GUI: on a CLI-only install the plugin keeps polling
and serving, but there is no window to draw into.

## Install

From npm, or straight from the repository:

```sh
dsh plugin --profile web add dsh-quota-strip
# or
dsh plugin --profile web add github:5alex52/dsh-quota-strip
```

For development, link the working copy instead:

```sh
cd ~/dev/dsh-quota-strip
npm install
ln -s "$PWD" ~/.dsh/profiles/web/node_modules/dsh-quota-strip
```

Add the row from [cordis.patch.yml](cordis.patch.yml) to the profile patch
(`~/.dsh/profiles/web/cordis.patch.yml`), then restart `dsh web`. The strip
appears as soon as the package is loaded, before the first poll answers.

### Credentials

Alibaba uses the console session of the `bl` CLI, not a DSH credential:

```sh
bl auth login --console
```

The other keys live in the DSH credential store (usually
`~/.dsh/.credentials.yaml`):

```yaml
OPENROUTER_API_KEY: sk-or-v1-…
OPENCODE_API_KEY: …
```

A provider whose key is missing is not an error: it keeps its cell and shows
`—` while the rest keep working. The next poll picks a new key up without a
restart.

## The strip

| Shown | Meaning |
| --- | --- |
| `TP ███▁ 1m 65.8% · 18d` | 65.8% of the monthly window is spent, and 18 days of it are left |
| `OR ∞` | the key has no limit |
| `TP —` | no credential configured |
| `TP ⇢` | Alibaba's console session expired: run `bl auth login --console` |
| `TP !` | the provider answered with an error; hover for the message |
| `TP ?` | unsupported, or the plugin has not polled yet |
| `12:31` | when the snapshot on screen was taken |

One cell per provider, in configuration order. The bar is 46 px wide and filled
to the used share of the window the cell names. The span after the number is the
time that window has left, in the fewest characters that stay unambiguous —
`35m`, `5h`, `2d` — and it is measured on the clock the strip renders on, so it
moves with the 30-second poll. A provider that reports no reset, or one whose
window has already turned over, simply has no span. Hovering a cell shows the
provider, its detail line and every window it reported.

The Host polls every `refreshSeconds` (300 s, five minutes, by default) and the
strip re-reads the snapshot every 30 s, so a new reading is on screen within half
a minute of the Host taking it. A monthly wall on the TP account moves roughly
0.04 % a minute, which at one decimal is a new digit every few minutes: the card
prints `read 4 min ago`, and that is the honest answer to "is this current?" —
not the digits themselves.

### On a phone

Below 640 px the strip keeps every provider and drops what only a wide window can
afford. A cell no longer shrinks: its flex basis is its content, because a
shrunk cell still paints its `nowrap` text at full width and the tail lands on
the next provider. The window name (`1m`), the span (`· 2d`) and the snapshot
clock give way — the card spells all three out — and the bar narrows to 26 px.
Three providers then fit a 375 px screen exactly; if a fourth one arrives, or the
screen is a 320 px one, the row scrolls sideways with its scrollbar hidden
instead of clipping.

A cell is a compact control on the shell's radius scale: 4 px of padding above
and below leave it 21 px tall, which puts it in the H20–28 band, so it takes R8
(`--dsw-radius-sm`) rather than the R4 a bare 18 px row would; the sides carry
8 px, and the gap between cells grew to 24 px so two hover washes never touch.
The wash is the cell's own contour. The tracks are capsules — `999px` paired
with `corner-shape: round` — because the theme bends every rounded surface
along `superellipse(1.5)`, which would square a 2 px cap on a 4 px bar.

### The card

Pointing at a cell opens a card above it; a press pins the same card where it is.
A second press on that cell, Escape, or a press anywhere else dismisses it, and
Tab moving onto the cell shows it too, so nothing is mouse-only.

```
GO                                  1m window
──────────────────────────────────────────────
5 hours  resets 11:45                   5%
▏
1 week   resets Dec 5, 12:30           11%
██
1 month  resets Dec 5, 12:30           91%
██████████████████████▏
```

Every window the provider reported gets a row of its own — `5 hours`, `1 week`,
`1 month` — with the moment it resets beside the name, the used share on the
right and its bar underneath. A provider with no windows to break down
(OpenRouter reports a single credit balance) gets one row instead:
`limit · $42.00 of $100.00`. A provider that is not `ok` says so under
the rule rather than showing numbers.

Under the rows, `normal pace` is a switch that adds a thin vertical line to
each bar where an even pace would be by now: the window's full 100% spread
over its own length (about 3.3% a day for a monthly window). The line sits
inside the filled part when usage is ahead of pace and in the empty track
when it is behind; a row without a known length or reset draws none, and a
credit balance has no switch at all. The setting is kept in the browser's
`localStorage` (`dsh-quota-strip:normal-pace`) and is off by default.

The card borrows the shell's own surfaces — `bg-layer-2`, the panel elevation,
the popover radius R16 (`--dsw-radius-lg`) — and its type and colours come from
the same aliases as the rest of the app, so it is right on either theme. The glance is a `tooltip` and
accepts the pointer with a short grace period, so the pace switch can be
reached without pinning; the pinned card is a `dialog` and stays put.

The last line is the age of that provider's own reading — `read just now`,
`read 4 min ago` — which is the clock the phone hides, in words that fit. When
the Host could not refresh that provider, the number stays on screen (dimmed in
the strip, never thrown away for a bare glyph) and the line says so: `read 9 min
ago — the last poll failed, this is the last good number`.

### Brand marks

| Kind | Mark |
| --- | --- |
| `alibaba-token-plan` | the Alibaba Cloud brackets and dash |
| `opencode-go` | the OpenCode card with its block cut out |
| `openrouter-key` | the OpenRouter routing glyph |

The marks are the vendors' own path data, drawn in the strip's text colour rather
than in brand colours: the bar's severity is the only colour code on the row, so
a logo can never be read as a warning, and one mark cannot look heavier than the
others. Each one is scaled to sit inside a 14 px box. A kind without a mark (a
custom adapter, the `http` kind) falls back to `icon`, and then to nothing.

## Configuration

```yaml
- insert:
    - id: quota
      name: dsh-quota-strip
      config:
        refreshSeconds: 300
        warnPercent: 80
        criticalPercent: 95
        providers:
          - id: alibaba
            title: TP
            kind: alibaba-token-plan
          - id: opencode
            title: GO
            kind: opencode-go
            tokenRef: OPENCODE_API_KEY
          - id: openrouter
            title: OR
            kind: openrouter-key
            tokenRef: OPENROUTER_API_KEY
```

| Field | Default | Meaning |
| --- | --- | --- |
| `refreshSeconds` | `300` | seconds between polls (minimum 10) |
| `warnPercent` | `80` | used share at which the bar turns yellow |
| `criticalPercent` | `95` | used share at which the bar turns red |
| `providersDir` | `""` | user adapters; empty means `<profile>/providers` |
| `providers` | TP, GO, OR | subscriptions, in strip order |
| `providers[].icon` | `""` | glyph for a kind with no brand mark, for example `★`; a known kind always draws its own |

`providersDir` is volatile: changing it does not remount the plugin. `tokenRef`
carries the credential role, so the settings surface shows a reference rather
than a secret.

## Providers

Every adapter answers `{ state, percent?, used?, limit?, detail?, windows? }` and
is called as `read({ ctx, config, timeoutMs, signal })`. `percent` is the share
still available, while `windows` is a list of `{ label, used }` with the
**used** share of each window.

### `alibaba-token-plan`

Runs `bl usage token-plan --output json` (15 s timeout). `bl` is looked up in
`PATH` first and then in the newest `~/.nvm/versions/node/*/bin/bl`. The CLI owns
the console session and the endpoint; this plugin never calls the console API
itself.

The response flattens its windows into keys such as `per5HourPercentage` and
`per1MonthPercentage` (consumed fractions). Exit code 3 with "Console session is
not logged in" becomes `needs-login`; a missing CLI becomes `unsupported`.

### `openrouter-key`

`GET https://openrouter.ai/api/v1/key` with `Authorization: Bearer <key>`. The
remaining share comes from `limit_remaining / limit`; a `null` limit is a
healthy `ok` shown as `∞`. HTTP 401/403 means `no-credential`.

### `opencode-go`

`GET https://opencode.ai/zen/go/v1/usage` with the same API key the model
provider uses. The official response has three windows:

```json
{ "usage": {
    "rolling": { "status": "ok", "percent": 70, "resetsAt": "2026-12-01T05:30:00.000Z" },
    "weekly":  { "status": "ok", "percent": 22.5, "resetsAt": "2026-12-05T00:00:00.000Z" },
    "monthly": { "status": "ok", "percent": 48, "resetsAt": "2027-01-01T00:00:00.000Z" }
} }
```

`percent` is the consumed share, so the cell gets three windows `5h`, `1w`,
`1m` and draws the most pressured one. `status: "rate-limited"` counts as 100%.
A response in another shape is `unsupported` rather than an error, so a provider
changing its API never breaks the other cells.

### `http` (no code)

For any service that returns "used" and "limit" as JSON:

```yaml
- id: example
  title: EX
  kind: http
  url: https://example.com/api/usage
  tokenRef: EXAMPLE_API_KEY
  tokenHeader: authorization     # default
  tokenScheme: Bearer            # default; "" sends the raw key
  headers:
    x-client: quota
  jsonPath:
    used: data.used
    limit: data.limit
  scale: 1
```

### A custom adapter

Drop `<kind>.mjs` into `<profile>/providers/` (or `providersDir`). It is imported
once at plugin start; a module that fails to load is logged and the rest keep
working.

```js
// ~/.dsh/profiles/web/providers/acme.mjs
export const kind = 'acme'

export async function read({ ctx, config, timeoutMs, signal }) {
  const credential = await ctx.credentials.resolve(config.tokenRef)
  if (credential === undefined) return { state: 'no-credential', detail: `${config.tokenRef} is not set` }
  const response = await fetch('https://api.acme.example/quota', {
    headers: { authorization: `Bearer ${credential.value}` },
    signal: signal ?? AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) return { state: 'error', detail: `HTTP ${response.status}` }
  const body = await response.json()
  return {
    state: 'ok',
    percent: body.remainingPercent,
    used: body.used,
    limit: body.limit,
    detail: 'monthly',
    windows: [{ label: '1m', used: 100 - body.remainingPercent }],
  }
}
```

Then add a provider with `kind: acme`. There is no registry file to edit, and no
client change: the strip draws whatever the adapter reports.

## The route

`GET /quota/status.json` — the same body the strip reads, for anything else that
wants the numbers (a script, a status line, `curl`):

```json
{
  "updatedAt": 1764633600000,
  "providers": [
    {
      "id": "opencode", "title": "GO", "kind": "opencode-go", "icon": "", "state": "ok",
      "detail": "1m window",
      "windows": [
        { "label": "5h", "text": "5%", "used": 5, "color": "green", "reset": "2026-12-01T08:45:00.000Z" },
        { "label": "1w", "text": "11%", "used": 11, "color": "green", "reset": "2026-12-05T09:30:00.000Z" },
        { "label": "1m", "text": "91%", "used": 91, "color": "yellow", "reset": "2026-12-05T09:30:00.000Z" }
      ],
      "show": { "label": "1m", "text": "91%", "used": 91, "color": "yellow", "reset": "2026-12-05T09:30:00.000Z" }
    }
  ]
}
```

`kind` is what the client turns into a brand mark. `show` is the window the strip
draws; `windows` keeps every window for the panel, each carrying `reset` when the
provider reports one. `amount` appears only for a limit that is not a share
(`{ used, limit, unit }`), which is what the panel prints for OpenRouter. A
provider that is not `ok` carries `mark` instead, and one without a limit carries
`limitless: true`. States: `ok`, `no-credential`, `needs-login`, `unsupported`,
`error`, `stale`.

`checkedAt` is when that provider's number was taken and `stale: true` means the
last attempt to refresh it failed, so the number is the last good one rather than
a fresh reading. The two together let a client say "read 9 min ago" instead of
showing a glyph where a usable number exists.

The route answers `GET` and `HEAD` only, with `cache-control: no-store`, and
refuses a caller the browser credential does not admit.

## Troubleshooting

| Strip | Fix |
| --- | --- |
| nothing at all | the package has no `dsh.client` half loaded: check the `quota:` lines in the Host log and restart `dsh web` |
| `quota …` never resolves | `curl -i http://127.0.0.1:3080/quota/status.json`; a 401 means the route is not admitted for that caller |
| `TP ⇢` | `bl auth login --console`; the next poll picks it up |
| `TP —` / `OR —` | add the key to the credential store |
| `TP !` | hover the cell for the message; check the `quota:` lines in the log |
| numbers frozen | the timestamp on the right is the snapshot time; the strip re-reads every 30 s and the Host polls every 5 min |
| the strip disappeared | another plugin took the shell's bottom seat; only one occupant renders there |

## Notes and limits

- The strip lives in the shell's `shell.bottom` seat: full width, below all
  three columns, mounted across main-panel navigation. That seat is single: a
  plugin that claims it while open (the experimental inspector does) hides the
  strip for as long as it is up.
- The used share, not the remaining one, is what the strip and the colour
  thresholds show. `percent` in the payload is still the remaining share,
  because that is what the adapters read from the providers.
- Polling ignores focus on purpose: the Host has no notion of an active window,
  and the numbers have to be fresh at the moment someone looks. Three requests
  every five minutes.
- The Alibaba console session expires on its own schedule; that is the
  `needs-login` state, not a bug.
- OpenCode Go's usage endpoint is official but not in the provider's public
  documentation portal; if it changes shape the cell turns `unsupported`, never
  red.
- The client bundle is hand-written JavaScript, not a build: one classic script,
  one `createElement` tree, no bundler in this package.

## Tests

```sh
npm test
```

`node --test` covers CLI parsing and states, both HTTP providers, the payload
rules (used share, worst window, colour thresholds, marks, labels), the Host
route (admitted, refused, `GET`/`HEAD`/`405`, no leak after stop) and the client
bundle (registration, exports, the element tree the strip draws, the brand mark
of every known kind and the glyph fallback). The live
checks — a real `dsh web` window, a logged-in `bl` — are done by hand.

## License

MIT. See [LICENSE](LICENSE).
