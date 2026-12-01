/**
 * OpenRouter key quota, read from the documented key endpoint.
 *
 * `GET https://openrouter.ai/api/v1/key` returns the key's credit limit and
 * usage. A key without a limit answers `limit: null`, which is a healthy
 * `ok` state with no percentage — reporting it as 0% would look like an
 * exhausted account.
 */
import { resolveCredential } from './credentials.js'

/** Provider kind this adapter serves. */
export const kind = 'openrouter-key'

/** Default quota endpoint; `config.url` overrides it for relays. */
const DEFAULT_URL = 'https://openrouter.ai/api/v1/key'

/**
 * Clamp a percentage into 0..100 and round it.
 * @param value - remaining percentage.
 * @returns an integer inside the range.
 */
function clampPercent(value) {
  return Math.min(100, Math.max(0, Math.round(value)))
}

/**
 * Read OpenRouter usage for the configured key.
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
    return { state: 'no-credential', detail: 'OpenRouter rejected the key' }
  }
  if (!response.ok) return { state: 'error', detail: `HTTP ${response.status}` }

  let payload
  try {
    payload = await response.json()
  } catch {
    return { state: 'error', detail: 'OpenRouter returned invalid JSON' }
  }

  const data = payload?.data !== null && typeof payload?.data === 'object' ? payload.data : payload
  const limit = typeof data?.limit === 'number' && Number.isFinite(data.limit) ? data.limit : null
  const usage = typeof data?.usage === 'number' && Number.isFinite(data.usage) ? data.usage : 0

  if (limit === null || limit <= 0) return { state: 'ok', detail: 'no limit' }

  const remaining = typeof data?.limit_remaining === 'number' && Number.isFinite(data.limit_remaining)
    ? data.limit_remaining
    : limit - usage
  return {
    state: 'ok',
    percent: clampPercent((remaining / limit) * 100),
    used: Math.round(usage * 1000) / 1000,
    limit,
    // Credits are dollars: the client shows the sum, because this key has no
    // 5h/week/month windows to break down.
    unit: 'usd',
    windows: [{ label: '', used: Math.round(Math.min(100, Math.max(0, (1 - remaining / limit) * 100)) * 10) / 10 }],
  }
}