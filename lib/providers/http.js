/**
 * Declarative HTTP provider for any service that exposes "used" and "limit"
 * in a JSON body. No code: the provider entry carries the URL, the credential
 * reference and the two JSON paths.
 *
 *   - kind: http
 *     id: example
 *     title: EX
 *     url: https://example.com/api/usage
 *     tokenRef: EXAMPLE_API_KEY
 *     tokenHeader: authorization   # default
 *     tokenScheme: Bearer          # default; set "" to send the raw key
 *     headers: { x-client: quota-strip }
 *     jsonPath: { used: data.used, limit: data.limit }
 *     scale: 1                     # multiply both numbers before division
 *
 * A response without both numbers is `unsupported`: the shape belongs to a
 * service this entry was not written for, and guessing would be worse than a
 * grey button.
 */
import { resolveCredential } from './credentials.js'

/** Provider kind this adapter serves. */
export const kind = 'http'

/**
 * Read one dot-separated path from a JSON value.
 * @param value - parsed response body.
 * @param path - `a.b.c` path; empty returns the value itself.
 * @returns the value at that path, or undefined.
 */
function atPath(value, path) {
  if (typeof path !== 'string' || path === '') return value
  let current = value
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    current = current[part]
  }
  return current
}

/**
 * Read a quota from a declarative HTTP endpoint.
 * @param options - context, provider config, timeout and injectable fetch.
 * @returns a provider result.
 */
export async function read({ ctx, config = {}, timeoutMs = 15_000, signal, fetchImpl = globalThis.fetch } = {}) {
  if (typeof config.url !== 'string' || config.url === '') {
    return { state: 'unsupported', detail: 'http provider has no url' }
  }

  const headers = { ...(config.headers ?? {}) }
  if (typeof config.tokenRef === 'string' && config.tokenRef !== '') {
    const credential = await resolveCredential(ctx, config.tokenRef)
    if (credential.value === undefined) return credential
    const scheme = typeof config.tokenScheme === 'string' ? config.tokenScheme : 'Bearer'
    headers[(config.tokenHeader || 'authorization').toLowerCase()] = scheme === '' ? credential.value : `${scheme} ${credential.value}`
  }

  const response = await fetchImpl(config.url, { headers, signal: signal ?? AbortSignal.timeout(timeoutMs) })
  if (response.status === 401 || response.status === 403) return { state: 'no-credential', detail: `HTTP ${response.status}` }
  if (!response.ok) return { state: 'error', detail: `HTTP ${response.status}` }

  let payload
  try {
    payload = await response.json()
  } catch {
    return { state: 'error', detail: 'response is not JSON' }
  }

  const paths = config.jsonPath ?? {}
  const scale = typeof config.scale === 'number' && Number.isFinite(config.scale) && config.scale !== 0 ? config.scale : 1
  const used = Number(atPath(payload, paths.used ?? 'used')) * scale
  const limit = Number(atPath(payload, paths.limit ?? 'limit')) * scale
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
    return { state: 'unsupported', detail: 'used/limit not found at the configured jsonPath' }
  }
  const usedShare = Math.min(100, Math.max(0, (used / limit) * 100))
  return {
    state: 'ok',
    percent: Math.min(100, Math.max(0, Math.round((1 - used / limit) * 100))),
    used,
    limit,
    windows: [{ label: '', used: Math.round(usedShare * 10) / 10 }],
  }
}
