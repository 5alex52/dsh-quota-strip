/**
 * dsh-quota-strip — subscription limits in the DSH Web UI.
 *
 * The Host half polls one adapter per configured subscription, folds every
 * answer into one snapshot, and serves that snapshot at
 * `GET /quota/status.json` for the client half, which draws one strip at the
 * bottom of the Web app. Nothing is written to disk: the snapshot lives in
 * memory for as long as the Host runs.
 *
 * The list of subscriptions is configuration, not code: an entry names a
 * built-in kind (`alibaba-token-plan`, `openrouter-key`, `opencode-go`,
 * `http`) or a `<kind>.mjs` module in the profile's providers directory.
 * A failing provider never affects another: every adapter has its own timeout,
 * its own backoff and its own state in the snapshot.
 *
 * Secrets never live in this file: `tokenRef` names a credential and is
 * resolved per poll, so a rotated key reaches the next refresh.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { payload } from './payload.js'
import { loadModules, resolveRead } from './providers/index.js'

/** Cordis plugin name; also the loader row id. */
export const name = 'quota'

/** Credential resolution is the only required service. */
export const inject = ['credentials']

/** Where the client half reads the snapshot. */
export const ROUTE = '/quota/status.json'

/** One provider gets this long before its answer is abandoned. */
const PER_PROVIDER_TIMEOUT_MS = 15_000
/** First wait after one failed poll. */
const BACKOFF_BASE_MS = 30_000
/** Longest wait between attempts at one failing provider. */
const BACKOFF_MAX_MS = 15 * 60_000
/** Failures beyond this exponent add no more delay. */
const BACKOFF_MAX_EXPONENT = 5
/** A refresh loop faster than this would only hammer providers. */
const MIN_REFRESH_SECONDS = 10

/** Providers used when the configuration names none. */
const DEFAULT_PROVIDERS = Object.freeze([
  { id: 'alibaba', title: 'TP', kind: 'alibaba-token-plan' },
  { id: 'opencode', title: 'GO', kind: 'opencode-go', tokenRef: 'OPENCODE_API_KEY' },
  { id: 'openrouter', title: 'OR', kind: 'openrouter-key', tokenRef: 'OPENROUTER_API_KEY' },
])

/** Provider entry as it appears in the configuration. */
const ProviderConfig = z.object({
  id: z.string().required().description('Stable provider id; also the row key in the snapshot.'),
  title: z.string().default('').description('Short label in the strip, for example TP or OR.'),
  icon: z.string().default('').description('Glyph drawn when the kind has no brand mark, for example ★. Known kinds always draw their own.'),
  kind: z.string().default('alibaba-token-plan').description('Adapter kind: alibaba-token-plan, openrouter-key, opencode-go, http, or a <kind>.mjs module.'),
  tokenRef: z.string().role('credential-ref').default('').description('Credential reference resolved on every poll.'),
  url: z.string().default('').description('Override the adapter endpoint.'),
  tokenHeader: z.string().default('authorization').description('HTTP header carrying the credential (http kind).'),
  tokenScheme: z.string().default('Bearer').description('Prefix before the credential; empty sends the raw value (http kind).'),
  headers: z.dict(z.string()).default({}).description('Extra static HTTP headers (http kind).'),
  jsonPath: z.object({
    used: z.string().default('used').description('Path to the consumed amount.'),
    limit: z.string().default('limit').description('Path to the limit.'),
  }).default({ used: 'used', limit: 'limit' }).description('Where used and limit live in the response body (http kind).'),
  scale: z.number().default(1).description('Multiplier applied to used and limit before division (http kind).'),
})

/**
 * Live plugin configuration.
 *
 * `providersDir` is volatile so pointing it somewhere else does not remount
 * the plugin, and `tokenRef` carries the credential role so the settings
 * surface treats it as a reference rather than a secret.
 */
