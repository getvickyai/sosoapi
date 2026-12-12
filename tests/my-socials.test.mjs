import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { directory, connectedAccounts } from '../skills/sosoapi-setup/scripts/directory.mjs'
import { profiles, openProfile } from '../skills/sosoapi-setup/scripts/chrome.mjs'
import { serve } from '../skills/sosoapi-setup/scripts/server.mjs'

function temp(t) {
  const path = mkdtempSync(join(tmpdir(), 'directory-test-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
const first = {
  platform: 'x',
  profile: 'Default',
  profileName: 'Studio',
  account: '@example',
  brand: 'Field Notes',
  status: 'verified',
}
const second = { ...first, account: '@weekend', status: 'menu', brand: 'Personal' }
function memory(t, workspace) {
  const d = directory({ demo: true, workspace })
  t.after(() => d.close())
  return d
}
test('fresh agent recalls edits, paused destinations stay paused on recheck and workspaces stay separate', (t) => {
  const home = temp(t)
  const file = 'skills/sosoapi-setup/scripts/my-socials.mjs'
  const run = (args, data) =>
    JSON.parse(
      execFileSync(process.execPath, [file, ...args], {
        env: { ...process.env, HOME: home, USERPROFILE: home },
        input: JSON.stringify(data),
      }),
    )
  run(['observe'], [first, second, { ...first, profile: 'Profile 2' }])
  const [a, b, c] = run(['list'])
  assert.equal(new Set([a.id, b.id, c.id]).size, 3)
  const changes = {
    archived: true,
    language: 'English (US)',
    brand: 'Lab',
    voice: 'Use examples',
    audience: 'Builders',
    publish: 'off',
  }
  run(['update'], { id: a.id, revision: a.revision, changes })
  run(['observe'], [{ ...first, status: 'login' }])
  assert.deepEqual(run(['list']), [b, c])
  const [stored] = run(['list', '--brand', 'Lab', '--all'])
  assert.deepEqual(stored, {
    ...a,
    ...changes,
    status: 'login',
    observedAt: stored.observedAt,
    revision: 3,
  })
  run(['update'], { id: a.id, revision: 3, changes: { archived: false } })
  assert.equal(run(['list', '--brand', 'Lab'])[0].language, changes.language)
  assert.deepEqual(run(['list', '--workspace', 'other']), [])
  const stale = spawnSync(process.execPath, [file, 'update'], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    input: JSON.stringify({ id: a.id, revision: 1, changes }),
  })
  assert.equal(stale.status, 1)
  assert.match(stale.stderr.toString(), /changed/)
})
test('reject invalid or duplicate records atomically and never infer permissions', (t) => {
  const d = memory(t)
  for (const bad of [
    { profile: '../Default' },
    { platform: 'constructor' },
    { url: 'https://invalid.example' },
    { status: 'connected' },
    { read: 'allow' },
    {},
  ]) {
    assert.throws(() => d.observe([first, { ...first, ...bad }]))
    assert.deepEqual(d.list(), [])
  }
  d.observe([first])
  const [a] = d.list()
  for (const changes of [
    { profile: 'Profile 2' },
    { publish: 'allow' },
    { delete: 'allow' },
    { status: 'verified' },
    { read: 'yes' },
    { archived: 'false' },
  ])
    assert.throws(() => d.update({ ...a, changes }))
  assert.equal(d.get(a.id).publish, 'ask')
})
test('workspace import selects only directory metadata, refuses mixed responses and preserves stable IDs', (t) => {
  const d = memory(t, 'work')
  const input = {
    workspace_id: 'work',
    id: 'one',
    platform: 'threads',
    handle: '@paper',
    extra: 'ignored',
  }
  const accounts = connectedAccounts('work', (command, args, opts) => {
    assert.equal(command, 'npx')
    assert.equal(args.at(-1), '/identity-api/user/social-accounts/list')
    assert.equal(JSON.parse(opts.input).workspace_id, 'work')
    return { status: 0, stdout: JSON.stringify({ http_status: 200, body: { accounts: [input] } }) }
  })
  assert.throws(() => d.sync([...accounts, { ...input, workspace_id: 'other' }]))
  assert.deepEqual(d.list(), [])
  assert.deepEqual(d.sync([...accounts, { platform: 'unsupported' }]), { imported: 1, skipped: 1 })
  const [row] = d.list()
  assert.equal(row.status, 'connected')
  assert.equal(row.extra, undefined)
  d.update({ ...row, changes: { brand: 'Studio' } })
  d.sync([{ ...input, handle: '@changed' }])
  assert.equal(d.list().length, 1)
  assert.equal(d.get(row.id).brand, 'Studio')
  assert.equal(d.get(row.id).account, '@changed')
  assert.throws(() => connectedAccounts('work', () => ({ status: 1 })))
})
test('native handoff accepts only an existing profile directory and a fixed platform URL', async (t) => {
  const root = temp(t)
  mkdirSync(join(root, 'Default'))
  symlinkSync(join(root, 'Default'), join(root, 'Profile 2'), 'dir')
  assert.deepEqual(profiles(root), ['Default'])
  let calls = 0
  function launch(exe, args, opts) {
    calls++
    assert.equal(opts.shell, false)
    assert.deepEqual(args, [
      '--user-data-dir=' + root,
      '--profile-directory=Default',
      '--new-window',
      'https://x.com/home',
    ])
    const child = new EventEmitter()
    child.unref = () => {}
    process.nextTick(() => child.emit('spawn'))
    return child
  }
  for (const extra of [
    { archived: true },
    { profile: 'Profile 2' },
    { profile: '--test' },
    { platform: 'file:' },
  ])
    assert.throws(() => openProfile({ ...first, ...extra }, ['fixture', root], launch))
  await openProfile(first, ['fixture', root], launch)
  assert.equal(calls, 1)
})
test('loopback isolates page requests and resolves native actions from stored rows only', async (t) => {
  const d = memory(t)
  d.observe([first])
  const [row] = d.list()
  const opened = []
  const { server, url } = await serve({ ...d, demo: false }, (item) => opened.push(item))
  t.after(() => server.close())
  const link = new URL(url)
  const headers = {
    authorization: 'Bearer ' + link.hash.slice(1),
    'content-type': 'application/json',
  }
  const request = (path, body, extra = {}) =>
    fetch(link.origin + '/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...headers, ...extra },
      body: body ? JSON.stringify(body) : undefined,
    })
  assert.equal((await request('accounts', null, { authorization: '' })).status, 403)
  assert.equal((await request('open', row, { origin: 'http://example.invalid' })).status, 403)
  assert.equal((await request('update', { ...row, changes: { publish: 'allow' } })).status, 400)
  assert.equal((await request('open', { ...row, platform: 'linkedin' })).status, 200)
  assert.deepEqual(opened, [row])
  assert.equal((await request('update', { ...row, changes: { archived: true } })).status, 200)
  assert.equal((await request('open', { ...row, revision: 2 })).status, 400)
  assert.equal(opened.length, 1)
})

test('preflight requires one active destination, checks all copy and never stores it', (t) => {
  const home = temp(t)
  const run = (args, data) =>
    spawnSync(process.execPath, ['skills/sosoapi-setup/scripts/my-socials.mjs', ...args], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      input: JSON.stringify(data),
      encoding: 'utf8',
    })
  const check = (overrides, brand = first.brand) =>
    run(['preflight', '--brand', brand], {
      platform: first.platform,
      account: 'Example',
      text: 'I made this. 👇',
      ...overrides,
    })
  assert.match(check().stderr, /exact saved destination/)
  assert.equal(run(['observe'], [first]).status, 0)
  assert.match(check().stderr, /language and audience/)
  const [row] = JSON.parse(run(['list']).stdout)
  assert.equal(
    run(['update'], { ...row, changes: { language: 'en-US', audience: 'US builders' } }).status,
    0,
  )
  const before = run(['list']).stdout
  const ok = check()
  assert.equal(ok.status, 0)
  assert.equal(JSON.parse(ok.stdout).audience, 'US builders')
  assert.doesNotMatch(ok.stdout, /I made this/)
  for (const field of ['text', 'alt', 'title'])
    assert.match(check({ [field]: '更新' }).stderr, /English/)
  assert.match(check({}, 'Wrong').stderr, /brand/)
  assert.match(check({ account: '@other' }).stderr, /exact saved destination/)
  assert.equal(run(['list']).stdout, before)
  assert.equal(run(['update'], { ...row, revision: 2, changes: { language: '中文' } }).status, 0)
  assert.equal(check({ text: '更新' }).status, 0)
  assert.equal(run(['update'], { ...row, revision: 3, changes: { archived: true } }).status, 0)
  assert.match(check().stderr, /paused/)
  assert.equal(run(['observe'], [{ ...first, profile: 'Profile 2' }]).status, 0)
  assert.match(check().stderr, /exact saved destination/)
})
