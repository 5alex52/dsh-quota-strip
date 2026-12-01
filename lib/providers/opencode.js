/**
 * OpenCode Go allowance, read from the official usage endpoint.
 *
 * `GET https://opencode.ai/zen/go/v1/usage` is authenticated with the same
 * API key the model provider uses and reports three windows:
 *
 *   { usage: { rolling: { status, percent, resetsAt }, weekly: ..., monthly: ... } }
 *
 * `percent` is the consumed share (0..100), so the button reports its
 * complement. The window closest to its limit is the reported one. An endpoint
 * that stops answering in this shape becomes `unsupported` instead of an
 * error, so a provider changing its API never breaks the other rows.
 */
import { resolveCredential } from './credentials.js'

/** Provider kind this adapter serves. */
export const kind = 'opencode-go'

/** Default usage endpoint; `config.url` overrides it for relays. */
const DEFAULT_URL = 'https://opencode.ai/zen/go/v1/usage'

/** Response window key → short bar label and the words used in status. */
const WINDOWS = Object.freeze([
  ['rolling', '5h', '5h window'],
  ['weekly', '1w', '1w window'],
  ['monthly', '1m', '1m window'],
])

/**
 * Clamp a percentage into 0..100 and round it.
 * @param value - remaining percentage.
 * @returns an integer inside the range.
 */
function clampPercent(value) {
  return Math.min(100, Math.max(0, Math.round(value)))
}

/**
 * Read the OpenCode Go allowance for the configured key.
 * @param options - context, provider config, timeout and injectable fetch.
 * @returns a provider result.
 */
export async function read({ ctx, config = {}, timeoutMs = 15_000, signal, fetchImpl = globalThis.fetch } = {}) {
  const credential = await resolveCredential(ctx, config.tokenRef)
  if (credential.value === undefined) return credential

  const response = await fetchImpl(config.url || DEFAULT_URL, {
    headers: { authorization: `Bearer ${credential.value}` },
    signal: signal ?? AbortSignal.timeout(timeoutMs),
  })

  if (response.status === 401 || response.status === 403) {
    return { state: 'no-credential', detail: 'OpenCode rejected the key' }
  }
  if (response.status === 404) return { state: 'unsupported', detail: 'usage endpoint is not available' }
  if (!response.ok) return { state: 'error', detail: `HTTP ${response.status}` }

  let payload
  try {
    payload = await response.json()
  } catch {
    return { state: 'error', detail: 'OpenCode returned invalid JSON' }
  }

  const usage = payload?.usage
  const windows = []
  let worst
  for (const [key, short, label] of WINDOWS) {
    const window = usage?.[key]
    if (window === null || typeof window !== 'object') continue
    const percent = typeof window.percent === 'number' && Number.isFinite(window.percent) ? window.percent : undefined
    if (percent === undefined) continue
    const used = window.status === 'rate-limited' ? 100 : Math.min(100, Math.max(0, percent))
    const reset = typeof window.resetsAt === 'string' && !Number.isNaN(Date.parse(window.resetsAt))
      ? new Date(window.resetsAt).toISOString()
      : undefined
    windows.push({ label: short, used: Math.round(used * 10) / 10, reset })
    if (worst === undefined || used > worst.used) worst = { used, label }
  }
  if (worst === undefined) return { state: 'unsupported', detail: 'unexpected usage response shape' }

  return {
    state: 'ok',
    percent: clampPercent(100 - worst.used),
    used: Math.round(worst.used * 10) / 10,
    limit: 100,
    detail: worst.label,
    windows,
  }
}