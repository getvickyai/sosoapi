import { lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { InputError } from './intent.mjs'

// Standalone publishing can run without My Socials. Never silently ignore an
// existing directory if the companion skill is missing, outdated or unreadable.
export async function checkWriting(target, request, resolved) {
  let Invalid
  try {
    const root = join(homedir(), '.local', 'state', 'sosoapi-setup')
    if (!lstatSync(root, { throwIfNoEntry: false })) return
    const policy = await import('../../sosoapi-setup/scripts/writing.mjs')
    Invalid = policy.Invalid
    if (resolved && (!resolved.workspaceId || !resolved.accountId))
      throw new Invalid('Resolve the workspace and account ID before posting.')
    policy.preflight(
      {
        platform: target.platform,
        account: resolved ? resolved.accountId : target.account,
        text: request.text,
        title: request.title,
      },
      { workspace: resolved?.workspaceId, optional: true },
    )
  } catch (error) {
    throw new InputError(
      Invalid && error instanceof Invalid
        ? error.message
        : 'Cannot verify writing preferences. Check My Socials and the local directory.',
    )
  }
}
