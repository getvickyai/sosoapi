const $ = (id) => document.getElementById(id)
const token = location.hash.slice(1) || sessionStorage.getItem('access')
if (location.hash) {
  sessionStorage.setItem('access', token)
  history.replaceState(null, '', '/')
}
let hk = (localStorage.getItem('language') || navigator.language).startsWith('zh')
const t = (en, zh) => (hk ? zh : en)
function theme(value) {
  document.documentElement.dataset.theme = value
  document.documentElement.style.colorScheme = value === 'auto' ? 'light dark' : value
  const dark =
    value === 'dark' || (value === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('[name=theme-color]').content = dark ? '#10241d' : '#f6f7ef'
}
theme(localStorage.getItem('theme') || 'auto')
matchMedia('(prefers-color-scheme: dark)').onchange = () =>
  theme(document.documentElement.dataset.theme)
const platforms = {
  x: ['X', '𝕏'],
  threads: ['Threads', '@'],
  facebook: ['Facebook', 'f'],
  linkedin: ['LinkedIn', 'in'],
  instagram: ['Instagram', '◎'],
  youtube: ['YouTube', '▶'],
  reddit: ['Reddit', 'r/'],
  tiktok: ['TikTok', '♪'],
  medium: ['Medium', 'M'],
  pinterest: ['Pinterest', 'P'],
}
const statuses = () => ({
  verified: t('Verified', '曾核實登入'),
  connected: t('API listed', 'API 有記錄'),
  menu: t('Menu only', '只見於選單'),
  login: t('Sign in', '要登入'),
  review: t('Check identity', '要確認身份'),
})
const brandName = (b) => b || t('Unassigned', '未分品牌')
const route = (a) => (a.profile ? a.profileName : 'SosoAPI')
function el(tag, cls = '', text = '') {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text) n.textContent = text
  return n
}
function button(text, fn, cls = '', pressed) {
  const n = el('button', cls, text)
  n.type = 'button'
  n.onclick = fn
  if (pressed !== undefined) n.setAttribute('aria-pressed', pressed)
  return n
}
function icon(p) {
  const n = el('span', 'icon ' + p, platforms[p][1])
  n.setAttribute('aria-hidden', 'true')
  n.title = platforms[p][0]
  return n
}
function options(n, items, value) {
  n.replaceChildren(...Object.entries(items).map(([v, label]) => new Option(label, v)))
  n.value = value
}
let timer
function notify(text, error = false) {
  clearTimeout(timer)
  $('toast').textContent = text
  $('toast').hidden = false
  if (!error) timer = setTimeout(() => ($('toast').hidden = true), 3500)
}
async function request(path, data) {
  const response = await fetch('/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok)
    throw Error(
      result.error ||
        t('Reopen the private link from the running skill.', '請用 Skill 提供嘅私人連結重新開啟。'),
    )
  return result
}
async function busy(n, fn) {
  if (n.disabled) return
  n.disabled = true
  n.setAttribute('aria-busy', 'true')
  $('toast').hidden = true
  try {
    await fn()
  } catch (e) {
    notify(e.message, true)
  } finally {
    n.disabled = false
    n.removeAttribute('aria-busy')
  }
}
let rows = [],
  demo = false,
  workspace = null,
  brand = null,
  filter = 'all',
  selected = null,
  limit = 40,
  group = 'brand'
const compact = matchMedia('(max-width: 979px)')
const active = () => rows.filter((r) => !r.archived)
const brands = () =>
  [...new Set(active().map((a) => a.brand))].sort((a, b) =>
    b.length && a.length ? a.localeCompare(b) : b.length - a.length,
  )
const needs = (a) => !a.brand || ['login', 'menu', 'review'].includes(a.status)
function reset() {
  limit = 40
  selected = null
  render()
}
function setBrand(b) {
  brand = b
  filter = 'all'
  $('search').value = ''
  reset()
}
function controls() {
  const managed = active()
  if (brand !== null && !brands().includes(brand)) brand = null
  $('scope').textContent = demo
    ? t('Demo · changes reset on exit', '示範 · 關閉服務後重設')
    : workspace
      ? t('Workspace ', '工作區 ') + workspace
      : t('On this device', '只存喺呢部機')
  $('summary').textContent = t(
    managed.length +
      ' managed · ' +
      new Set(managed.map((a) => a.platform)).size +
      ' platforms · Access checked again before posting',
    '管理中 ' +
      managed.length +
      ' 個帳號 · ' +
      new Set(managed.map((a) => a.platform)).size +
      ' 個平台 · 發文前會再核實身份',
  )
  $('brands').replaceChildren(
    ...[null, ...brands()].map((b) => {
      const group = b === null ? managed : managed.filter((a) => a.brand === b)
      const n = button('', () => setBrand(b), 'brand', b === brand)
      const strip = el('div', 'strip')
      const platforms = [...new Set(group.map((a) => a.platform))]
      strip.append(...platforms.slice(0, 5).map(icon))
      if (platforms.length > 5) strip.append('+' + (platforms.length - 5))
      const count = group.filter(needs).length
      n.append(
        el('strong', '', b === null ? t('All brands', '全部品牌') : brandName(b)),
        el('b', '', String(group.length)),
        strip,
        el(
          'small',
          '',
          count ? t(count + ' to review', count + ' 個待處理') : t('No open checks', '暫無待處理'),
        ),
      )
      return n
    }),
  )
  const scope = managed.filter((a) => brand === null || a.brand === brand)
  const counts = {
    all: scope.length,
    review: scope.filter(needs).length,
    verified: scope.filter((a) => a.status === 'verified').length,
    archived: rows.length - managed.length,
  }
  const labels = {
    all: t('Managed', '管理中'),
    review: t('Needs attention', '待處理'),
    verified: t('Verified', '曾核實'),
    archived: t('All paused', '全部已停管'),
  }
  $('filters').replaceChildren(
    ...Object.keys(counts).map((k) =>
      button(
        labels[k] + '  ' + counts[k],
        () => {
          filter = k
          if (filter === 'archived') brand = null
          reset()
        },
        '',
        filter === k,
      ),
    ),
  )
}
function show(id) {
  selected = id
  if (compact.matches && !history.state?.details) history.pushState({ details: true }, '', '/')
  render()
  if (compact.matches) {
    window.scrollTo(0, 0)
    $('back')?.focus()
  } else if ($('detail').getBoundingClientRect().top < 70)
    $('detail').scrollIntoView({ block: 'start' })
}
function closeDetail() {
  if (history.state?.details) history.back()
  else {
    selected = null
    render()
  }
}
function listing() {
  const query = $('search').value.toLowerCase().trim()
  const visible = rows.filter(
    (a) =>
      (filter === 'archived'
        ? a.archived
        : !a.archived &&
          (brand === null || a.brand === brand) &&
          (filter === 'all' || (filter === 'review' ? needs(a) : a.status === filter))) &&
      [a.account, a.brand, a.platform, route(a), a.profile, a.language].some((v) =>
        v?.toLowerCase().includes(query),
      ),
  )
  const key = (a) =>
    ({
      brand: a.brand,
      platform: platforms[a.platform][0],
      profile: route(a) + (a.profile ? ' · ' + a.profile : ''),
      status: statuses()[a.status],
    })[group]
  const groups = new Map()
  for (const a of visible) {
    const label = key(a)
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(a)
  }
  const result = $('results')
  result.replaceChildren()
  if (!visible.length) {
    const box = el('div', 'empty')
    box.append(
      el(
        'h2',
        '',
        rows.length
          ? t('No matching accounts', '搵唔到符合條件嘅帳號')
          : t('Start with one account', '由一個帳號開始'),
      ),
      el(
        'p',
        '',
        rows.length
          ? t('Try a different search or filter.', '試吓改搜尋字眼或篩選條件。')
          : t(
              'Ask your agent to check your Chrome profiles or list one authorized SosoAPI workspace. Then refresh.',
              '叫 agent 檢查 Chrome profile 或列出已授權嘅 SosoAPI 工作區，再重新整理。',
            ),
      ),
    )
    result.append(box)
  }
  let left = limit
  for (const [name, items] of groups) {
    if (left <= 0) break
    const section = el('section', 'box')
    section.append(
      el('h2', '', (group === 'brand' ? brandName(name) : name) + '  ·  ' + items.length),
    )
    for (const a of items.slice(0, left)) {
      const n = button('', () => show(a.id), 'row', a.id === selected)
      const person = el('div')
      person.append(
        el('strong', '', a.account),
        el('small', '', platforms[a.platform][0] + ' · ' + route(a)),
      )
      n.append(
        icon(a.platform),
        person,
        el('span', 'status ' + a.status, statuses()[a.status]),
        el('span', 'chev', '›'),
      )
      if (filter === 'review' && a.profile) {
        const pair = el('div', 'pair')
        pair.append(n, openButton(a))
        section.append(pair)
      } else section.append(n)
    }
    left -= items.length
    result.append(section)
  }
  if (visible.length > limit)
    result.append(
      button(
        t('Show more', '顯示更多'),
        () => {
          limit += 40
          listing()
        },
        'more',
      ),
    )
}
function openButton(a) {
  const open = button(
    t('Open in ', '用 ') + a.profileName + t(' ↗', ' 開啟 ↗'),
    () =>
      busy(open, async () => {
        await request('open', { id: a.id, revision: a.revision })
        notify(
          t(
            'Chrome requested. Verify the signed-in account.',
            '已要求 Chrome 開啟，請核實登入身份。',
          ),
        )
      }),
    'open',
  )
  open.disabled = demo
  open.setAttribute(
    'aria-label',
    open.textContent + ' · ' + platforms[a.platform][0] + ' · ' + a.account,
  )
  return open
}
function details(a) {
  const pane = $('detail')
  document.body.classList.toggle('selected', !!a)
  pane.hidden = !a
  pane.replaceChildren()
  if (!a) return
  const back = button(t('‹ Accounts', '‹ 帳號清單'), closeDetail, 'back')
  back.id = 'back'
  const heading = el('div', 'identity')
  const who = el('div')
  who.append(
    el('h2', '', a.account),
    el(
      'small',
      '',
      platforms[a.platform][0] + ' · ' + route(a) + (a.profile ? ' (' + a.profile + ')' : ''),
    ),
  )
  heading.append(icon(a.platform), who)
  pane.append(
    back,
    heading,
    el(
      'p',
      'status ' + a.status,
      statuses()[a.status] + ' · ' + new Date(a.observedAt).toLocaleString(hk ? 'zh-HK' : 'en'),
    ),
  )
  if (a.target !== a.account) pane.append(el('small', '', a.target))
  const ref = { id: a.id, revision: a.revision }
  if (a.profile && !a.archived) {
    pane.append(openButton(a))
  }
  const save = async (changes) => {
    const updated = await request('update', { ...ref, changes })
    rows[rows.indexOf(a)] = updated
    if ('archived' in changes) {
      selected = null
      if (history.state?.details) history.back()
    } else if (brand !== null) brand = updated.brand
    render()
    notify(t('Saved on this device.', '已儲存喺呢部機。'))
  }
  if (!a.archived) {
    const form = el('form')
    const fields = {
      brand: t('Brand', '品牌'),
      language: t('Language', '語言'),
      audience: t('Audience', '受眾'),
      voice: t('Voice', '語氣'),
    }
    const choices = el('datalist')
    choices.id = 'choices'
    choices.append(
      ...brands()
        .filter(Boolean)
        .map((b) => new Option(b, b)),
    )
    form.append(choices)
    for (const [k, name] of Object.entries(fields)) {
      const label = el('label', '', name)
      const input = el('input')
      input.name = k
      input.value = a[k]
      input.maxLength = k === 'voice' ? 320 : 100
      if (k === 'brand') {
        input.setAttribute('list', 'choices')
        input.placeholder = t('Choose or create', '揀選或新增品牌')
      }
      label.append(input)
      form.append(label)
    }
    form.append(el('h3', '', t('Agent preferences', 'Agent 委派設定')))
    for (const [k, name] of Object.entries({
      read: t('Read activity', '讀取動態'),
      draft: t('Draft', '寫草稿'),
      publish: t('Publish', '發文'),
    })) {
      const label = el('label', 'policy', name)
      const select = el('select')
      select.name = k
      const values = { off: t('Off', '停用'), ask: t('Ask first', '先批准') }
      if (k !== 'publish') values.allow = t('Allow', '允許')
      options(select, values, a[k])
      label.append(select)
      form.append(label)
    }
    const submit = el('button', 'primary', t('Save preferences', '儲存設定'))
    form.append(
      el(
        'small',
        '',
        t(
          'Guidance only. No access granted. Deletion always requires a specific request or approval.',
          '設定唔會授予權限。刪除內容要逐次明確要求或批准。',
        ),
      ),
      submit,
    )
    form.onsubmit = (e) => {
      e.preventDefault()
      busy(submit, () => save(Object.fromEntries(new FormData(form))))
    }
    pane.append(form)
  }
  const archive = button(
    a.archived ? t('Restore account', '恢復管理') : t('Stop managing', '停止管理'),
    () => busy(archive, () => save({ archived: !a.archived })),
    'pause',
  )
  pane.append(
    archive,
    el(
      'small',
      '',
      t(
        'Keeps your login and settings. Restore from All paused.',
        '保留登入同設定，可喺「全部已停管」恢復。',
      ),
    ),
  )
}
function render() {
  controls()
  listing()
  details(rows.find((a) => a.id === selected))
}
async function load() {
  const data = await request('accounts')
  rows = data.accounts
  demo = data.demo
  workspace = data.workspace
  render()
}
onpopstate = () => {
  selected = null
  render()
}
onkeydown = (e) => {
  if (e.key === 'Escape' && selected) closeDetail()
}
onload = () => {
  document.documentElement.lang = hk ? 'zh-HK' : 'en'
  $('language').textContent = hk ? 'EN' : '繁中'
  $('language').onclick = () => {
    localStorage.setItem('language', hk ? 'en' : 'zh')
    location.reload()
  }
  $('theme').value = document.documentElement.dataset.theme
  $('theme').onchange = (e) => {
    theme(e.target.value)
    localStorage.setItem('theme', e.target.value)
  }
  $('search').placeholder = t(
    'Search account, platform or Chrome profile',
    '搜尋帳號、平台或 Chrome profile',
  )
  $('search').setAttribute('aria-label', $('search').placeholder)
  $('search').oninput = () => {
    limit = 40
    listing()
  }
  options(
    $('group'),
    {
      brand: t('By brand', '按品牌'),
      platform: t('By platform', '按平台'),
      profile: t('By profile', '按 Chrome profile'),
      status: t('By status', '按狀態'),
    },
    group,
  )
  $('group').setAttribute('aria-label', t('Group accounts', '分組'))
  $('group').onchange = (e) => {
    group = e.target.value
    listing()
  }
  $('reload').textContent = t('↻ Refresh', '↻ 重新整理')
  $('reload').onclick = () => busy($('reload'), load)
  $('reload').click()
}
