#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { buildDemoPlan } from './demo-plan.mjs'
import { check, Invalid, validatePlan } from './schema.mjs'
import { serveTimeline } from './server.mjs'

process.umask(0o077)

const HELP = `SosoAPI Story Timeline • Node 22.20+
  serve --demo [--port PORT]                      Launch the built-in multi-timezone demo on 127.0.0.1
  serve --plan FILE [--media-root DIR] [--port PORT]  Serve a local campaign JSON and media via HTTP 206
  validate --plan FILE [--media-root DIR]         Validate a timeline JSON plan without starting a server

Bound strictly to 127.0.0.1 with strict CSP and path-traversal guards.
No command publishes, schedules or modifies provider accounts.`

function loadPlanFile(planFile) {
  const absPlan = path.resolve(planFile)
  check(existsSync(absPlan) && statSync(absPlan).isFile(), `Plan file not found: ${planFile}`)
  let raw
  try {
    raw = JSON.parse(readFileSync(absPlan, 'utf8'))
  } catch (err) {
    throw new Invalid(`Could not parse JSON in ${planFile}: ${err.message}`)
  }
  return { absPlan, ...validatePlan(raw, { planDir: path.dirname(absPlan) }) }
}

function parsePort(portStr) {
  if (portStr === undefined) return 0
  const n = Number(portStr)
  check(Number.isInteger(n) && n >= 0 && n <= 65535, 'Port must be an integer between 0 and 65535.')
  return n
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      demo: { type: 'boolean' },
      plan: { type: 'string' },
      'media-root': { type: 'string' },
      port: { type: 'string' },
      help: { type: 'boolean' },
    },
  })

  const [action] = positionals
  if (values.help || !action) {
    console.log(HELP)
    return
  }

  check(positionals.length === 1 && ['serve', 'validate'].includes(action), HELP)

  if (action === 'validate') {
    check(Boolean(values.plan) && !values.demo, 'Use: validate --plan FILE [--media-root DIR]')
    const { plan, mediaOverrides, absPlan } = loadPlanFile(values.plan)
    const mediaRoot = values['media-root'] ? path.resolve(values['media-root']) : path.dirname(absPlan)
    console.log(
      JSON.stringify({
        ok: true,
        title: plan.title,
        drops: plan.drops.length,
        slots: plan.slots.length,
        channels: Object.keys(plan.channels).length,
        mediaOverrides: Object.keys(mediaOverrides).length,
        mediaRootExists: existsSync(mediaRoot),
      }),
    )
    return
  }

  check(Boolean(values.demo) !== Boolean(values.plan), 'Pass either --demo or --plan FILE.')
  const port = parsePort(values.port)

  if (values.demo) {
    const { plan } = validatePlan(buildDemoPlan())
    const { url } = await serveTimeline({ plan, demo: true, port })
    console.log(url)
    return
  }

  const { plan, mediaOverrides, absPlan } = loadPlanFile(values.plan)
  const mediaRoot = values['media-root'] ? path.resolve(values['media-root']) : path.dirname(absPlan)
  check(existsSync(mediaRoot) && statSync(mediaRoot).isDirectory(), `Media root is not a directory: ${mediaRoot}`)
  const { url } = await serveTimeline({
    plan,
    demo: false,
    mediaRoot,
    mediaOverrides,
    port,
  })
  console.log(url)
}

main().catch((error) => {
  console.error(error instanceof Invalid ? error.message : 'Operation failed. Check input and local permissions.')
  process.exitCode = 1
})