export const Config = z.object({
  refreshSeconds: z.number().min(MIN_REFRESH_SECONDS).default(300).description('Seconds between polls. The strip itself reads the snapshot every 30 s.'),
  warnPercent: z.number().min(1).max(100).default(80).description('Used share at which the bar turns yellow.'),
  criticalPercent: z.number().min(1).max(100).default(95).description('Used share at which the bar turns red.'),
  providersDir: z.string().default('').description('Directory of user <kind>.mjs adapters. Empty means the profile providers directory.').volatile(),
  providers: z.array(ProviderConfig).default(DEFAULT_PROVIDERS).description('Subscriptions to report, in strip order.'),
})

/**
 * Read a configuration value that may be a loader volatile accessor.
 * @param value - raw configuration value.
 * @param fallback - value used when unset.
 * @returns the plain value.
 */
function setting(value, fallback) {
  if (value === undefined || value === null) return fallback
  if (typeof value === 'object' && typeof value.get === 'function') {
    const resolved = value.get()
    return resolved === undefined || resolved === null ? fallback : resolved
  }
  return value
}

/**
 * Turn one configured provider into the shape the loop uses.
 * @param entry - configured entry.
 * @param index - position, used to name an entry without an id.
 * @returns normalised provider.
 */
function normalizeProvider(entry, index) {
  const source = entry !== null && typeof entry === 'object' ? entry : {}
  const id = typeof source.id === 'string' && source.id !== '' ? source.id : `provider-${index + 1}`
  const kind = typeof source.kind === 'string' && source.kind !== '' ? source.kind : 'alibaba-token-plan'
  return {
    id,
    title: typeof source.title === 'string' && source.title !== '' ? source.title : id.toUpperCase(),
    kind,
    icon: typeof source.icon === 'string' ? source.icon : '',
    tokenRef: typeof source.tokenRef === 'string' ? source.tokenRef : '',
    url: typeof source.url === 'string' ? source.url : '',
    tokenHeader: typeof source.tokenHeader === 'string' ? source.tokenHeader : 'authorization',
    tokenScheme: typeof source.tokenScheme === 'string' ? source.tokenScheme : 'Bearer',
    headers: source.headers !== null && typeof source.headers === 'object' ? source.headers : {},
    jsonPath: source.jsonPath !== null && typeof source.jsonPath === 'object' ? source.jsonPath : {},
    scale: typeof source.scale === 'number' ? source.scale : 1,
  }
}

/**
 * Resolve the directory of user adapters.
 * @param settings - plugin configuration.
 * @returns absolute directory path.
 */
function providersDirectory(settings) {
  const configured = setting(settings.providersDir, '')
  if (typeof configured === 'string' && configured.trim() !== '') return configured
  const profile = process.env.DSH_PROFILE_DIR
  if (typeof profile === 'string' && profile !== '') return join(profile, 'providers')
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'providers')
}

/**
 * Resolve colour thresholds, keeping critical above warn.
 * @param settings - plugin configuration.
 * @returns warnPercent and criticalPercent.
 */
function colorThresholds(settings) {
  const warn = Number(setting(settings.warnPercent, 80))
  const critical = Number(setting(settings.criticalPercent, 95))
  const warnPercent = Number.isFinite(warn) ? Math.min(100, Math.max(1, warn)) : 80
  const criticalPercent = Number.isFinite(critical) ? Math.min(100, Math.max(1, critical)) : 95
  return { warnPercent, criticalPercent: Math.max(criticalPercent, warnPercent) }
}

/**
 * A cordis named logger, tolerant of contexts that do not provide one.
 * @param ctx - plugin context.
 * @returns the logger, or undefined.
 */
function loggerFor(ctx) {
  try {
    return typeof ctx.logger === 'function' ? ctx.logger('quota') : ctx.logger
  } catch {
    return undefined
  }
}

/**
 * Message of an arbitrary thrown value.
 * @param error - thrown value.
 * @returns human-readable text.
 */
function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Delay before the next attempt at one failing provider.
 * @param failures - consecutive failure count, at least 1.
 * @returns milliseconds, bounded by BACKOFF_MAX_MS.
 */
export function backoffFor(failures) {
  const exponent = Math.min(Math.max(failures - 1, 0), BACKOFF_MAX_EXPONENT)
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** exponent)
}

