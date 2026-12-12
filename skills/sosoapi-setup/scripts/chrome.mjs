import { homedir } from 'node:os'
import { join } from 'node:path'
import { readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { check, profilePattern, sites } from './directory.mjs'

function chrome() {
  switch (process.platform) {
    case 'darwin':
      return [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        join(homedir(), 'Library/Application Support/Google/Chrome'),
      ]
    case 'linux':
      return ['/usr/bin/google-chrome', join(homedir(), '.config/google-chrome')]
    case 'win32':
      return [
        join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
        join(process.env.LOCALAPPDATA, 'Google/Chrome/User Data'),
      ]
    default:
      return []
  }
}
export function profiles(root = chrome()[1]) {
  if (!root) return []
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((p) => p.isDirectory() && profilePattern.test(p.name))
      .map((p) => p.name)
      .sort()
  } catch {
    return []
  }
}
export function openProfile(row, [exe, root] = chrome(), launch = spawn) {
  check(
    row &&
      !row.archived &&
      exe &&
      profiles(root).includes(row.profile) &&
      Object.hasOwn(sites, row.platform),
    'Check the Chrome installation and profile. No other profile was opened.',
  )
  return new Promise((resolve, reject) => {
    const child = launch(
      exe,
      [
        '--user-data-dir=' + root,
        '--profile-directory=' + row.profile,
        '--new-window',
        sites[row.platform],
      ],
      { detached: true, stdio: 'ignore', shell: false },
    )
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
