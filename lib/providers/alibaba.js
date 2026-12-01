/**
 * Alibaba Token Plan quota, read through the Bailian CLI.
 *
 * `bl usage token-plan --output json` is the stable interface: the CLI owns
 * the console session, the endpoint and its response envelope, so this plugin
 * never calls the console API itself. A successful payload flattens the
 * windows into keys such as `per5HourPercentage` and
 * `per1DayResetTime`, where the percentage is the consumed fraction. The
 * window with the least left is the one the button reports.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Provider kind this adapter serves. */
export const kind = 'alibaba-token-plan'

/** CLI invocation; the JSON flag keeps parsing independent of localisation. */
const COMMAND = ['usage', 'token-plan', '--output', 'json']
/** A quota payload is a few hundred bytes; one megabyte is already generous. */
const MAX_BUFFER = 1 << 20

/**
 * Compare two nvm version directory names (`v24.22.2`).
 * @param left - first version name.
 * @param right - second version name.
 * @returns numeric comparator result.
 */
function compareVersions(left, right) {
  const a = left.replace(/^v/, '').split('.').map(Number)
  const b = right.replace(/^v/, '').split('.').map(Number)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/**
 * Find the `bl` executable: first on PATH, then in nvm's newest Node.
 * @param options - injectable environment for tests.
 * @returns absolute path, or undefined when the CLI is not installed.
 */
export function findBl({ path = process.env.PATH ?? '', home = homedir(), exists = existsSync, readdir = readdirSync } = {}) {
  for (const directory of path.split(':')) {
    if (directory === '') continue
    const candidate = join(directory, 'bl')
    if (exists(candidate)) return candidate
  }
  const versionsDirectory = join(home, '.nvm', 'versions', 'node')
  let versions
  try {
    versions = readdir(versionsDirectory)
  } catch {
    return undefined
  }
  for (const version of versions.sort(compareVersions).reverse()) {
    const candidate = join(versionsDirectory, version, 'bin', 'bl')
    if (exists(candidate)) return candidate
  }
  return undefined
}

/**
 * Run the CLI once, resolving instead of throwing on a non-zero exit.
 * @param bin - resolved executable path.
 * @param options - timeout, injected executor and abort signal.
 * @returns exit code, stdout and stderr as strings.
 */
function runBl(bin, { timeoutMs, exec = execFile, signal }) {
  return new Promise(resolve => {
    exec(bin, COMMAND, { timeout: timeoutMs, maxBuffer: MAX_BUFFER, encoding: 'utf8', killSignal: 'SIGKILL', signal }, (error, stdout, stderr) => {
      const code = error === null || error === undefined
        ? 0
        : typeof error.code === 'number'
          ? error.code
          : error.code === 'ENOENT'
            ? 'ENOENT'
            : 1
      resolve({ code, error, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })
    })
  })
}

/**
 * Parse the JSON body out of a CLI run that may carry warning lines.
 * @param text - stdout.
 * @returns the parsed object, or undefined.
 */
function parseJson(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

/**
 * Turn an error payload into the provider state it means.
 * @param payload - parsed CLI response.
 * @param stderr - CLI stderr, used when the payload has no message.
 * @returns a provider result.
 */
function classifyFailure(payload, stderr) {
  const message = typeof payload?.error?.message === 'string' ? payload.error.message : stderr.trim()
  const code = payload?.error?.code
  if (code === 3 || /not logged in|expired|log ?in/i.test(message)) {
    return { state: 'needs-login', detail: message || 'console session expired' }
  }
  return { state: 'error', detail: message || 'bl reported an error' }
}

/**
 * Short label of one window: `5h`, `1d`, `1w`, `1m`.
 * @param count - window length.
 * @param unit - Hour, Day, Week or Month.
 * @returns the label printed in front of a bar.
 */
function shortLabel(count, unit) {
  const suffix = unit === 'Month' ? 'm' : unit === 'Hour' ? 'h' : unit === 'Day' ? 'd' : 'w'
  return `${count}${suffix}`
}

/**
 * Human window name from the CLI key parts.
 * @param count - window length.
 * @param unit - Hour, Day, Week or Month.
 * @returns a short label such as `5h window`.
 */
function windowLabel(count, unit) {
  return `${shortLabel(count, unit)} window`
}

/** Longest-first order of the window units, so labels read naturally. */
const UNIT_ORDER = Object.freeze({ Hour: 0, Day: 1, Week: 2, Month: 3 })

/**
 * Read Token Plan usage.
 * @param options - context, provider config, timeout and injectables.
 * @returns a provider result: state plus percent/used/limit/detail.
 */
export async function read({ config = {}, timeoutMs = 15_000, signal, exec = execFile, find = findBl } = {}) {
  const bin = find()
  if (bin === undefined) return { state: 'unsupported', detail: 'bl CLI not found' }

  const { code, error, stdout, stderr } = await runBl(bin, { timeoutMs: config.timeoutMs ?? timeoutMs, exec, signal })
  // bl prints its error envelope on stderr and its quota payload on stdout.
  const payload = parseJson(stdout) ?? parseJson(stderr)

  if (payload?.error !== undefined) return classifyFailure(payload, stderr)
  if (code === 'ENOENT') return { state: 'unsupported', detail: 'bl CLI not found' }
  if (code === 3) return { state: 'needs-login', detail: stderr.trim() || payload?.error?.message || 'console session expired' }
  if (code !== 0) {
    const detail = stderr.trim() || (error instanceof Error ? error.message : '') || `bl exited with ${String(code)}`
    return { state: 'error', detail }
  }
  if (payload === undefined) return { state: 'error', detail: 'bl returned no JSON' }

  const windows = []
  for (const [key, value] of Object.entries(payload)) {
    const match = /^per(\d+)(Hour|Day|Week|Month)Percentage$/.exec(key)
    if (match === null || typeof value !== 'number' || !Number.isFinite(value)) continue
    // The CLI reports a fraction; tolerate a provider that starts reporting 0..100.
    const fraction = value > 1 ? value / 100 : value
    // The reset time is epoch milliseconds and only some windows carry one.
    const resetValue = payload[`per${match[1]}${match[2]}ResetTime`]
    const reset = typeof resetValue === 'number' && Number.isFinite(resetValue) && resetValue > 0
      ? new Date(resetValue).toISOString()
      : undefined
    windows.push({ count: Number(match[1]), unit: match[2], used: Math.min(1, Math.max(0, fraction)), reset })
  }
  if (windows.length === 0) return { state: 'error', detail: 'no quota windows in the bl response' }

  windows.sort((left, right) => (UNIT_ORDER[left.unit] - UNIT_ORDER[right.unit]) || (left.count - right.count))
  const worst = [...windows].sort((left, right) => right.used - left.used)[0]
  return {
    state: 'ok',
    percent: Math.round((1 - worst.used) * 100),
    used: Math.round(worst.used * 1000) / 10,
    limit: 100,
    detail: windowLabel(worst.count, worst.unit),
    windows: windows.map(window => ({
      label: shortLabel(window.count, window.unit),
      used: Math.round(window.used * 1000) / 10,
      reset: window.reset,
    })),
  }
}