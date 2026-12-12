import { check, directory, sites } from './directory.mjs'

export { Invalid } from './directory.mjs'

const handle = (s) => s.trim().replace(/^@/, '').toLowerCase()
const english = /^(?:en(?:[-_]us)?|english(?:\s*\(us\))?|us english|american english)$/i

// A script mismatch is a reason to stop for review. Passing is not language detection.
export function preflight(
  { platform, account, text, title = '', alt = '' },
  { workspace = null, brand, optional = false } = {},
) {
  check(
    typeof platform === 'string' &&
      Object.hasOwn(sites, platform) &&
      typeof account === 'string' &&
      handle(account),
  )
  check([text, title, alt].every((value) => typeof value === 'string'))
  const db = directory({ workspace, readOnly: true })
  try {
    const matches = db
      .list({ all: true })
      .filter(
        (row) =>
          row.platform === platform &&
          (workspace
            ? row.target === account
            : row.target === account || handle(row.account) === handle(account)),
      )
    if (!matches.length && optional) return null
    check(matches.length === 1, 'Resolve one exact saved destination before posting.')
    const row = matches[0]
    check(!row.archived && row.publish === 'ask', 'Publishing is paused or disabled.')
    check(!brand || row.brand === brand, 'The destination does not match the requested brand.')
    check(row.language && row.audience, 'Set the destination language and audience before posting.')
    if (english.test(row.language.trim())) {
      check(
        ![text, title, alt].some((value) =>
          /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value),
        ),
        'Copy conflicts with the saved English preference. Review the final text.',
      )
    }
    return {
      platform,
      account: row.account,
      brand: row.brand,
      language: row.language,
      audience: row.audience,
    }
  } finally {
    db.close()
  }
}
