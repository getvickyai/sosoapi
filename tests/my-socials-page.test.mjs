import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { directory } from '../skills/sosoapi-setup/scripts/directory.mjs'
import { serve } from '../skills/sosoapi-setup/scripts/server.mjs'
const { chromium } = createRequire(
  new URL('../skills/meta-browser-post/package.json', import.meta.url),
)('playwright-core')

test('real My Socials page filters a shared profile, saves, pauses, restores and hands off only the chosen row', async (t) => {
  const d = directory({ demo: true })
  t.after(() => d.close())
  let launched
  const { server, url } = await serve({ ...d, demo: false }, (a) => {
    launched = a
  })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.getByText('Start with one account').waitFor()
  const a = {
    profile: 'Default',
    profileName: 'Studio',
    brand: 'Field Notes',
    account: '@example',
    platform: 'x',
    status: 'verified',
  }
  d.observe([
    a,
    { ...a, brand: 'Personal', account: '@weekend', status: 'menu' },
    { ...a, account: '<script>alert(1)</script>', platform: 'threads', status: 'login' },
  ])
  await page.reload()
  await page.getByRole('button', { name: /Needs attention/ }).click()
  await page.locator('.pair .open').first().click()
  await page.locator('#toast').waitFor()
  assert.equal(launched.account, '@weekend')
  await page.locator('.brand').filter({ hasText: 'Field Notes' }).click()
  assert.equal(await page.locator('.row').count(), 2)
  await page.locator('#search').fill('example')
  await page.locator('.row').click()
  await page.locator('.open').click()
  await page.locator('#toast').waitFor()
  assert.equal(launched.account, '@example')
  await page.locator('[name=language]').fill('English (US)')
  await page.locator('[name=brand]').fill('Lab')
  await page.locator('.primary').click()
  await page.locator('.brand').filter({ hasText: 'Lab' }).waitFor()
  await page.reload()
  await page.locator('.row').filter({ hasText: '@example' }).click()
  assert.equal(await page.locator('[name=language]').inputValue(), 'English (US)')
  await page.locator('.pause').click()
  await page.locator('#detail').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: /All paused/ }).click()
  await page.locator('.row').click()
  await page.getByText('Restore account').click()
  await page.locator('.empty').waitFor()
  assert.equal(d.list().length, 3)
  await page.getByRole('button', { name: /Managed/ }).click()
  await page.locator('#group').selectOption('profile')
  assert.equal(await page.locator('.box').count(), 1)
  for (const width of [1440, 1024, 834, 768, 767, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    assert.ok(await fits(), String(width))
    await page.locator('.row').first().click()
    await page.locator('#detail').waitFor()
    assert.ok(await fits(), String(width))
    if (width < 980) await page.goBack()
    else await page.locator('#back').click()
    await page.locator('#detail').waitFor({ state: 'hidden' })
  }
  await page.locator('#language').click()
  await page.getByText('全部品牌').waitFor()
  await page.locator('#theme').selectOption('dark')
  await page.reload()
  assert.equal(await page.locator('#theme').inputValue(), 'dark')
  assert.deepEqual(errors, [])
})