/**
 * Race one adapter against its timeout.
 * @param promise - adapter answer.
 * @param timeoutMs - budget.
 * @returns the adapter answer.
 */
function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs)
    timer.unref?.()
    promise.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * Schedule one callback; the returned disposer clears the timer.
 * @param delayMs - wait before the call.
 * @param callback - work to start.
 * @returns a disposer.
 */
function scheduleAfter(delayMs, callback) {
  const timer = setTimeout(callback, delayMs)
  timer.unref?.()
  return () => clearTimeout(timer)
}

/**
 * One-line state table for the Host log.
 * @param entries - snapshot entries.
 * @returns the line body.
 */
function stateTable(entries) {
  if (entries.length === 0) return 'no providers configured'
  return entries
    .map(entry => `${entry.title} ${entry.state}${typeof entry.percent === 'number' ? ` ${entry.percent}%` : ''}`)
    .join(' · ')
}

/**
 * Install the polling loop and its route.
 * @param ctx - cordis context with `credentials` injected.
 * @param config - validated plugin configuration.
 */
function mount(ctx, config = {}) {
  const settings = config ?? {}
  const logger = loggerFor(ctx)
  const thresholds = colorThresholds(settings)
  const refreshMs = Math.max(MIN_REFRESH_SECONDS, Number(setting(settings.refreshSeconds, 300)) || 300) * 1000
  const providers = (Array.isArray(setting(settings.providers, DEFAULT_PROVIDERS)) ? setting(settings.providers, DEFAULT_PROVIDERS) : DEFAULT_PROVIDERS)
    .map(normalizeProvider)
  const runtime = new Map(providers.map(provider => [provider.id, { failures: 0, nextAttemptAt: 0, last: undefined }]))
  const reads = new Map()
  let stopped = false
  let timer
  let snapshot = {
    providers: providers.map(provider => ({ id: provider.id, title: provider.title, kind: provider.kind, icon: provider.icon, state: 'stale', detail: 'starting' })),
    updatedAt: 0,
  }

  /**
   * Answer one snapshot request, refusing it unless the browser is admitted.
   * @param req - node request.
   * @param res - node response.
   */
  function serve(req, res) {
    const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
    let rejection
    try {
      rejection = typeof connection?.requestRejection === 'function' ? connection.requestRejection({ headers: req.headers }) : undefined
    } catch (error) {
      logger?.warn?.(`quota: cannot verify the caller: ${describeError(error)}`)
      rejection = 401
    }
    if (rejection !== undefined) {
      res.statusCode = rejection
      res.end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD')
      res.end()
      return
    }
    const body = JSON.stringify(payload(snapshot.providers, snapshot.updatedAt, thresholds))
    res.statusCode = 200
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(req.method === 'HEAD' ? undefined : body)
  }

  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
  if (typeof webServer?.register === 'function') {
    ctx.effect(() => webServer.register({ kind: 'exact', path: ROUTE, handler: serve }), `quota: GET ${ROUTE}`)
  } else {
    logger?.warn?.('quota: no webServer service, so the strip has nothing to read')
  }

  /**
   * Poll one provider, applying its backoff and normalising the answer.
   * @param provider - normalised provider.
   * @returns the snapshot entry.
   */
  async function poll(provider) {
    const state = runtime.get(provider.id)
    if (state.nextAttemptAt > Date.now() && state.last !== undefined) {
      // A failed attempt does not throw away the last good number: the strip
      // keeps drawing it and the card says how old it is. Reporting 'stale'
      // instead turned it into a bare glyph, which hid the only value we had
      // and made a provider that was merely retrying look like a dead one.
      return { ...state.last, stale: true }
    }
    const read = reads.get(provider.id)
    if (typeof read !== 'function') {
      return { id: provider.id, title: provider.title, kind: provider.kind, icon: provider.icon, state: 'unsupported', detail: `no adapter for kind ${provider.kind}`, checkedAt: Date.now() }
    }

    let answer
    try {
      answer = await withTimeout(Promise.resolve(read({ ctx, config: provider, timeoutMs: PER_PROVIDER_TIMEOUT_MS })), PER_PROVIDER_TIMEOUT_MS)
      state.failures = 0
      state.nextAttemptAt = 0
    } catch (error) {
      state.failures += 1
      state.nextAttemptAt = Date.now() + backoffFor(state.failures)
      answer = { state: 'error', detail: describeError(error) }
    }

    const entry = { id: provider.id, title: provider.title, kind: provider.kind, icon: provider.icon, checkedAt: Date.now() }
    if (answer !== null && typeof answer === 'object') {
      if (typeof answer.state === 'string') entry.state = answer.state
      if (typeof answer.percent === 'number' && Number.isFinite(answer.percent)) entry.percent = answer.percent
      if (typeof answer.used === 'number' && Number.isFinite(answer.used)) entry.used = answer.used
      if (typeof answer.limit === 'number' && Number.isFinite(answer.limit)) entry.limit = answer.limit
      if (typeof answer.detail === 'string' && answer.detail !== '') entry.detail = answer.detail
      if (Array.isArray(answer.windows)) {
        const windows = answer.windows
          .filter(window => window !== null && typeof window === 'object' && typeof window.used === 'number' && Number.isFinite(window.used))
          .map(window => {
            const entry = {
              label: typeof window.label === 'string' ? window.label : '',
              used: Math.min(100, Math.max(0, window.used)),
            }
            // The adapter already resolved the moment the window starts over;
            // carrying it here is what lets the strip print how long is left.
            if (typeof window.reset === 'string' && window.reset !== '') entry.reset = window.reset
            return entry
          })
        if (windows.length > 0) entry.windows = windows
      }
    }
    if (entry.state === undefined) entry.state = 'error'
    // A transient failure is not the same as a dead provider: the last good
    // number stays on screen, marked so the client can say how old it is.
    // A login that expired or a key that vanished is different — there the
    // old number is meaningless, so the new state wins.
    if (entry.state === 'error' && state.last !== undefined && state.last.state === 'ok') {
      return { ...state.last, stale: true }
    }
    state.last = entry
    return entry
  }

  /** Build one complete snapshot. */
  async function refresh() {
    const entries = await Promise.all(providers.map(poll))
    if (stopped) return
    snapshot = { providers: entries, updatedAt: Date.now() }
    logger?.info?.(`quota: ${stateTable(entries)}`)
  }

  /** Refresh, then wait for the next tick. */
  async function tick() {
    if (stopped) return
    try {
      await refresh()
    } catch (error) {
      logger?.warn?.(`quota: refresh failed: ${describeError(error)}`)
    }
    schedule()
  }

  /** Schedule the next tick with a little jitter so two DSH processes drift apart. */
  function schedule() {
    if (stopped) return
    const jitter = Math.round(refreshMs * 0.1 * Math.random())
    timer = scheduleAfter(refreshMs + jitter, () => {
      timer = undefined
      void tick()
    })
  }

  ctx.effect(() => {
    void (async () => {
      let modules = new Map()
      try {
        modules = await loadModules(providersDirectory(settings), { logger })
      } catch (error) {
        logger?.warn?.(`quota: provider modules failed: ${describeError(error)}`)
      }
      if (stopped) return
      for (const provider of providers) reads.set(provider.id, resolveRead(provider, modules))
      await tick()
    })()

    return () => {
      stopped = true
      if (typeof timer === 'function') timer()
    }
  }, 'quota: polling')
}

/**
 * Cordis entry. A broken poll loop must never fail the plugin tree, so the
 * whole install runs behind one guard and reports through the Host log.
 * @param ctx - cordis context with `credentials` injected.
 * @param config - validated plugin configuration.
 */
export function apply(ctx, config = {}) {
  try {
    mount(ctx, config)
  } catch (error) {
    try {
      loggerFor(ctx)?.warn?.(`quota: not mounted: ${describeError(error)}`)
    } catch {
      // the log is the last thing that may fail
    }
  }
}