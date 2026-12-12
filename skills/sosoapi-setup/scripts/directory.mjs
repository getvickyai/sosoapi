import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { chmodSync, lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'

export const sites = Object.freeze({
  threads: 'https://www.threads.com/',
  instagram: 'https://www.instagram.com/',
  x: 'https://x.com/home',
  linkedin: 'https://www.linkedin.com/feed/',
  facebook: 'https://www.facebook.com/',
  youtube: 'https://www.youtube.com/',
  reddit: 'https://www.reddit.com/',
  tiktok: 'https://www.tiktok.com/',
  pinterest: 'https://www.pinterest.com/',
  medium: 'https://medium.com/',
})
export class Invalid extends Error {}
export function check(value, message = 'Invalid directory input.') {
  if (!value) throw new Invalid(message)
}
function field(value, max = 120, empty = false) {
  check(
    typeof value === 'string' &&
      (empty || value.trim()) &&
      value.length <= max &&
      !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value),
    'Expected short, plain text.',
  )
  return value.trim()
}
function only(data, allowed) {
  check(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.keys(data).every((key) => allowed.includes(key)),
    'Unexpected fields. Supply only directory metadata.',
  )
}
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const profilePattern = /^(Default|Profile [1-9]\d{0,5})$/
function databasePath(workspace, readOnly) {
  const dir = join(homedir(), '.local', 'state', 'sosoapi-setup')
  if (!readOnly) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir, { throwIfNoEntry: false })
  if (readOnly && !stat) return null
  check(
    stat.isDirectory() && (!process.getuid || stat.uid === process.getuid()),
    'Unsafe directory.',
  )
  for (let p = realpathSync(dir); p !== dirname(p); p = dirname(p)) {
    check(!lstatSync(join(p, '.git'), { throwIfNoEntry: false }), 'Store My Socials outside Git.')
  }
  if (readOnly) check((stat.mode & 0o077) === 0, 'Directory must be private.')
  else chmodSync(dir, 0o700)
  const file = join(dir, hash(workspace) + '.sqlite')
  const existing = lstatSync(file, { throwIfNoEntry: false })
  check(!existing || (existing.isFile() && existing.nlink === 1), 'Unsafe database file.')
  return readOnly && !existing ? null : file
}

const defaults = {
  brand: '',
  language: '',
  audience: '',
  voice: '',
  read: 'ask',
  draft: 'allow',
  publish: 'ask',
  archived: false,
}
function settings(input) {
  only(input, Object.keys(defaults))
  const result = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'archived') check(typeof value === 'boolean')
    else if (['read', 'draft', 'publish'].includes(key)) {
      check(
        ['ask', 'off'].includes(value) || (key !== 'publish' && value === 'allow'),
        'Publishing requires approval.',
      )
    } else {
      result[key] = field(value, key === 'voice' ? 320 : 100, true)
      continue
    }
    result[key] = value
  }
  return result
}

function observation(input, workspace, api) {
  const common = ['platform', 'account', 'target', 'brand']
  only(input, api ? common : [...common, 'profile', 'profileName', 'status'])
  const { platform } = input
  check(typeof platform === 'string' && Object.hasOwn(sites, platform), 'Unknown platform.')
  const account = field(input.account)
  const target = field(input.target ?? account, 180)
  const profile = api ? null : field(input.profile)
  const status = api ? 'connected' : input.status
  if (!api) {
    check(profilePattern.test(profile), 'Use a Chrome directory such as Default or Profile 2.')
    check(['verified', 'menu', 'login', 'review'].includes(status), 'Unknown observation.')
  }
  return {
    id: hash([workspace, platform, profile, target]),
    platform,
    account,
    target,
    profile,
    profileName: api ? '' : field(input.profileName ?? profile),
    status,
    observedAt: new Date().toISOString(),
  }
}

export function directory({ workspace = null, demo = false, readOnly = false } = {}) {
  if (workspace !== null)
    check(
      field(workspace) === workspace && /^[\w-]+$/.test(workspace),
      'Use the exact workspace ID.',
    )
  const file = demo ? ':memory:' : databasePath(workspace, readOnly)
  if (file === null) return { list: () => [], close: () => {} }
  const db = new DatabaseSync(file, { readOnly })
  if (!readOnly)
    db.exec(
      'PRAGMA busy_timeout=2500; CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, data TEXT NOT NULL)',
    )
  const lookup = db.prepare('SELECT data FROM accounts WHERE id = ?')
  const write = db.prepare('INSERT OR REPLACE INTO accounts VALUES (?,?)')
  function get(id) {
    check(typeof id === 'string')
    const row = lookup.get(id)
    return row && JSON.parse(row.data)
  }
  function save(item) {
    write.run(item.id, JSON.stringify(item))
    return item
  }
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function ingest(items, api) {
    check(
      Array.isArray(items) && items.length <= 2000,
      'Supply an array of up to 2000 observations.',
    )
    return transaction(() => {
      const seen = new Set()
      for (const input of items) {
        const row = observation(input, workspace, api)
        check(!seen.has(row.id), 'Duplicate destination. Use distinct, stable targets.')
        seen.add(row.id)
        const prev = get(row.id)
        const seed = settings({ brand: input.brand ?? '' })
        save({ ...defaults, ...seed, ...prev, ...row, revision: (prev?.revision ?? 0) + 1 })
      }
      return seen.size
    })
  }
  return {
    demo,
    workspace,
    get,
    close: () => db.close(),
    list: ({ all = false, brand } = {}) =>
      db
        .prepare('SELECT data FROM accounts ORDER BY rowid')
        .all()
        .map((row) => JSON.parse(row.data))
        .filter((row) => (all || !row.archived) && (!brand || brand === row.brand)),
    observe: (items) => ingest(items, false),
    sync(accounts) {
      check(workspace && Array.isArray(accounts), 'Specify a workspace and its account list.')
      const rows = []
      for (const a of accounts) {
        check(a && (!a.workspace_id || a.workspace_id === workspace), 'Workspace mismatch.')
        if (!Object.hasOwn(sites, a.platform)) continue
        rows.push({ platform: a.platform, target: field(a.id), account: a.handle || a.id })
      }
      return { imported: ingest(rows, true), skipped: accounts.length - rows.length }
    },
    update({ id, revision, changes }) {
      return transaction(() => {
        const current = get(id)
        check(
          current && revision === current.revision,
          'Account changed. Refresh and review before saving.',
        )
        return save({ ...current, ...settings(changes), revision: revision + 1 })
      })
    },
  }
}

export function connectedAccounts(workspace, run = spawnSync) {
  check(workspace, 'Specify --workspace ID.')
  const reply = run(
    'npx',
    ['-y', 'sosoapi@0.5.25', 'api', 'post', '/identity-api/user/social-accounts/list'],
    {
      input: JSON.stringify({ workspace_id: workspace }),
      encoding: 'utf8',
      timeout: 45000,
      shell: process.platform === 'win32',
    },
  )
  check(reply.status === 0, 'Account lookup failed. Check CLI access to this workspace.')
  const response = JSON.parse(reply.stdout)
  check(
    response.http_status === 200 && Array.isArray(response.body?.accounts),
    'Account list unavailable.',
  )
  return response.body.accounts
}
