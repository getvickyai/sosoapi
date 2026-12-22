import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { buildDemoPlan } from '../skills/sosoapi-timeline/scripts/demo-plan.mjs'
import { Invalid, resolveSafeMediaPath, validatePlan } from '../skills/sosoapi-timeline/scripts/schema.mjs'
import { parseByteRange, serveTimeline } from '../skills/sosoapi-timeline/scripts/server.mjs'

const { chromium } = createRequire(
  new URL('../skills/meta-browser-post/package.json', import.meta.url),
)('playwright-core')

test('timeline plan validation accepts demo fixture and rejects broken references, non-https URLs, and traversal paths', () => {
  const demo = buildDemoPlan()
  const { plan } = validatePlan(demo)
  assert.equal(plan.drops.length, 4)
  assert.equal(plan.slots.length, 11)

  const badDrop = structuredClone(demo)
  badDrop.slots[0].dropId = 'missing-drop'
  assert.throws(() => validatePlan(badDrop), Invalid)

  const badChannel = structuredClone(demo)
  badChannel.slots[0].channel = 'unknown-ch'
  assert.throws(() => validatePlan(badChannel), Invalid)

  const badLiveUrl = structuredClone(demo)
  badLiveUrl.slots[0].liveUrl = 'javascript:alert(1)'
  assert.throws(() => validatePlan(badLiveUrl), Invalid)

  const badMedia = structuredClone(demo)
  badMedia.slots[0].thumb = '../../etc/passwd'
  assert.throws(() => validatePlan(badMedia), Invalid)

  const badExt = structuredClone(demo)
  badExt.slots[0].thumb = 'notes/secret.txt'
  assert.throws(() => validatePlan(badExt), Invalid)

  const badTz = structuredClone(demo)
  badTz.timezones = [{ label: 'BAD', timeZone: 'Mars/Olympus_Mons' }]
  assert.throws(() => validatePlan(badTz), Invalid)

  const badScheduled = structuredClone(demo)
  badScheduled.slots[0].scheduledAt = 'tomorrow at noon'
  assert.throws(() => validatePlan(badScheduled), Invalid)

  const validOffset = structuredClone(demo)
  validOffset.slots[0].scheduledAt = '2026-12-23T11:30:00+08:00'
  assert.equal(validatePlan(validOffset).plan.slots[0].scheduledAt, '2026-12-23T11:30:00+08:00')
})

