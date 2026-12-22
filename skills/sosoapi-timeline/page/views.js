(() => {
  const { ICONS, esc, renderPost } = window.TimelineRenderers

  function formatDualClock(plan) {
    const now = new Date()
    const zones = plan?.timezones || [
      { label: 'HKT', flag: '🇭🇰', timeZone: 'Asia/Hong_Kong', hour12: false },
      { label: 'ET', flag: '🇺🇸', timeZone: 'America/New_York', hour12: true },
    ]
    return zones.map((tz) => {
      const text = new Intl.DateTimeFormat('en-US', {
        timeZone: tz.timeZone,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: tz.hour12 ? 'numeric' : '2-digit',
        minute: '2-digit',
        hour12: Boolean(tz.hour12),
      }).format(now)
      return { flag: tz.flag, label: tz.label, text }
    })
  }

  function isApprovable(slot) {
    return slot.status === 'PENDING' || slot.status === 'READY' || slot.status === 'QUEUED'
  }

  function buildMiniTimelineHtml(plan, activeSlot) {
    const clocks = formatDualClock(plan)
    const nowText = clocks
      .map((c) => `${c.flag ? c.flag + ' ' : ''}${c.text} ${c.label}`)
      .join(' · ')
    const activeDropId = activeSlot ? activeSlot.dropId : null
    const pastDrops = plan.drops.filter((d) => d.isPast)
    const futureDrops = plan.drops.filter((d) => !d.isPast)

    const chip = (d) => `
      <button type="button" class="mt-node ${d.id === activeDropId ? 'active' : ''}" data-mt-drop="${esc(d.id)}" data-tone="${esc(d.tone)}">
        <i class="mt-dot" aria-hidden="true"></i>
        <span>${esc(d.shortNav)}</span>
        <span class="mt-time">${esc(d.navTime)}</span>
      </button>`

    return `
      ${pastDrops.map(chip).join('<span class="mt-line" aria-hidden="true"></span>')}
      ${pastDrops.length ? '<span class="mt-line" aria-hidden="true"></span>' : ''}
      <span class="mt-now" title="Live dual-timezone clock"><i class="mt-now-dot" aria-hidden="true"></i>NOW · ${esc(nowText)}</span>
      ${futureDrops.length ? '<span class="mt-line" aria-hidden="true"></span>' : ''}
      ${futureDrops.map(chip).join('<span class="mt-line" aria-hidden="true"></span>')}
    `
  }

  function buildRowHtml(plan, state, resolveMedia, slot, showTitleLine) {
    const ch = plan.channels[slot.channel]
    const isActive = slot.id === state.activeId
    const isOk = Boolean(state.approved[slot.id])
    const approvable = isApprovable(slot)
    const thumbUrl = resolveMedia(slot.thumb)

    let rightAction = ''
    if (approvable) {
      rightAction = `<button type="button" class="tl-check ${isOk ? 'on' : ''}" data-quick-ok="${esc(slot.id)}" aria-label="${isOk ? 'Remove approval' : 'Approve post'}">${isOk ? '✓' : '○'}</button>`
    } else if (slot.status === 'LIVE') {
      rightAction = '<span class="tl-state-badge live">LIVE</span>'
    } else {
      rightAction = '<span class="tl-state-badge sched">AUTO</span>'
    }

    return `
      <div class="tl-row ${isActive ? 'active' : ''} ${isOk ? 'approved' : ''}" data-select-slot="${esc(slot.id)}" tabindex="0" role="button">
        <div class="tl-thumb">
          ${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="${esc(slot.title)}" loading="lazy" />` : `<div class="tl-thumb-fallback">${esc(ch.platform.toUpperCase())}</div>`}
          <span class="tl-media-badge ${slot.mediaType === 'video' ? 'vid' : ''}">${esc(slot.badge)}</span>
        </div>
        <div class="tl-row-mid">
          <div class="tl-row-top">
            <span class="tl-plat-name"><i class="tl-plat-dot" data-platform="${esc(ch.platform)}" aria-hidden="true"></i>${esc(ch.label)}</span>
            <span class="tl-tz-pill" data-region="${esc(ch.region)}">${esc(slot.localWindow)}</span>
          </div>
          <div class="tl-time-line">
            <strong>${esc(slot.timePrimary)}</strong>
            <span>· ${esc(ch.handle)}</span>
          </div>
          <div class="tl-why-tag ${slot.whyWarn ? 'warn' : ''}">${esc(showTitleLine ? slot.title : slot.whyShort)}</div>
        </div>
        ${rightAction}
      </div>`
  }

  function buildRailHtml(plan, state, resolveMedia, visible) {
    const clocks = formatDualClock(plan)
    const primaryClock = clocks[0]
    const secondaryClock = clocks[1]
    const nowMarkerHtml = `
      <div class="tl-now-marker">
        <span>NOW · ${esc(primaryClock ? `${primaryClock.flag} ${primaryClock.text} ${primaryClock.label}`.trim() : '')}</span>
        ${secondaryClock ? `<span class="tl-now-sub">${esc(`${secondaryClock.flag} ${secondaryClock.text} ${secondaryClock.label}`.trim())}</span>` : ''}
      </div>`

    let bodyHtml = ''
    if (!visible.length) {
      bodyHtml = '<div class="st-empty">No posts match this filter.</div>'
    } else if (state.groupMode === 'story') {
      const drops = plan.drops
        .map((d) => ({ ...d, items: visible.filter((s) => s.dropId === d.id) }))
        .filter((d) => d.items.length > 0)

      let insertedNow = false
      const chunks = []
      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i]
        if (!drop.isPast && !insertedNow) {
          chunks.push(nowMarkerHtml)
          insertedNow = true
        }
        const hasActive = drop.items.some((s) => s.id === state.activeId)
        const approvableItems = drop.items.filter(isApprovable)
        const okCount = approvableItems.filter((s) => state.approved[s.id]).length
        const allOk = approvableItems.length > 0 && okCount === approvableItems.length
        const waveBtn = approvableItems.length
          ? `<button type="button" class="tl-wave-ok ${allOk ? 'all-on' : ''}" data-approve-drop="${esc(drop.id)}">${allOk ? `✓ Approved (${okCount}/${approvableItems.length})` : `Approve ${approvableItems.length}`}</button>`
          : ''

        chunks.push(`
          <article class="tl-drop ${hasActive ? 'has-active' : ''}" id="drop-${esc(drop.id)}" data-open-drop="${esc(drop.id)}" data-tone="${esc(drop.tone)}">
            <div class="tl-drop-head">
              <div class="tl-drop-title-col">
                <div class="tl-drop-kicker"><span>${esc(drop.badge)}</span></div>
                <div class="tl-drop-kicker"><span class="tl-drop-when">${esc(drop.whenLabel)}</span></div>
                <h2 class="tl-drop-name">${esc(drop.title)}</h2>
                <p class="tl-drop-why">${esc(drop.whySplit)}</p>
              </div>
              ${waveBtn}
            </div>
            <div class="tl-drop-list">${drop.items.map((s) => buildRowHtml(plan, state, resolveMedia, s, false)).join('')}</div>
          </article>`)

        if (drop.gapAfter && i < drops.length - 1) {
          chunks.push(
            `<div class="tl-gap-connector ${drop.gapAfter.safe ? 'safe' : ''}">${esc(drop.gapAfter.text)}</div>`,
          )
        }
      }
      bodyHtml = `<div class="tl-spine-wrap">${chunks.join('')}</div>`
    } else {
      const days = []
      const byDay = new Map()
      for (const s of visible) {
        if (!byDay.has(s.dayKey)) {
          const g = {
            dayKey: s.dayKey,
            dayTitle: s.dayTitle,
            isToday: Boolean(s.isToday),
            isPast: s.status === 'LIVE',
            items: [],
          }
          byDay.set(s.dayKey, g)
          days.push(g)
        }
        byDay.get(s.dayKey).items.push(s)
      }

      let insertedNow = false
      const chunks = []
      for (const g of days) {
        if (!g.isPast && !insertedNow) {
          chunks.push(nowMarkerHtml)
          insertedNow = true
        }
        chunks.push(`
          <div>
            <div class="tl-day-head">
              <span class="tl-day-pill ${g.isToday ? 'today' : ''}">${esc(g.dayTitle)}</span>
            </div>
            <div class="tl-drop" data-tone="${g.isToday ? 'blue' : 'sage'}">
              <div class="tl-drop-list">${g.items.map((s) => buildRowHtml(plan, state, resolveMedia, s, true)).join('')}</div>
            </div>
          </div>`)
      }
      bodyHtml = `<div class="tl-spine-wrap">${chunks.join('')}</div>`
    }

    return `
      <div class="tl-rail-bar">
        <div class="tl-group-switch" role="group" aria-label="Group timeline">
          <button type="button" class="tl-gbtn" data-gmode="story" aria-pressed="${state.groupMode === 'story'}">By Story</button>
          <button type="button" class="tl-gbtn" data-gmode="clock" aria-pressed="${state.groupMode === 'clock'}">By Date</button>
        </div>
        <span class="tl-hint-keys"><span class="tl-kbd">↑</span><span class="tl-kbd">↓</span><span class="tl-kbd">A</span></span>
      </div>
      ${bodyHtml}`
  }

  function buildFlatCardHtml(plan, state, resolveMedia, slot) {
    const ch = plan.channels[slot.channel]
    const isFocused = slot.id === state.activeId
    const isOk = Boolean(state.approved[slot.id])
    const approvable = isApprovable(slot)
    const post = slot.post
    const simHtml = renderPost(post, resolveMedia, { folded: state.folded })

    const charHint = post.posts
      ? post.posts.map((it, i) => `P${i + 1} ${it.text.length}/500`).join(' · ')
      : `${post.text.length.toLocaleString()} chars${post.reply ? ` · Reply ${post.reply.length}` : ''}`

    let statusRight = ''
    if (approvable) {
      statusRight = `<button type="button" class="tl-wave-ok ${isOk ? 'all-on' : ''}" data-flat-ok="${esc(slot.id)}">${isOk ? '✓ Approved' : '○ Approve'}</button>`
    } else if (slot.status === 'LIVE' && slot.liveUrl) {
      statusRight = `<a class="mx-mini live-link" href="${esc(slot.liveUrl)}" target="_blank" rel="noreferrer noopener">LIVE ↗</a>`
    } else if (slot.status === 'LIVE') {
      statusRight = '<span class="tl-state-badge live">LIVE</span>'
    } else {
      statusRight = '<span class="tl-state-badge sched">AUTO-SCHEDULED</span>'
    }

    const copyButtons = post.posts
      ? post.posts
          .map(
            (_, i) =>
              `<button type="button" class="copy-btn ${i === 0 ? 'primary' : ''}" data-fcopy-slot="${esc(slot.id)}" data-fcopy-kind="post-${i}">${ICONS.copy} Post ${i + 1}</button>`,
          )
          .join('')
      : `<button type="button" class="copy-btn primary" data-fcopy-slot="${esc(slot.id)}" data-fcopy-kind="main">${ICONS.copy} Copy Post</button>`

    return `
      <article class="flat-item ${isFocused ? 'focused' : ''} ${isOk ? 'approved' : ''}" data-flat-card="${esc(slot.id)}">
        <div class="flat-item-head">
          <div class="flat-item-meta">
            <span class="tl-plat-name"><i class="tl-plat-dot" data-platform="${esc(ch.platform)}" aria-hidden="true"></i>${esc(ch.label)}</span>
            <span class="tl-tz-pill" data-region="${esc(ch.region)}">${esc(slot.localWindow)}</span>
            <span class="flat-item-time">${esc(slot.timePrimary)}</span>
          </div>
          ${statusRight}
        </div>
        <div class="flat-item-why"><strong>Schedule reason:</strong> ${esc(slot.whyFull)}</div>
        <div class="flat-item-canvas">
          <div class="device-shell" data-device="${esc(state.device)}" data-plat="${esc(post.platform)}">
            <div class="phone-statusbar" aria-hidden="true"><span>9:41</span><span class="sb-island"></span><span>5G</span></div>
            <div class="feed-mount">${simHtml}</div>
          </div>
        </div>
        <div class="flat-item-foot">
          <div class="copy-tools">
            ${copyButtons}
            ${post.reply ? `<button type="button" class="copy-btn" data-fcopy-slot="${esc(slot.id)}" data-fcopy-kind="reply">${ICONS.copy} Reply #1</button>` : ''}
            ${post.alt ? `<button type="button" class="copy-btn" data-fcopy-slot="${esc(slot.id)}" data-fcopy-kind="alt">${ICONS.copy} Alt</button>` : ''}
          </div>
          <span class="flat-char">${esc(charHint)}</span>
        </div>
      </article>`
  }

  function buildStageModel(plan, state, resolveMedia, visible, slot) {
    if (!slot) {
      return {
        html: '<div class="st-body"><div class="st-empty">No posts in this scope. Switch filter tabs to view other scheduled drops.</div></div>',
        drop: null,
        prevDrop: null,
        nextDrop: null,
        approvableGroup: [],
      }
    }

    const drop = plan.drops.find((d) => d.id === slot.dropId) || plan.drops[0]
    const groupSlots = visible.filter((s) => s.dropId === drop.id)
    const activeDrops = plan.drops.filter((d) => visible.some((s) => s.dropId === d.id))
    const dropIdx = activeDrops.findIndex((d) => d.id === drop.id)
    const prevDrop = dropIdx > 0 ? activeDrops[dropIdx - 1] : null
    const nextDrop = dropIdx < activeDrops.length - 1 ? activeDrops[dropIdx + 1] : null

    const approvableGroup = groupSlots.filter(isApprovable)
    const allGroupOk = approvableGroup.length > 0 && approvableGroup.every((s) => state.approved[s.id])

    let primaryBtnHtml = ''
    if (approvableGroup.length > 0) {
      primaryBtnHtml = allGroupOk
        ? `<button type="button" class="st-primary-cta is-on" id="stApproveWaveNext">✓ Wave Approved (${approvableGroup.length})${nextDrop ? ' · Next ↓' : ''}</button>`
        : `<button type="button" class="st-primary-cta" id="stApproveWaveNext">Approve Wave (${approvableGroup.length})${nextDrop ? ' & Next ↓' : ''}</button>`
    } else if (nextDrop) {
      primaryBtnHtml = '<button type="button" class="st-primary-cta is-on" id="stJustNextWave">Next Wave ↓</button>'
    }

    const html = `
      <div class="st-head">
        <div class="st-head-left">
          <button type="button" class="st-back-mob" id="stBackMob">← Timeline</button>
          <span class="st-who" data-tone="${esc(drop.tone)}">${esc(drop.shortNav)}</span>
          <span class="st-when">${esc(drop.whenLabel)} · All ${groupSlots.length} platform${groupSlots.length === 1 ? '' : 's'} side-by-side</span>
        </div>
        <div class="st-head-actions">
          <button type="button" class="st-step-btn" id="stPrevWave" ${prevDrop ? '' : 'disabled'} title="Previous wave (↑)">↑</button>
          <button type="button" class="st-step-btn" id="stNextWave" ${nextDrop ? '' : 'disabled'} title="Next wave (↓)">↓</button>
          ${primaryBtnHtml}
        </div>
      </div>

      <div class="st-context-bar">
        <div class="st-why-banner">
          <strong>Wave strategy:</strong>
          <span>${esc(drop.whySplit)}</span>
        </div>
        <div class="st-toggles">
          <button type="button" class="mx-mini" data-st-device="feed" aria-pressed="${state.device === 'feed'}">Feed</button>
          <button type="button" class="mx-mini" data-st-device="phone" aria-pressed="${state.device === 'phone'}">390px</button>
          <button type="button" class="mx-mini" data-st-fold="1" aria-pressed="${state.folded}">${state.folded ? 'Folded' : 'Full Copy'}</button>
        </div>
      </div>

      <div class="st-body">
        <div class="flat-grid ${state.device === 'phone' ? 'phone-grid' : ''}">
          ${groupSlots.map((s) => buildFlatCardHtml(plan, state, resolveMedia, s)).join('')}
        </div>
      </div>`

    return { html, drop, prevDrop, nextDrop, approvableGroup }
  }

  window.TimelineViews = {
    isApprovable,
    buildMiniTimelineHtml,
    buildRailHtml,
    buildStageModel,
  }
})()
