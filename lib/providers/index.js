/**
 * Provider adapters: four built-in kinds plus optional user modules.
 *
 * A user module lives in the profile's `providers/` directory as
 * `<kind>.mjs`, exports `read({ ctx, config, timeoutMs, signal })`, and is
 * imported once at plugin start. A module that fails to import is logged and
 * the rest keep working.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as alibaba from './alibaba.js'
import * as http from './http.js'
import * as opencode from './opencode.js'
import * as openrouter from './openrouter.js'

/** Built-in kinds, keyed by the `kind` a provider entry names. */
const BUILTIN = new Map([
  ['alibaba-token-plan', alibaba],
  ['openrouter-key', openrouter],
  ['opencode-go', opencode],
  ['http', http],
])

/**
 * Look up a built-in adapter.
 * @param kind - provider kind.
 * @returns the adapter module, or undefined.
 */
export function builtinProvider(kind) {
  return BUILTIN.get(kind)
}

/**
 * Import every `<kind>.mjs` module from a directory.
 * @param dir - providers directory; missing is not an error.
 * @param options - injectable readdir/import and logger.
 * @returns kind → read function.
 */
export async function loadModules(dir, { readdir = readdirSync, importModule = path => import(pathToFileURL(path).href), logger } = {}) {
  const modules = new Map()
  let files
  try {
    files = readdir(dir)
  } catch {
    return modules
  }
  for (const file of files.sort()) {
    if (!file.endsWith('.mjs')) continue
    const kind = file.slice(0, -'.mjs'.length)
    try {
      const module = await importModule(join(dir, file))
      if (typeof module?.read !== 'function') {
        logger?.warn?.(`quota-strip: ${file} does not export read(), skipped`)
        continue
      }
      modules.set(kind, module.read)
    } catch (error) {
      logger?.warn?.(`quota-strip: cannot load ${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return modules
}

/**
 * Resolve the read function for one configured provider.
 * @param provider - normalised provider entry.
 * @param modules - user modules loaded at start.
 * @returns the read function, or undefined when nothing serves the kind.
 */
export function resolveRead(provider, modules) {
  const builtin = builtinProvider(provider.kind)
  if (builtin !== undefined) return builtin.read
  return modules.get(provider.kind) ?? modules.get(provider.id)
}