test('HTTP 206/416 byte-range streaming, HEAD support, and path-traversal / symlink-escape guards', async (t) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sosoapi-timeline-'))
  const outside = mkdtempSync(path.join(os.tmpdir(), 'sosoapi-outside-'))
  t.after(() => {
    rmSync(tmp, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })

  // Create synthetic MP4 bytes (1024 bytes of deterministic content)
  const videoBytes = Buffer.alloc(1024)
  for (let i = 0; i < videoBytes.length; i++) videoBytes[i] = i % 251
  writeFileSync(path.join(tmp, 'clip.mp4'), videoBytes)

  // Secret outside file + symlink pointing outside mediaRoot
  writeFileSync(path.join(outside, 'leak.mp4'), Buffer.from('SECRET_OUTSIDE_MEDIA'))
  symlinkSync(path.join(outside, 'leak.mp4'), path.join(tmp, 'escape.mp4'))

  assert.equal(resolveSafeMediaPath('../leak.mp4', tmp), null)
  assert.equal(resolveSafeMediaPath('%2e%2e/leak.mp4', tmp), null)
  assert.equal(resolveSafeMediaPath('escape.mp4', tmp), null)
  assert.ok(resolveSafeMediaPath('clip.mp4', tmp)?.endsWith('clip.mp4'))

  // Range parser edge checks
  assert.deepEqual(parseByteRange('bytes=0-99', 1024), { kind: 'partial', start: 0, end: 99, length: 100 })
  assert.deepEqual(parseByteRange('bytes=900-', 1024), { kind: 'partial', start: 900, end: 1023, length: 124 })
  assert.deepEqual(parseByteRange('bytes=-64', 1024), { kind: 'partial', start: 960, end: 1023, length: 64 })
  assert.equal(parseByteRange('bytes=2000-2100', 1024).kind, 'unsatisfiable')
  assert.equal(parseByteRange('bytes=500-100', 1024).kind, 'unsatisfiable')
  assert.equal(parseByteRange('items=0-5', 1024).kind, 'invalid')

  const { plan } = validatePlan(buildDemoPlan())
  const { server, port, token, mediaPrefix } = await serveTimeline({
    plan,
    demo: false,
    mediaRoot: tmp,
  })
  t.after(() => server.close())

  const base = `http://127.0.0.1:${port}`

  // Unauthorized /api/plan fails closed with 403
  const unauth = await fetch(`${base}/api/plan`)
  assert.equal(unauth.status, 403)
  const csp = unauth.headers.get('content-security-policy') || ''
  assert.match(csp, /style-src 'self'/)
  assert.ok(!csp.includes('unsafe-inline'))

  // Wrong Origin fails closed with 403
  const badOrigin = await fetch(`${base}/api/plan`, {
    headers: { Authorization: `Bearer ${token}`, Origin: 'https://evil.example' },
  })
  assert.equal(badOrigin.status, 403)

  // Authorized /api/plan returns 200
  const okPlan = await fetch(`${base}/api/plan`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  assert.equal(okPlan.status, 200)

  // Full 200 GET
  const full = await fetch(`${base}${mediaPrefix}clip.mp4`)
  assert.equal(full.status, 200)
  assert.equal(full.headers.get('accept-ranges'), 'bytes')
  assert.equal(full.headers.get('content-type'), 'video/mp4')
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), videoBytes)

  // Partial 206 middle range
  const part = await fetch(`${base}${mediaPrefix}clip.mp4`, {
    headers: { Range: 'bytes=100-199' },
  })
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-range'), 'bytes 100-199/1024')
  assert.equal(part.headers.get('content-length'), '100')
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), videoBytes.subarray(100, 200))

  // Suffix 206 range
  const suffix = await fetch(`${base}${mediaPrefix}clip.mp4`, {
    headers: { Range: 'bytes=-32' },
  })
  assert.equal(suffix.status, 206)
  assert.equal(suffix.headers.get('content-range'), 'bytes 992-1023/1024')
  assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), videoBytes.subarray(992, 1024))

  // HEAD request with Range
  const head = await fetch(`${base}${mediaPrefix}clip.mp4`, {
    method: 'HEAD',
    headers: { Range: 'bytes=0-15' },
  })
  assert.equal(head.status, 206)
  assert.equal(head.headers.get('content-length'), '16')
  assert.equal((await head.arrayBuffer()).byteLength, 0)

  // Out-of-bounds range returns 416
  const oob = await fetch(`${base}${mediaPrefix}clip.mp4`, {
    headers: { Range: 'bytes=5000-6000' },
  })
  assert.equal(oob.status, 416)
  assert.equal(oob.headers.get('content-range'), 'bytes */1024')

  // Traversal & symlink escape blocked
  const trav1 = await fetch(`${base}${mediaPrefix}%2e%2e/leak.mp4`)
  assert.equal(trav1.status, 404)
  const trav2 = await fetch(`${base}${mediaPrefix}escape.mp4`)
  assert.equal(trav2.status, 404)
})

test('timeline CLI validate command verifies a local plan file cleanly', (t) => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sosoapi-cli-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const planPath = path.join(tmp, 'plan.json')
  writeFileSync(planPath, JSON.stringify(buildDemoPlan()))
  const out = execFileSync(
    process.execPath,
    [new URL('../skills/sosoapi-timeline/scripts/timeline.mjs', import.meta.url).pathname, 'validate', '--plan', planPath],
    { encoding: 'utf8' },
  )
  const parsed = JSON.parse(out)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.drops, 4)
  assert.equal(parsed.slots, 11)
})

