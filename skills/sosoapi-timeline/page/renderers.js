(() => {
  const ICONS = {
    verified:
      '<svg class="x-verified" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"/></svg>',
    reply:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 12a8 8 0 1 1-3.2-6.4A8 8 0 0 1 20 12Z"/><path d="M8.5 19.2 4 21l1.2-4.1"/></svg>',
    repost:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    heart:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20.6C9 18 3 14.1 3 8.6A5.1 5.1 0 0 1 12 5.4a5.1 5.1 0 0 1 9 3.2c0 5.5-6 9.4-9 12Z"/></svg>',
    bookmark:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 3h12v18l-6-4.2L6 21V3Z"/></svg>',
    share:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>',
    send:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21.5 3 2.5 10.2l7.9 3.1 3.1 7.9L21.5 3Z"/><path d="M21.5 3 10.4 13.3"/></svg>',
    like:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 10h3v10H4zM7 10c2-1 5-4 5-8q4 0 2 7h5q3 0 2 4l-2 7H7Z"/></svg>',
    copy:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    globe:
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M2 8h12M8 1.8c1.9 1.7 1.9 10.7 0 12.4M8 1.8c-1.9 1.7-1.9 10.7 0 12.4"/></svg>',
  }

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function linkify(text) {
    return esc(text).replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noreferrer noopener">$1</a>',
    )
  }

  function initialsFor(name, explicit) {
    if (explicit) return explicit.slice(0, 3).toUpperCase()
    const words = String(name || 'S')
      .replace(/^@/, '')
      .trim()
      .split(/[\s._-]+/)
      .filter(Boolean)
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
    return String(words[0] || 'S')
      .slice(0, 2)
      .toUpperCase()
  }

  function cleanEllipsis(s) {
    return s.replace(/[:：，,\s]+$/, '') + '…'
  }

  function foldByChars(text, max) {
    if (text.length <= max) return { text, cut: false }
    const slice = text.slice(0, max)
    const idx = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf(' '))
    return { text: cleanEllipsis(slice.slice(0, idx > Math.floor(max * 0.5) ? idx : max)), cut: true }
  }

  function foldByLines(text, maxLines) {
    const lines = text.split('\n')
    if (lines.length <= maxLines) return { text, cut: false }
    return { text: cleanEllipsis(lines.slice(0, maxLines).join('\n')), cut: true }
  }

  function renderX(post, resolveMedia, opts) {
    const shown = opts.folded ? foldByChars(post.text, post.foldChars || 278) : { text: post.text, cut: false }
    const ini = initialsFor(post.displayName, post.initials)
    let mediaHtml = ''

    if (post.videoSrc) {
      const src = resolveMedia(post.videoSrc)
      const poster = post.heroImg ? resolveMedia(post.heroImg) : ''
      mediaHtml = `<div class="x-media-box"><div class="real-video-wrap"><video class="real-video" controls playsinline preload="metadata" poster="${esc(poster)}" src="${esc(src)}"></video></div></div>`
    } else if (post.heroImg) {
      const img = resolveMedia(post.heroImg)
      mediaHtml = `<div class="x-media-box"><img class="x-single-img" src="${esc(img)}" alt="${esc(post.alt || post.heroCap)}" data-zoom="${esc(img)}" data-cap="${esc(post.heroCap || '')}" role="button" tabindex="0" /></div>`
    } else if (post.gridPhotos && post.gridPhotos.length) {
      mediaHtml = `<div class="x-media-box"><div class="x-grid-4">${post.gridPhotos
        .map((g) => {
          const img = resolveMedia(g.img)
          return `<div class="x-grid-cell" data-zoom="${esc(img)}" data-cap="${esc(g.label ? g.label + ' — ' + g.alt : g.alt)}" role="button" tabindex="0"><img src="${esc(img)}" alt="${esc(g.alt)}" />${g.label ? `<span class="tag-top-pill">${esc(g.label)}</span>` : ''}<span class="alt-pill">ALT</span></div>`
        })
        .join('')}</div></div>`
    }

    const ogImg = resolveMedia(post.linkThumb || post.heroImg)
    const ogCard =
      post.linkUrl && ogImg
        ? `<a class="x-og-card" href="${esc(post.linkUrl)}" target="_blank" rel="noreferrer noopener"><img src="${esc(ogImg)}" alt="Link preview" />${post.linkDomain ? `<span class="x-og-domain">${esc(post.linkDomain)}</span>` : ''}</a>${post.linkSub ? `<div class="x-og-sub">${esc(post.linkSub)}</div>` : ''}`
        : ''

    const replyHtml = post.reply
      ? `<div class="x-reply">
          <div class="x-thread-col">
            <div class="x-thread-line-top"></div>
            <div class="x-ava">${esc(ini)}</div>
          </div>
          <div>
            <div class="x-name-row">
              <span class="x-name">${esc(post.displayName)}</span>
              ${ICONS.verified}
              <span class="x-handle">${esc(post.handle)} · 1m</span>
            </div>
            <div class="x-reply-to">Replying to <span>${esc(post.handle)}</span></div>
            <div class="x-reply-copy">${linkify(post.reply)}</div>
            ${ogCard}
          </div>
        </div>`
      : ''

    return `
      <article class="x-shell" lang="${esc(post.lang || 'en-US')}">
        <div class="x-post">
          <div class="x-head">
            <div class="x-ava">${esc(ini)}</div>
            <div class="x-author-meta">
              <div class="x-name-row">
                <span class="x-name">${esc(post.displayName)}</span>
                ${ICONS.verified}
              </div>
              <div class="x-handle">${esc(post.handle)}</div>
            </div>
            <span class="x-more-dots" aria-hidden="true">•••</span>
          </div>
          <div class="x-body">${esc(shown.text)}</div>
          ${
            shown.cut
              ? '<button type="button" class="x-showmore" data-unfold="1">Show more</button>'
              : opts.folded
                ? ''
                : '<button type="button" class="x-showmore muted" data-fold-now="1">Collapse to feed fold</button>'
          }
          ${mediaHtml}
          <div class="x-timestamp">${esc(post.timestamp || 'Scheduled Preview')} · <strong>Simulated Preview</strong></div>
          <div class="x-actions" aria-hidden="true">${ICONS.reply}${ICONS.repost}${ICONS.heart}${ICONS.bookmark}${ICONS.share}</div>
        </div>
        ${replyHtml}
      </article>`
  }

  function renderThreads(post, resolveMedia, opts) {
    const isHK = post.variant === 'hk' || (post.lang || '').startsWith('zh')
    const ini = initialsFor(post.displayName, post.initials)
    const items = post.posts || []

    const itemsHtml = items
      .map((item, idx) => {
        const shown =
          opts.folded && idx === 0 ? foldByLines(item.text, post.foldLines || 5) : { text: item.text, cut: false }
        const slides = item.slides || []
        const carouselHtml = slides.length
          ? `<div class="th-carousel" aria-label="Post media">${slides
              .map((s) => {
                const img = resolveMedia(s.img)
                if (s.videoSrc) {
                  const vid = resolveMedia(s.videoSrc)
                  return `<div class="th-video-card ${esc(s.kind)}"><video class="real-video ${esc(s.kind)}" controls playsinline preload="metadata" poster="${esc(img)}" src="${esc(vid)}"></video></div>`
                }
                return `<div class="th-slide ${esc(s.kind)}" data-zoom="${esc(img)}" data-cap="${esc(s.cap || '')}" role="button" tabindex="0"><img src="${esc(img)}" alt="${esc(s.cap || post.alt || '')}" />${s.cap ? `<span class="th-slide-cap">${esc(s.cap)}</span>` : ''}</div>`
              })
              .join('')}</div>`
          : ''

        return `
          <div class="th-post">
            <div class="th-rail-col">
              <div class="th-ava ${idx > 0 ? 'sub' : ''}" data-variant="${esc(post.variant || 'global')}">${esc(ini)}</div>
              ${idx < items.length - 1 || post.reply ? '<div class="th-line"></div>' : ''}
            </div>
            <div>
              <div class="th-head">
                <div class="th-handle-row">
                  <span class="th-handle">${esc(post.displayName)}</span>
                  ${
                    idx === 0 && post.topic
                      ? `<span class="th-topic">› ${esc(post.topic)}</span>`
                      : idx > 0
                        ? `<span class="th-topic">${idx + 1}/${items.length} · ${item.text.length}/500</span>`
                        : ''
                  }
                </div>
                <span class="th-time">1m <span aria-hidden="true">•••</span></span>
              </div>
              <div class="th-copy ${isHK ? 'hk' : ''}">${esc(shown.text)}</div>
              ${shown.cut ? `<button type="button" class="th-more" data-unfold="1">${isHK ? '顯示更多' : 'See more'}</button>` : ''}
              ${carouselHtml}
              <div class="th-actions" aria-hidden="true">${ICONS.heart}${ICONS.reply}${ICONS.repost}${ICONS.send}</div>
            </div>
          </div>`
      })
      .join('')

    const linkThumb = resolveMedia(post.linkThumb)
    const linkCardHtml =
      post.linkUrl && (post.linkTitle || post.linkDomain)
        ? `<a class="th-link-card" href="${esc(post.linkUrl)}" target="_blank" rel="noreferrer noopener">${linkThumb ? `<img src="${esc(linkThumb)}" alt="Link preview" />` : ''}<div>${post.linkDomain ? `<small>${esc(post.linkDomain)}</small>` : ''}${post.linkTitle ? `<strong>${esc(post.linkTitle)}</strong>` : ''}</div></a>`
        : ''

    const replyHtml = post.reply
      ? `<div class="th-post">
          <div class="th-rail-col">
            <div class="th-ava sub" data-variant="${esc(post.variant || 'global')}">${esc(ini)}</div>
          </div>
          <div>
            <div class="th-head">
              <div class="th-handle-row">
                <span class="th-handle">${esc(post.displayName)}</span>
                <span class="th-topic">${isHK ? '作者回覆 (Link)' : 'Author reply'}</span>
              </div>
              <span class="th-time">1m</span>
            </div>
            <div class="th-copy th-reply-copy ${isHK ? 'hk' : ''}">${linkify(post.reply)}</div>
            ${linkCardHtml}
          </div>
        </div>`
      : ''

    return `<article class="th-shell" lang="${esc(post.lang || 'en-US')}">${itemsHtml}${replyHtml}</article>`
  }

  function renderLinkedIn(post, resolveMedia, opts) {
    const shown = opts.folded ? foldByLines(post.text, post.foldLines || 3) : { text: post.text, cut: false }
    const ini = initialsFor(post.displayName, post.initials)
    const collage = post.collage || []
    const thumbs = collage.slice(1)

    let mediaHtml = ''
    if (post.videoSrc) {
      const vid = resolveMedia(post.videoSrc)
      const poster = collage[0] ? resolveMedia(collage[0].img) : ''
      mediaHtml = `<div class="real-video-wrap li-video-wrap"><video class="real-video" controls playsinline preload="metadata" poster="${esc(poster)}" src="${esc(vid)}"></video></div>`
    } else if (collage.length) {
      const hero = resolveMedia(collage[0].img)
      mediaHtml = `<div class="li-collage">
        <div class="li-hero-img" data-zoom="${esc(hero)}" data-cap="${esc(collage[0].cap || '')}" role="button" tabindex="0">
          <img src="${esc(hero)}" alt="${esc(collage[0].cap || post.alt || '')}" />
          ${post.heroChip ? `<span class="li-chip">${esc(post.heroChip)}</span>` : ''}
        </div>
        ${
          thumbs.length
            ? `<div class="li-thumb-row">${thumbs
                .map((c) => {
                  const img = resolveMedia(c.img)
                  return `<div class="li-thumb" data-zoom="${esc(img)}" data-cap="${esc(c.cap || '')}" role="button" tabindex="0"><img src="${esc(img)}" alt="${esc(c.cap || '')}" /></div>`
                })
                .join('')}</div>`
            : ''
        }
      </div>`
    }

    const replyHtml = post.reply
      ? `<div class="li-comment-wrap">
          <div class="li-ava">${esc(ini)}</div>
          <div class="li-bubble">
            <div class="li-bubble-head">
              <strong>${esc(post.displayName)}</strong>
              <span class="li-author-tag">Author</span>
              <span class="li-comment-time">1m</span>
            </div>
            <div class="li-bubble-copy">${linkify(post.reply)}</div>
          </div>
        </div>`
      : ''

    return `
      <div class="li-wrap" lang="${esc(post.lang || 'en-US')}">
        <article class="li-card">
          <div class="li-head">
            <div class="li-ava">${esc(ini)}</div>
            <div class="li-author">
              <div><strong>${esc(post.displayName)}</strong> <span class="li-degree">· 1st</span></div>
              ${post.headline ? `<div class="li-headline">${esc(post.headline)}</div>` : ''}
              <div class="li-time">1m · ${ICONS.globe}</div>
            </div>
            <span class="li-dots" aria-hidden="true">•••</span>
          </div>
          <div class="li-body">${esc(shown.text)}</div>
          ${
            shown.cut
              ? '<button type="button" class="li-more" data-unfold="1">…more</button>'
              : opts.folded
                ? ''
                : '<button type="button" class="li-more muted" data-fold-now="1">Collapse to feed fold</button>'
          }
          ${mediaHtml}
          <div class="li-actions" aria-hidden="true">
            <span class="li-act-btn">${ICONS.like} Like</span>
            <span class="li-act-btn">${ICONS.reply} Comment</span>
            <span class="li-act-btn">${ICONS.repost} Repost</span>
            <span class="li-act-btn">${ICONS.send} Send</span>
          </div>
          ${replyHtml}
        </article>
      </div>`
  }

  window.TimelineRenderers = {
    ICONS,
    esc,
    linkify,
    renderPost(post, resolveMedia, opts) {
      if (post.platform === 'threads') return renderThreads(post, resolveMedia, opts)
      if (post.platform === 'linkedin') return renderLinkedIn(post, resolveMedia, opts)
      return renderX(post, resolveMedia, opts)
    },
  }
})()
