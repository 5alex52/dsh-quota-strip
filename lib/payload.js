/**
 * Host half → the body the client strip draws.
 *
 * Nothing here renders terminal text any more: the strip is HTML, so this
 * module only decides *what* to show — which window, in which colour, with
 * which number — and the client decides how it looks.
 *
 * A provider's `percent` is the share of the limit still available. The strip
 * prints the *used* share instead, because that is the number that grows and a
 * bar filled to it reads correctly: 91% used is a nearly full bar, 9% used is a
 * nearly empty one. Colour pressure is the same axis: yellow at warnPercent
 * used, red at criticalPercent used.
 *
 * A provider may report several windows (5 hours, a day, a week, a month). The
 * strip draws the most pressured one and names it, because the calm weekly
 * window must not hide a monthly one that is already burning.
 */

/** States a snapshot entry may carry. */
export const STATES = Object.freeze(['ok', 'no-credential', 'needs-login', 'unsupported', 'error', 'stale'])

/** State → one-character mark shown when the provider has no usable number. */
const STATE_MARK = Object.freeze({
  'no-credential': '—',
  'needs-login': '⇢',
  error: '!',
  unsupported: '?',
  stale: '?',
})

/**
 * Clamp a percentage into 0..100.
 * @param value - any finite number.
 * @returns the same number inside the range.
 */
function clampPercent(value) {
  return Math.min(100, Math.max(0, value))
}

/**
 * Share of the limit already consumed, which is what the colour thresholds
 * compare. `undefined` means "no limit reported" and never adds pressure.
 * @param provider - one snapshot entry.
 * @returns used percent 0..100, or undefined when the provider has no percent.
 */
export function usedPercent(provider) {
  const remaining = provider.percent
  if (typeof remaining !== 'number' || !Number.isFinite(remaining)) return undefined
  return clampPercent(100 - remaining)
}

/**
 * Colour bucket for one used share.
 * @param used - used percent 0..100.
 * @param thresholds - warnPercent and criticalPercent from the configuration.
 * @returns one of green, yellow, red.
 */
export function colorForUsed(used, { warnPercent = 80, criticalPercent = 95 } = {}) {
  if (used >= criticalPercent) return 'red'
  if (used >= warnPercent) return 'yellow'
  return 'green'
}

/**
 * Windows a provider reports, falling back to its single percent.
 * @param provider - one snapshot entry.
 * @returns an ordered list of { label, used }.
 */
export function windowsOf(provider) {
  if (Array.isArray(provider.windows) && provider.windows.length > 0) {
    return provider.windows
      .filter(window => window !== null && typeof window === 'object' && typeof window.used === 'number' && Number.isFinite(window.used))
      .map(window => {
        const entry = { label: typeof window.label === 'string' ? window.label : '', used: clampPercent(window.used) }
        if (typeof window.reset === 'string' && window.reset !== '') entry.reset = window.reset
        return entry
      })
  }
  const used = usedPercent(provider)
  return used === undefined ? [] : [{ label: '', used }]
}

/**
 * The window worth the strip: the one with the most spent.
 * @param provider - one snapshot entry.
 * @returns the most pressured { label, used }, or undefined.
 */
export function worstWindow(provider) {
  const windows = windowsOf(provider)
  if (windows.length === 0) return undefined
  return windows.reduce((worst, window) => (window.used > worst.used ? window : worst))
}

/**
 * The used share as the strip prints it: a decimal only when it carries one.
 * @param used - used percent, possibly fractional.
 * @returns text such as `65.8%`, `5%` or `100%`.
 */
export function percentLabel(used) {
  const value = clampPercent(used)
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

/**
 * One window as the client draws it: its label, its text and its colour.
 * @param window - { label, used }.
 * @param thresholds - warnPercent and criticalPercent from the configuration.
 * @returns a wire window.
 */
export function wireWindow(window, thresholds) {
  const used = clampPercent(window.used)
  const entry = {
    label: window.label,
    used,
    text: percentLabel(used),
    color: colorForUsed(used, thresholds),
  }
  // When the window resets: the card prints the moment, the strip the span left.
  if (typeof window.reset === 'string' && window.reset !== '') entry.reset = window.reset
  return entry
}

/**
 * One provider as the client draws it.
 *
 * `kind` is what the client turns into a brand mark; `icon` is a glyph the
 * configuration asked for instead. `amount` carries a limit expressed in
 * something other than a share (OpenRouter credits), for the panel a click
 * opens; `windows[].reset` carries the moment a window starts over.
 *
 * A provider that is not `ok` carries a mark instead of a bar: no key, an
 * expired login and an error all become a short dim glyph rather than a
 * misleading 0%. `windows` always lists every window for the hover text, while
 * `show` is the single window the strip draws.
 *
 * @param provider - one snapshot entry.
 * @param thresholds - warnPercent and criticalPercent from the configuration.
 * @returns the wire entry.
 */
export function present(provider, thresholds = {}) {
  const source = provider !== null && typeof provider === 'object' ? provider : {}
  const entry = {
    id: String(source.id ?? 'provider'),
    title: typeof source.title === 'string' && source.title !== '' ? source.title : String(source.id ?? 'quota'),
    kind: typeof source.kind === 'string' ? source.kind : '',
    icon: typeof source.icon === 'string' ? source.icon : '',
    state: STATES.includes(source.state) ? source.state : 'error',
  }
  if (typeof source.detail === 'string' && source.detail !== '') entry.detail = source.detail
  // A provider without windows may still know the sum it is limited to: the
  // panel prints it when there is no 5h/week/month breakdown to show.
  if (
    typeof source.used === 'number' && Number.isFinite(source.used)
    && typeof source.limit === 'number' && Number.isFinite(source.limit) && source.limit > 0
    && typeof source.unit === 'string' && source.unit !== ''
  ) {
    entry.amount = { used: source.used, limit: source.limit, unit: source.unit }
  }
  if (typeof source.checkedAt === 'number' && Number.isFinite(source.checkedAt)) entry.checkedAt = source.checkedAt
  // A number kept through a failed retry is still a number: it is marked so the
  // client can say how old it is instead of dropping the bar.
  if (source.stale === true) entry.stale = true

  if (entry.state === 'ok') {
    const windows = windowsOf(source)
    if (windows.length === 0) {
      entry.limitless = true
      return entry
    }
    entry.windows = windows.map(window => wireWindow(window, thresholds))
    entry.show = entry.windows.reduce((worst, window) => (window.used > worst.used ? window : worst))
    return entry
  }

  entry.mark = STATE_MARK[entry.state] ?? '?'
  return entry
}

/**
 * Build the body `GET /quota/status.json` answers with.
 * @param providers - ordered snapshot entries.
 * @param updatedAt - epoch milliseconds of this snapshot.
 * @param thresholds - warnPercent and criticalPercent from the configuration.
 * @returns the JSON-serialisable body.
 */
export function payload(providers, updatedAt, thresholds = {}) {
  return {
    updatedAt: typeof updatedAt === 'number' && Number.isFinite(updatedAt) ? updatedAt : 0,
    providers: (Array.isArray(providers) ? providers : []).map(provider => present(provider, thresholds)),
  }
}