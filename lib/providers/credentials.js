/**
 * One credential read for one provider poll.
 *
 * The reference is resolved per poll, never cached, so rotating a key reaches
 * the next refresh without restarting DSH. A reference that is unset is a
 * normal provider state (`no-credential`), not an error: the button keeps
 * its place and simply shows no number.
 */

/**
 * Resolve one credential reference.
 * @param ctx - plugin context carrying the `credentials` service.
 * @param ref - environment-style credential name.
 * @returns `{ value }` on success, otherwise a provider-shaped failure.
 */
export async function resolveCredential(ctx, ref) {
  if (typeof ref !== 'string' || ref.trim() === '') {
    return { state: 'no-credential', detail: 'no credential reference configured' }
  }
  if (typeof ctx?.credentials?.resolve !== 'function') {
    return { state: 'no-credential', detail: 'credential service is unavailable' }
  }
  let resolved
  try {
    resolved = await ctx.credentials.resolve(ref)
  } catch {
    return { state: 'no-credential', detail: `${ref} could not be read` }
  }
  if (typeof resolved?.value !== 'string' || resolved.value === '') {
    return { state: 'no-credential', detail: `${ref} is not set` }
  }
  return { value: resolved.value }
}