test('Story Timeline Studio renders SosoAPI Light/Dark themes, flat multi-platform grid, wave approvals, and zero-overflow 390px mobile', async (t) => {
  const { plan } = validatePlan(buildDemoPlan())
  const { server, url } = await serveTimeline({ plan, demo: true })
  t.after(() => server.close())

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(5000)

  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })

  await page.goto(url)
  await page.locator('.flat-item').first().waitFor()

  // Default Light theme SosoAPI paper look
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light')
  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  assert.equal(lightBg, 'rgb(246, 247, 239)')

  // Mini-timeline has dual-timezone NOW marker and drops
  await page.locator('.mt-now').waitFor()
  assert.ok((await page.locator('.mt-node').count()) >= 4)

  // Flat grid renders all 4 platforms of Launch Now drop simultaneously (X, LinkedIn, Threads US, Threads HK)
  assert.equal(await page.locator('.flat-item').count(), 4)
  assert.equal(await page.locator('.x-shell').count(), 1)
  assert.equal(await page.locator('.li-card').count(), 1)
  assert.equal(await page.locator('.th-shell').count(), 2)

  // Toggle 390px device preview and Fold / Full Copy
  await page.locator('[data-st-device="phone"]').click()
  assert.equal(await page.locator('.flat-grid.phone-grid').count(), 1)
  await page.locator('[data-st-fold="1"]').click()
  assert.match(await page.locator('[data-st-fold="1"]').textContent(), /Full Copy/)
  await page.locator('[data-st-device="feed"]').click()

  // By Story vs By Date toggle
  await page.locator('[data-gmode="clock"]').click()
  await page.locator('.tl-day-pill').first().waitFor()
  await page.locator('[data-gmode="story"]').click()

  // 1-click Approve Wave & Next advances and updates counter
  await page.locator('#stApproveWaveNext').click()
  assert.match(await page.locator('#topProgress').textContent(), /4 \/ 7 Approved/)
  assert.match(await page.locator('#btnCopyApprovalSummary').textContent(), /Copy Approved \(4\)/)

  // Switch to Dark SOTA obsidian-graphite theme
  await page.locator('#topThemeBtn').click()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  assert.equal(darkBg, 'rgb(9, 12, 11)')

  // Verify live countdown badges exist across Mini-Timeline, Drop header, Rail rows, and Flat cards
  const cdSummary = await page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-countdown-at]')]
    return {
      total: els.length,
      kinds: [...new Set(els.map((e) => e.dataset.cdKind))].sort(),
      texts: els.map((e) => e.textContent),
    }
  })
  assert.ok(cdSummary.total >= 10, `Expected >=10 countdown badges, got ${cdSummary.total}`)
  assert.ok(cdSummary.kinds.includes('overdue'))
  assert.ok(cdSummary.kinds.includes('soon'))
  assert.ok(cdSummary.kinds.includes('upcoming'))
  assert.ok(cdSummary.kinds.includes('live'))
  assert.ok(cdSummary.texts.some((t) => /⚠️ Due \d+m ago/.test(t)))
  assert.ok(cdSummary.texts.some((t) => /^in \d+m$/.test(t)))
  assert.ok(cdSummary.texts.some((t) => /^in \d+h \d+m$/.test(t)))
  assert.ok(cdSummary.texts.some((t) => /^Live \d+h ago$/.test(t)))

  // Verify in-place tick updates countdown text WITHOUT replacing DOM nodes (protects <video> playback)
  const tickCheck = await page.evaluate(() => {
    const firstSoon = document.querySelector('[data-cd-kind="soon"]')
    const card = document.querySelector('.flat-item')
    const beforeText = firstSoon.textContent
    card.__marker = 'preserved'
    window.__timelineTick(Date.now() + 5 * 60_000)
    return {
      beforeText,
      afterText: firstSoon.textContent,
      nodePreserved: document.querySelector('.flat-item')?.__marker === 'preserved',
      sameBadgeEl: firstSoon.isConnected,
    }
  })
  assert.notEqual(tickCheck.beforeText, tickCheck.afterText)
  assert.equal(tickCheck.nodePreserved, true)
  assert.equal(tickCheck.sameBadgeEl, true)

  // Zero horizontal overflow across desktop & mobile widths
  for (const width of [1440, 1024, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    assert.ok(fits, `Horizontal overflow at width ${width}`)
  }

  // Mobile slide-in stage & back button at 390px
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.tl-row').first().click()
  assert.equal(await page.evaluate(() => document.body.classList.contains('mob-stage-open')), true)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.locator('#stBackMob').click()
  assert.equal(await page.evaluate(() => document.body.classList.contains('mob-stage-open')), false)

  assert.deepEqual(errors, [])
})
