import { savedBatch } from './batch.mjs'
import { readPhoto } from './intent.mjs'
import { postURL } from './native.mjs'

// Only render post links recorded with a confirmed result. Drop tracking parameters.
function directLink({ platform }, { state, url }) {
  if (state !== 'published' || !url) return
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return
    const host = u.hostname.replace(/^www\./, '')
    if (platform === 'x' && ['x.com', 'twitter.com'].includes(host) &&
        /^\/(?:\w+|i\/web)\/status\/\d+\/?$/.test(u.pathname)) return u.origin + u.pathname
    if (platform === 'youtube') {
      if (host === 'youtube.com' && u.pathname === '/watch' &&
          /^[\w-]+$/.test(u.searchParams.get('v') || ''))
        return u.origin + '/watch?v=' + u.searchParams.get('v')
      if ((host === 'youtube.com' && /^\/(shorts|live)\/[\w-]+\/?$/.test(u.pathname)) ||
          (host === 'youtu.be' && /^\/[\w-]+\/?$/.test(u.pathname))) return u.origin + u.pathname
    }
    if (platform === 'threads' && host === 'threads.net' &&
        /^\/@[\w.]+\/post\/[\w-]+\/?$/.test(u.pathname)) return u.origin + u.pathname
    if (['facebook', 'instagram', 'threads'].includes(platform))
      return postURL(url, platform) || undefined
  } catch {
    // No verified direct link. Keep the outcome visible.
  }
}

async function previewImage(batch) {
  if (!batch.input.image || !batch.mediaSha256) return
  try {
    const photo = await readPhoto(batch.input.image)
    if (photo.sha256 === batch.mediaSha256 && photo.buffer.length <= 1024 * 1024)
      return 'data:' + photo.mime + ';base64,' + photo.buffer.toString('base64')
  } catch {
    // A missing or changed local attachment must not hide the caption.
  }
}

export async function makeReceipt(keys, html = false) {
  const cards = []
  for (const key of keys) {
    const batch = await savedBatch(key)
    const { text, video, image, title, privacy } = batch.input
    const src = html && await previewImage(batch)
    for (const { target, receipt } of batch.items) {
      const url = directLink(target, receipt)
      cards.push({
        platform: target.platform, account: target.account, state: receipt.state, text,
        ...(url && { url }),
        ...(target.platform === 'youtube' && { title, privacy }),
        ...(video || image ? { media: video ? 'video' : 'image' } : {}),
        ...(src && { src }),
      })
    }
  }
  const published = cards.filter(c => c.state === 'published').length
  return html ? page(cards, published) : { published, total: cards.length, cards }
}

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const names = { x: 'X', youtube: 'YouTube', facebook: 'Facebook', threads: 'Threads', instagram: 'Instagram' }

function card(c) {
  const link = c.url
    ? `<a href="${escape(c.url)}" target="_blank" rel="noopener noreferrer">Open post ↗</a>`
    : c.state === 'published' ? 'No confirmed link' : ''
  return `<article>
    <header><strong>${escape(names[c.platform])}</strong><bdi>${escape(c.account)}</bdi>
    <span class="${c.state === 'published' ? 'ok' : ''}">${escape(c.state)}</span></header>
    ${c.title ? '<h2>' + escape(c.title) + '</h2>' : ''}
    ${c.src ? '<img alt="Approved attachment" src="' + c.src + '">' : ''}
    ${c.text ? '<p dir="auto">' + escape(c.text) + '</p>' : ''}
    <footer>${escape([c.media, c.privacy].filter(Boolean).join(' · '))} ${link}</footer>
  </article>`
}

function page(cards, published) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Publication receipt</title>
<style>
:root{color-scheme:light dark;font:16px/1.5 system-ui;--line:color-mix(in srgb,CanvasText 17%,transparent)}
body{max-width:1060px;margin:auto;padding:clamp(12px,3vw,32px);overflow-wrap:anywhere}
h1{font-size:1.5rem;margin:0}h2{font-size:1.1rem}small{display:block;margin-bottom:16px}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px;align-items:start;margin-top:20px}
article{min-width:0;padding:16px;border:1px solid var(--line);border-radius:16px}
header,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{margin-bottom:12px}
span{margin-left:auto;font-size:.86rem}.ok{color:light-dark(#096648,#7ae9bb)}
img{max-height:220px;width:100%;object-fit:contain}p{white-space:pre-wrap;margin:0}
#full:not(:checked)~main p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:6;overflow:hidden}
footer{margin-top:12px;font-size:.9rem}a{margin-left:auto}label{cursor:pointer;padding:12px 4px}
</style><body>
<h1>Publication receipt</h1>
<small>${published} of ${cards.length} published · Saved status and submitted copy · No live refresh</small>
<input id="full" type="checkbox"><label for="full">Show full text for all posts</label>
<main>${cards.map(card).join('')}</main></body></html>`
}
