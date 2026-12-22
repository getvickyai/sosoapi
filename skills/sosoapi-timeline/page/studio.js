(() => {
  const { esc } = window.TimelineRenderers
  const {
    isApprovable,
    formatDualClock,
    formatCountdown,
    buildMiniTimelineHtml,
    buildRailHtml,
    buildStageModel,
  } = window.TimelineViews

  const $ = (id) => document.getElementById(id)
  const token = location.hash.slice(1) || sessionStorage.getItem('sosoapi_timeline_access') || ''
  if (location.hash) {
    sessionStorage.setItem('sosoapi_timeline_access', token)
    history.replaceState(null, '', '/')
  }

  const STORAGE_KEY = 'sosoapi_timeline_approved_v1'
  const THEME_KEY = 'sosoapi_timeline_theme_v1'

  const state = {
    plan: null,
    demo: false,
    mediaPrefix: '',
    demoPrefix: '',
    scope: 'upcoming',
    groupMode: 'story',
    device: 'feed',
    folded: true,
    theme: localStorage.getItem(THEME_KEY) || 'light',
    activeId: '',
    approved: {},
  }

  try {
    state.approved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    state.approved = {}
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light'
    document.documentElement.dataset.theme = state.theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.content = state.theme === 'dark' ? '#090c0b' : '#f6f7ef'
    const btn = $('topThemeBtn')
    if (btn) btn.textContent = state.theme === 'dark' ? 'Light' : 'Dark'
    localStorage.setItem(THEME_KEY, state.theme)
  }

  function saveApprovals() {
    if (state.demo) return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.approved))
  }

  let toastTimer
  function toast(msg) {
    const el = $('toast')
    el.textContent = msg
    el.hidden = !msg
    clearTimeout(toastTimer)
    if (msg) toastTimer = setTimeout(() => (el.hidden = true), 2400)
  }

  async function copyText(str, okMsg) {
    try {
      await navigator.clipboard.writeText(str)
      toast(okMsg)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = str
      document.body.append(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      toast(ok ? okMsg : 'Select text manually to copy.')
    }
  }

  function openLightbox(src, cap) {
    $('lbImg').src = src
    $('lbImg').alt = cap || ''
    $('lbCaption').textContent = cap || ''
    $('lightbox').showModal()
  }

  function resolveMedia(ref) {
    if (!ref) return ''
    if (ref.startsWith('demo:')) return state.demoPrefix + encodeURIComponent(ref.slice(5))
    return (
      state.mediaPrefix +
      ref
        .split('/')
        .map((part) => encodeURIComponent(part))
        .join('/')
    )
  }

  function getScopedSlots() {
    if (!state.plan) return []
    return state.plan.slots.filter((s) => {
      if (state.scope === 'upcoming') return s.status !== 'LIVE'
      if (state.scope === 'videos') return s.mediaType === 'video'
      if (state.scope === 'live') return s.status === 'LIVE'
      return true
    })
  }

  function ensureValidActive(visible) {
    if (!visible.length) return null
    if (!visible.some((s) => s.id === state.activeId)) {
      const firstPending = visible.find((s) => isApprovable(s) && !state.approved[s.id])
      state.activeId = (firstPending || visible[0]).id
    }
    return visible.find((s) => s.id === state.activeId) || visible[0]
  }

  function openMobileStage() {
    if (window.innerWidth > 1040) return
    if (!document.body.classList.contains('mob-stage-open')) {
      document.body.classList.add('mob-stage-open')
      if (!history.state?.mobStage) history.pushState({ mobStage: true }, '', '/')
    }
  }

  function closeMobileStage() {
    if (history.state?.mobStage) history.back()
    else document.body.classList.remove('mob-stage-open')
  }

  function updateTopChrome() {
    if (!state.plan) return
    $('topTitle').textContent = state.plan.subtitle || state.plan.title
    document.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.scope === state.scope))
    })

    const actionPool = state.plan.slots.filter((s) => isApprovable(s))
    const approvedCount = actionPool.filter((s) => state.approved[s.id]).length
    const prog = $('topProgress')
    prog.textContent = `${approvedCount} / ${actionPool.length} Approved`
    prog.classList.toggle('done', approvedCount > 0)

    const exportBtn = $('btnCopyApprovalSummary')
    exportBtn.textContent = approvedCount ? `Copy Approved (${approvedCount})` : 'Copy Approved (0)'
    exportBtn.classList.toggle('ready', approvedCount > 0)
  }

  function renderMiniTimeline(activeSlot) {
    const bar = $('miniTimeline')
    if (!state.plan) return
    bar.innerHTML = buildMiniTimelineHtml(state.plan, activeSlot)
    bar.querySelectorAll('[data-mt-drop]').forEach((btn) => {
      btn.onclick = () => {
        const dropId = btn.dataset.mtDrop
        const drop = state.plan.drops.find((d) => d.id === dropId)
        if (drop?.isPast && state.scope === 'upcoming') state.scope = 'all'
        else if (!drop?.isPast && state.scope === 'live') state.scope = 'upcoming'
        const first = state.plan.slots.find((s) => s.dropId === dropId)
        if (first) selectAndScroll(first.id)
      }
    })
  }

  function renderRail(visible) {
    const rail = $('tlRail')
    rail.innerHTML = buildRailHtml(state.plan, state, resolveMedia, visible)

    rail.querySelectorAll('[data-gmode]').forEach((btn) => {
      btn.onclick = () => {
        state.groupMode = btn.dataset.gmode
        renderTimeline()
      }
    })

    rail.querySelectorAll('[data-open-drop]').forEach((card) => {
      const head = card.querySelector('.tl-drop-head')
      if (!head) return
      head.onclick = () => {
        const first = visible.find((s) => s.dropId === card.dataset.openDrop)
        if (!first) return
        state.activeId = first.id
        renderTimeline()
        openMobileStage()
      }
    })

    rail.querySelectorAll('[data-select-slot]').forEach((el) => {
      const activate = () => {
        state.activeId = el.dataset.selectSlot
        renderTimeline()
        const targetCard = document.querySelector(`[data-flat-card="${CSS.escape(el.dataset.selectSlot)}"]`)
        if (targetCard) targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        openMobileStage()
      }
      el.onclick = activate
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          activate()
        }
      }
    })

    rail.querySelectorAll('[data-quick-ok]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation()
        const id = btn.dataset.quickOk
        state.approved[id] = !state.approved[id]
        saveApprovals()
        const slot = state.plan.slots.find((s) => s.id === id)
        toast(state.approved[id] ? `Approved: ${state.plan.channels[slot.channel].label}` : 'Approval removed')
        renderTimeline()
      }
    })

    rail.querySelectorAll('[data-approve-drop]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation()
        const items = state.plan.slots.filter((s) => s.dropId === btn.dataset.approveDrop && isApprovable(s))
        const allOn = items.every((s) => state.approved[s.id])
        for (const it of items) state.approved[it.id] = !allOn
        saveApprovals()
        toast(allOn ? 'Wave approval cleared' : `Approved all ${items.length} platforms in wave`)
        renderTimeline()
      }
    })
  }

  function renderStage(visible, slot) {
    const stage = $('tlStage')
    const { html, drop, prevDrop, nextDrop, approvableGroup } = buildStageModel(
      state.plan,
      state,
      resolveMedia,
      visible,
      slot,
    )
    stage.innerHTML = html
    if (!slot) return

    const backMob = stage.querySelector('#stBackMob')
    if (backMob) backMob.onclick = closeMobileStage

    if (prevDrop) {
      stage.querySelector('#stPrevWave').onclick = () => {
        const first = visible.find((s) => s.dropId === prevDrop.id)
        if (first) selectAndScroll(first.id)
      }
    }
    if (nextDrop) {
      stage.querySelector('#stNextWave').onclick = () => {
        const first = visible.find((s) => s.dropId === nextDrop.id)
        if (first) selectAndScroll(first.id)
      }
    }

    const appWaveBtn = stage.querySelector('#stApproveWaveNext')
    if (appWaveBtn) {
      appWaveBtn.onclick = () => {
        for (const s of approvableGroup) state.approved[s.id] = true
        saveApprovals()
        toast(`Approved all ${approvableGroup.length} platforms in ${drop.shortNav}`)
        if (nextDrop) {
          const first = visible.find((s) => s.dropId === nextDrop.id)
          if (first) return selectAndScroll(first.id)
        }
        renderTimeline()
      }
    }

    const justNextBtn = stage.querySelector('#stJustNextWave')
    if (justNextBtn && nextDrop) {
      justNextBtn.onclick = () => {
        const first = visible.find((s) => s.dropId === nextDrop.id)
        if (first) selectAndScroll(first.id)
      }
    }

    stage.querySelectorAll('[data-flat-ok]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.flatOk
        state.approved[id] = !state.approved[id]
        saveApprovals()
        const s = state.plan.slots.find((x) => x.id === id)
        toast(state.approved[id] ? `Approved: ${state.plan.channels[s.channel].label}` : 'Approval removed')
        renderTimeline()
      }
    })

    stage.querySelectorAll('[data-fcopy-slot]').forEach((btn) => {
      btn.onclick = () => {
        const s = state.plan.slots.find((x) => x.id === btn.dataset.fcopySlot)
        if (!s) return
        const ch = state.plan.channels[s.channel]
        const kind = btn.dataset.fcopyKind
        if (kind === 'main') copyText(s.post.text, `Copied ${ch.label} post`)
        else if (kind === 'reply') copyText(s.post.reply, `Copied ${ch.label} reply #1`)
        else if (kind === 'alt') copyText(s.post.alt, `Copied ${ch.label} alt text`)
        else if (kind.startsWith('post-')) {
          const idx = Number(kind.slice(5))
          copyText(s.post.posts[idx].text, `Copied ${ch.label} post ${idx + 1}`)
        }
      }
    })

    stage.querySelectorAll('[data-st-device]').forEach((btn) => {
      btn.onclick = () => {
        state.device = btn.dataset.stDevice
        renderStage(visible, slot)
      }
    })
    stage.querySelector('[data-st-fold]').onclick = () => {
      state.folded = !state.folded
      renderStage(visible, slot)
    }
    stage.querySelectorAll('[data-unfold]').forEach((btn) => {
      btn.onclick = () => {
        state.folded = false
        renderStage(visible, slot)
      }
    })
    stage.querySelectorAll('[data-fold-now]').forEach((btn) => {
      btn.onclick = () => {
        state.folded = true
        renderStage(visible, slot)
      }
    })
    stage.querySelectorAll('[data-zoom]').forEach((el) => {
      const open = () => openLightbox(el.dataset.zoom, el.dataset.cap || '')
      el.onclick = open
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          open()
        }
      }
    })
  }

  function selectAndScroll(id) {
    state.activeId = id
    renderTimeline()
    const node = document.querySelector(`[data-select-slot="${CSS.escape(id)}"]`)
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  function tickLiveTimers(nowMs = Date.now()) {
    if (!state.plan) return
    const clocks = formatDualClock(state.plan, nowMs)
    const miniEl = document.querySelector('[data-live-now="mini"]')
    if (miniEl) {
      const nowText = clocks.map((c) => `${c.flag ? c.flag + ' ' : ''}${c.text} ${c.label}`).join(' · ')
      miniEl.textContent = `NOW · ${nowText}`
    }
    const pEl = document.querySelector('[data-live-now="rail-primary"]')
    if (pEl && clocks[0]) {
      pEl.textContent = `NOW · ${`${clocks[0].flag} ${clocks[0].text} ${clocks[0].label}`.trim()}`
    }
    const sEl = document.querySelector('[data-live-now="rail-secondary"]')
    if (sEl && clocks[1]) {
      sEl.textContent = `${clocks[1].flag} ${clocks[1].text} ${clocks[1].label}`.trim()
    }
    document.querySelectorAll('[data-countdown-at]').forEach((el) => {
      const cd = formatCountdown(el.dataset.countdownAt, el.dataset.countdownStatus, nowMs)
      if (!cd) return
      if (el.textContent !== cd.text) el.textContent = cd.text
      if (el.dataset.cdKind !== cd.kind) el.dataset.cdKind = cd.kind
    })
  }

  function renderTimeline() {
    updateTopChrome()
    const visible = getScopedSlots()
    const active = ensureValidActive(visible)
    renderMiniTimeline(active)
    renderRail(visible)
    renderStage(visible, active)
  }

  async function init() {
    applyTheme(state.theme)

    document.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.onclick = () => {
        state.scope = btn.dataset.scope
        renderTimeline()
      }
    })
    $('topThemeBtn').onclick = () => applyTheme(state.theme === 'dark' ? 'light' : 'dark')
    $('btnCopyApprovalSummary').onclick = () => {
      if (!state.plan) return
      const chosen = state.plan.slots.filter((s) => state.approved[s.id])
      if (!chosen.length) return toast('Approve at least one post or wave first.')
      const lines = [
        `[${state.plan.title} · Approved Queue (${chosen.length})]`,
        ...chosen.map((s) => {
          const ch = state.plan.channels[s.channel]
          return `- ${s.timePrimary} (${s.localWindow}) | ${ch.handle} | ${s.title} (${s.id})`
        }),
      ]
      copyText(lines.join('\n'), `Copied ${chosen.length} approved post${chosen.length === 1 ? '' : 's'}`)
    }
    $('lbClose').onclick = () => $('lightbox').close()
    $('lightbox').onclick = (e) => {
      if (e.target === $('lightbox')) $('lightbox').close()
    }
    window.addEventListener('popstate', () => document.body.classList.remove('mob-stage-open'))
    window.addEventListener('keydown', (e) => {
      if (!state.plan || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      const visible = getScopedSlots()
      const idx = visible.findIndex((s) => s.id === state.activeId)
      if ((e.key === 'ArrowDown' || e.key === 'j') && idx < visible.length - 1) {
        e.preventDefault()
        selectAndScroll(visible[idx + 1].id)
      } else if ((e.key === 'ArrowUp' || e.key === 'k') && idx > 0) {
        e.preventDefault()
        selectAndScroll(visible[idx - 1].id)
      } else if ((e.key === 'a' || e.key === 'A') && idx >= 0 && isApprovable(visible[idx])) {
        e.preventDefault()
        const s = visible[idx]
        state.approved[s.id] = !state.approved[s.id]
        saveApprovals()
        toast(state.approved[s.id] ? `Approved: ${state.plan.channels[s.channel].label}` : 'Approval removed')
        renderTimeline()
      } else if (e.key === 'Escape') {
        if ($('lightbox').open) $('lightbox').close()
        else if (document.body.classList.contains('mob-stage-open')) closeMobileStage()
      }
    })

    try {
      const res = await fetch('/api/plan', { headers: { Authorization: 'Bearer ' + token } })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Reopen the private link printed by timeline.mjs.')
      state.plan = data.plan
      state.demo = Boolean(data.demo)
      state.mediaPrefix = data.mediaPrefix
      state.demoPrefix = data.demoPrefix
      if (state.demo) state.approved = {}
      document.title = `${state.plan.title} · SosoAPI`
      renderTimeline()
      window.__timelineTick = tickLiveTimers
      setInterval(() => tickLiveTimers(), 15000)
    } catch (err) {
      $('tlStage').innerHTML = `<div class="st-body"><div class="st-empty">${esc(err.message)}</div></div>`
    }
  }

  init()
})()
