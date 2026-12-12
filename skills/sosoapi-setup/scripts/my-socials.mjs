#!/usr/bin/env node
import { preflight } from './writing.mjs'
import { parseArgs } from 'node:util'
import { check, connectedAccounts, directory, Invalid } from './directory.mjs'
import { openProfile, profiles } from './chrome.mjs'
import { serve } from './server.mjs'

process.umask(0o077)
const help = `My Socials • Node 22.20+
  profiles                      List local Chrome directory names only
  visit --profile DIR --platform NAME   Open one site for an authorized audit
  observe                       Add browser observations (JSON array on stdin)
  sync --workspace ID           Read the authorized SosoAPI workspace
  list [--all] [--brand BRAND]  Recall preferences (--all includes paused)
  preflight --brand BRAND       Check {platform,account,text,title?,alt?} from stdin (workspace uses account ID)
  update                        Save {id,revision,changes} from stdin
  open --id ID                  Request a native window in that Chrome profile
  serve [--demo]                Open the printed private URL on this device
Use the same --workspace ID on each command for a separate workspace directory.
No command publishes, signs in, disconnects or grants access.`

async function input() {
  let value = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    value += chunk
    check(value.length < 2e6, 'Use a smaller batch.')
  }
  return JSON.parse(value)
}
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      workspace: { type: 'string' },
      brand: { type: 'string' },
      all: { type: 'boolean' },
      demo: { type: 'boolean' },
      profile: { type: 'string' },
      platform: { type: 'string' },
      id: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  const [action] = positionals
  if (values.help || !action) return console.log(help)
  const options = {
    profiles: [],
    visit: ['profile', 'platform'],
    observe: ['workspace'],
    sync: ['workspace'],
    list: ['workspace', 'brand', 'all'],
    preflight: ['workspace', 'brand'],
    update: ['workspace'],
    open: ['workspace', 'id'],
    serve: ['workspace', 'demo'],
  }
  check(
    positionals.length === 1 &&
      Object.hasOwn(options, action) &&
      Object.keys(values).every((k) => options[action].includes(k)),
    help,
  )
  const print = (value) => console.log(JSON.stringify(value))
  if (action === 'profiles') return print(profiles())
  if (action === 'visit') {
    await openProfile({ profile: values.profile, platform: values.platform })
    return print({ requested: true })
  }
  check(!(values.demo && values.workspace), 'Run the demo separately.')
  if (action === 'preflight') {
    check(values.brand?.trim(), 'Provide the exact saved brand.')
    return print(preflight(await input(), values))
  }
  const store = directory({ ...values, readOnly: action === 'list' })
  switch (action) {
    case 'observe':
      return print({ observed: store.observe(await input()) })
    case 'sync':
      return print(store.sync(connectedAccounts(store.workspace)))
    case 'list':
      return print(store.list(values))
    case 'update':
      return print(store.update(await input()))
    case 'open':
      await openProfile(store.get(values.id))
      return print({ requested: true })
    case 'serve': {
      if (values.demo) {
        store.observe(
          [
            ['Field Notes', 'threads', '@fieldnotes.example', 'verified', 'Default', 'Studio'],
            ['Field Notes', 'x', '@fieldnotes', 'verified', 'Default', 'Studio'],
            ['Field Notes', 'linkedin', 'Avery Park', 'menu', 'Profile 2', 'Work'],
            ['Personal', 'x', '@avery_weekends', 'menu', 'Default', 'Studio'],
            ['Personal', 'instagram', '@weekend.light', 'login', 'Default', 'Studio'],
            ['Paper Kite', 'facebook', 'Paper Kite Studio', 'review', 'Profile 2', 'Work'],
            ['Paper Kite', 'youtube', '@paperkite.example', 'verified', 'Profile 2', 'Work'],
          ].map(([brand, platform, account, status, profile, profileName]) => ({
            brand,
            platform,
            account,
            status,
            profile,
            profileName,
          })),
        )
        store.update({
          ...store.list()[0],
          changes: {
            language: 'English (US)',
            audience: 'Independent builders',
            voice: 'First person, curious, one concrete detail.',
          },
        })
      }
      const { url } = await serve(store)
      console.log(url)
    }
  }
}
main().catch((error) => {
  console.error(
    error instanceof Invalid
      ? error.message
      : 'Operation failed. Check input, local permissions and CLI availability.',
  )
  process.exitCode = 1
})
