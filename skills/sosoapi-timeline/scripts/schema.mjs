import { existsSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

export class Invalid extends Error {}

export function check(condition, message = 'Invalid timeline plan.') {
  if (!condition) throw new Invalid(message)
}

export const ALLOWED_PLATFORMS = new Set(['x', 'threads', 'linkedin'])
export const ALLOWED_STATUSES = new Set(['LIVE', 'PENDING', 'READY', 'SCHEDULED', 'QUEUED'])
export const ALLOWED_MEDIA_TYPES = new Set(['video', 'image', 'thread', 'storyboard', 'text'])
export const ALLOWED_TONES = new Set(['green', 'blue', 'amber', 'forest', 'sage'])
export const ALLOWED_REGIONS = new Set(['hk', 'us', 'apac', 'eu', 'global'])

export const MEDIA_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
}

export const DEFAULT_TIMEZONES = [
  { label: 'HKT', flag: '🇭🇰', timeZone: 'Asia/Hong_Kong', hour12: false },
  { label: 'ET', flag: '🇺🇸', timeZone: 'America/New_York', hour12: true },
]

function str(value, label, { required = false, max = 8000 } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new Invalid(`Missing required field: ${label}`)
    return ''
  }
  check(typeof value === 'string', `Expected string for ${label}`)
  check(value.length <= max, `${label} exceeds max length (${max})`)
  return value
}

function safeIsoTimestamp(value, label) {
  if (!value) return ''
  check(typeof value === 'string', `Expected ISO-8601 string for ${label}`)
  check(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
      !Number.isNaN(Date.parse(value)),
    `Invalid ISO-8601 timestamp in ${label}`,
  )
  return value
}

function safeHttpUrl(value, label) {
  if (!value) return ''
  check(typeof value === 'string', `Expected URL string for ${label}`)
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new Invalid(`Invalid URL in ${label}`)
  }
  check(parsed.protocol === 'https:', `${label} must use https://`)
  return parsed.toString()
}

export function validateLogicalMediaRef(ref, label = 'media') {
  if (!ref) return ''
  check(typeof ref === 'string', `Expected string path for ${label}`)
  check(!ref.includes('\0') && !ref.includes('\\'), `Unsafe media path in ${label}`)
  if (ref.startsWith('demo:')) {
    const slug = ref.slice(5)
    check(/^[a-z0-9][a-z0-9._-]{0,80}\.svg$/i.test(slug), `Invalid demo media reference in ${label}`)
    return ref
  }
  check(!path.isAbsolute(ref), `Media reference must be relative in ${label}`)
  check(!/^[a-z][a-z0-9+.-]*:/i.test(ref), `Remote URLs are not allowed in local media ${label}`)
  const normalized = path.posix.normalize(ref)
  check(
    normalized !== '.' &&
      normalized !== '..' &&
      !normalized.startsWith('../') &&
      !normalized.startsWith('/'),
    `Path traversal rejected in ${label}`,
  )
  const ext = path.posix.extname(normalized).toLowerCase()
  check(Object.hasOwn(MEDIA_MIME, ext), `Unsupported media extension (${ext || 'none'}) in ${label}`)
  return normalized
}

export function resolveSafeMediaPath(relPath, mediaRoot, mediaOverrides = null) {
  if (!relPath || typeof relPath !== 'string') return null
  if (relPath.includes('\0') || relPath.includes('\\')) return null
  let decoded
  try {
    decoded = decodeURIComponent(relPath)
  } catch {
    return null
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null
  const clean = decoded.replace(/^\/+/, '')
  if (!clean) return null
  const segments = clean.split('/')
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) return null
  const ext = path.posix.extname(clean).toLowerCase()
  if (!Object.hasOwn(MEDIA_MIME, ext)) return null

  if (mediaOverrides && Object.hasOwn(mediaOverrides, clean)) {
    const target = mediaOverrides[clean]
    if (!target || !existsSync(target)) return null
    const st = statSync(target)
    if (!st.isFile()) return null
    return target
  }

  if (!mediaRoot || !existsSync(mediaRoot)) return null
  const rootReal = realpathSync(mediaRoot)
  const candidate = path.resolve(rootReal, clean)
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) return null
  if (!existsSync(candidate)) return null
  const targetReal = realpathSync(candidate)
  if (targetReal !== rootReal && !targetReal.startsWith(rootReal + path.sep)) return null
  const st = statSync(targetReal)
  if (!st.isFile()) return null
  return targetReal
}

function validateTimezones(input) {
  if (!input) return DEFAULT_TIMEZONES
  check(Array.isArray(input) && input.length >= 1 && input.length <= 3, 'timezones must have 1-3 entries')
  return input.map((tz, i) => {
    check(tz && typeof tz === 'object', `Invalid timezone at index ${i}`)
    const timeZone = str(tz.timeZone, `timezones[${i}].timeZone`, { required: true, max: 64 })
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date())
    } catch {
      throw new Invalid(`Unsupported IANA timeZone: ${timeZone}`)
    }
    return {
      label: str(tz.label, `timezones[${i}].label`, { required: true, max: 20 }),
      flag: str(tz.flag, `timezones[${i}].flag`, { max: 12 }),
      timeZone,
      hour12: Boolean(tz.hour12),
    }
  })
}

function validatePost(rawPost, platform, channel, slotId) {
  check(rawPost && typeof rawPost === 'object', `Missing post payload on slot ${slotId}`)
  const base = {
    platform,
    displayName: str(rawPost.displayName || channel.displayName || channel.label, `${slotId}.post.displayName`, {
      max: 120,
    }),
    handle: str(rawPost.handle || channel.handle, `${slotId}.post.handle`, { max: 120 }),
    initials: str(rawPost.initials || channel.initials, `${slotId}.post.initials`, { max: 4 }),
    lang: str(rawPost.lang || channel.lang || 'en-US', `${slotId}.post.lang`, { max: 24 }),
    timestamp: str(rawPost.timestamp, `${slotId}.post.timestamp`, { max: 80 }),
    reply: str(rawPost.reply, `${slotId}.post.reply`, { max: 4000 }),
    alt: str(rawPost.alt, `${slotId}.post.alt`, { max: 2000 }),
    linkUrl: safeHttpUrl(rawPost.linkUrl, `${slotId}.post.linkUrl`),
    linkDomain: str(rawPost.linkDomain, `${slotId}.post.linkDomain`, { max: 120 }),
    linkTitle: str(rawPost.linkTitle, `${slotId}.post.linkTitle`, { max: 200 }),
    linkSub: str(rawPost.linkSub, `${slotId}.post.linkSub`, { max: 240 }),
    linkThumb: validateLogicalMediaRef(rawPost.linkThumb, `${slotId}.post.linkThumb`),
  }

  if (platform === 'threads') {
    const rawPosts = Array.isArray(rawPost.posts)
      ? rawPost.posts
      : [{ text: rawPost.text, slides: rawPost.slides || [] }]
    check(rawPosts.length >= 1 && rawPosts.length <= 10, `Threads slot ${slotId} requires 1-10 thread items`)
    return {
      ...base,
      topic: str(rawPost.topic || channel.topic, `${slotId}.post.topic`, { max: 80 }),
      variant: str(rawPost.variant || channel.variant || channel.region || 'global', `${slotId}.post.variant`, {
        max: 24,
      }),
      foldLines: Number.isInteger(rawPost.foldLines) ? rawPost.foldLines : 5,
      posts: rawPosts.map((item, idx) => {
        check(item && typeof item === 'object', `Invalid thread item ${idx} on ${slotId}`)
        const slides = Array.isArray(item.slides)
          ? item.slides.map((s, sIdx) => ({
              img: validateLogicalMediaRef(s.img, `${slotId}.post.posts[${idx}].slides[${sIdx}].img`),
              videoSrc: validateLogicalMediaRef(
                s.videoSrc,
                `${slotId}.post.posts[${idx}].slides[${sIdx}].videoSrc`,
              ),
              kind: ['landscape', 'portrait', 'wide'].includes(s.kind) ? s.kind : 'landscape',
              cap: str(s.cap, `${slotId}.post.posts[${idx}].slides[${sIdx}].cap`, { max: 200 }),
            }))
          : []
        return {
          text: str(item.text, `${slotId}.post.posts[${idx}].text`, { required: true, max: 2000 }),
          slides,
        }
      }),
    }
  }

  if (platform === 'linkedin') {
    const collage = Array.isArray(rawPost.collage)
      ? rawPost.collage.map((c, idx) => ({
          img: validateLogicalMediaRef(c.img, `${slotId}.post.collage[${idx}].img`),
          cap: str(c.cap, `${slotId}.post.collage[${idx}].cap`, { max: 200 }),
        }))
      : []
    return {
      ...base,
      headline: str(rawPost.headline || channel.headline, `${slotId}.post.headline`, { max: 180 }),
      text: str(rawPost.text, `${slotId}.post.text`, { required: true, max: 6000 }),
      foldLines: Number.isInteger(rawPost.foldLines) ? rawPost.foldLines : 3,
      heroChip: str(rawPost.heroChip, `${slotId}.post.heroChip`, { max: 120 }),
      videoSrc: validateLogicalMediaRef(rawPost.videoSrc, `${slotId}.post.videoSrc`),
      collage,
    }
  }

  const gridPhotos = Array.isArray(rawPost.gridPhotos)
    ? rawPost.gridPhotos.map((g, idx) => ({
        img: validateLogicalMediaRef(g.img, `${slotId}.post.gridPhotos[${idx}].img`),
        label: str(g.label, `${slotId}.post.gridPhotos[${idx}].label`, { max: 60 }),
        alt: str(g.alt, `${slotId}.post.gridPhotos[${idx}].alt`, { max: 400 }),
      }))
    : []

  return {
    ...base,
    text: str(rawPost.text, `${slotId}.post.text`, { required: true, max: 8000 }),
    foldChars: Number.isInteger(rawPost.foldChars) ? rawPost.foldChars : 278,
    videoSrc: validateLogicalMediaRef(rawPost.videoSrc, `${slotId}.post.videoSrc`),
    heroImg: validateLogicalMediaRef(rawPost.heroImg, `${slotId}.post.heroImg`),
    heroCap: str(rawPost.heroCap, `${slotId}.post.heroCap`, { max: 240 }),
    gridPhotos,
  }
}

export function validatePlan(raw, { planDir = null } = {}) {
  check(raw && typeof raw === 'object' && !Array.isArray(raw), 'Timeline plan must be a JSON object.')
  const title = str(raw.title || 'Story Timeline', 'title', { max: 120 })
  const subtitle = str(raw.subtitle, 'subtitle', { max: 200 })
  const timezones = validateTimezones(raw.timezones)

  check(raw.channels && typeof raw.channels === 'object' && !Array.isArray(raw.channels), 'Missing channels map.')
  const channels = {}
  for (const [key, value] of Object.entries(raw.channels)) {
    check(/^[a-z0-9_-]{1,40}$/i.test(key), `Invalid channel key: ${key}`)
    check(value && typeof value === 'object', `Invalid channel definition: ${key}`)
    const platform = str(value.platform, `channels.${key}.platform`, { required: true, max: 24 }).toLowerCase()
    check(ALLOWED_PLATFORMS.has(platform), `Unsupported platform "${platform}" on channel ${key}`)
    const region = str(value.region || 'global', `channels.${key}.region`, { max: 24 }).toLowerCase()
    channels[key] = {
      id: key,
      platform,
      label: str(value.label, `channels.${key}.label`, { required: true, max: 60 }),
      handle: str(value.handle, `channels.${key}.handle`, { required: true, max: 120 }),
      displayName: str(value.displayName || value.label, `channels.${key}.displayName`, { max: 120 }),
      initials: str(value.initials, `channels.${key}.initials`, { max: 4 }),
      headline: str(value.headline, `channels.${key}.headline`, { max: 180 }),
      region: ALLOWED_REGIONS.has(region) ? region : 'global',
      flag: str(value.flag, `channels.${key}.flag`, { max: 12 }),
      audience: str(value.audience, `channels.${key}.audience`, { max: 120 }),
      topic: str(value.topic, `channels.${key}.topic`, { max: 80 }),
      variant: str(value.variant, `channels.${key}.variant`, { max: 24 }),
      lang: str(value.lang || 'en-US', `channels.${key}.lang`, { max: 24 }),
    }
  }
  check(Object.keys(channels).length > 0, 'Plan must define at least one channel.')

  check(Array.isArray(raw.drops) && raw.drops.length > 0, 'Plan must define at least one drop.')
  const dropIds = new Set()
  const drops = raw.drops.map((d, idx) => {
    check(d && typeof d === 'object', `Invalid drop at index ${idx}`)
    const id = str(d.id, `drops[${idx}].id`, { required: true, max: 64 })
    check(!dropIds.has(id), `Duplicate drop id: ${id}`)
    dropIds.add(id)
    const tone = str(d.tone || 'green', `drops[${idx}].tone`, { max: 24 }).toLowerCase()
    const gapAfter =
      d.gapAfter && typeof d.gapAfter === 'object'
        ? {
            text: str(d.gapAfter.text, `drops[${idx}].gapAfter.text`, { required: true, max: 160 }),
            safe: Boolean(d.gapAfter.safe),
          }
        : null
    return {
      id,
      shortNav: str(d.shortNav, `drops[${idx}].shortNav`, { required: true, max: 40 }),
      navTime: str(d.navTime, `drops[${idx}].navTime`, { required: true, max: 32 }),
      isPast: Boolean(d.isPast),
      isNowWave: Boolean(d.isNowWave),
      scheduledAt: safeIsoTimestamp(d.scheduledAt, `drops[${idx}].scheduledAt`),
      badge: str(d.badge, `drops[${idx}].badge`, { required: true, max: 120 }),
      whenLabel: str(d.whenLabel, `drops[${idx}].whenLabel`, { required: true, max: 100 }),
      title: str(d.title, `drops[${idx}].title`, { required: true, max: 160 }),
      whySplit: str(d.whySplit, `drops[${idx}].whySplit`, { required: true, max: 500 }),
      tone: ALLOWED_TONES.has(tone) ? tone : 'green',
      gapAfter,
    }
  })

  check(Array.isArray(raw.slots) && raw.slots.length > 0, 'Plan must define at least one slot.')
  const slotIds = new Set()
  const slots = raw.slots.map((s, idx) => {
    check(s && typeof s === 'object', `Invalid slot at index ${idx}`)
    const id = str(s.id, `slots[${idx}].id`, { required: true, max: 64 })
    check(!slotIds.has(id), `Duplicate slot id: ${id}`)
    slotIds.add(id)
    const dropId = str(s.dropId, `slots[${idx}].dropId`, { required: true, max: 64 })
    check(dropIds.has(dropId), `Slot ${id} references unknown dropId "${dropId}"`)
    const channelId = str(s.channel, `slots[${idx}].channel`, { required: true, max: 40 })
    check(Object.hasOwn(channels, channelId), `Slot ${id} references unknown channel "${channelId}"`)
    const status = str(s.status || 'PENDING', `slots[${idx}].status`, { max: 24 }).toUpperCase()
    check(ALLOWED_STATUSES.has(status), `Unsupported status "${status}" on slot ${id}`)
    const mediaType = str(s.mediaType || 'image', `slots[${idx}].mediaType`, { max: 24 }).toLowerCase()
    check(ALLOWED_MEDIA_TYPES.has(mediaType), `Unsupported mediaType "${mediaType}" on slot ${id}`)

    const ch = channels[channelId]
    return {
      id,
      dropId,
      dayKey: str(s.dayKey, `slots[${idx}].dayKey`, { required: true, max: 32 }),
      dayTitle: str(s.dayTitle, `slots[${idx}].dayTitle`, { required: true, max: 80 }),
      isToday: Boolean(s.isToday),
      scheduledAt: safeIsoTimestamp(s.scheduledAt, `slots[${idx}].scheduledAt`),
      timePrimary: str(s.timePrimary || s.timeHkt, `slots[${idx}].timePrimary`, { required: true, max: 64 }),
      localWindow: str(s.localWindow, `slots[${idx}].localWindow`, { required: true, max: 64 }),
      whyShort: str(s.whyShort, `slots[${idx}].whyShort`, { required: true, max: 200 }),
      whyFull: str(s.whyFull || s.whyShort, `slots[${idx}].whyFull`, { max: 600 }),
      whyWarn: Boolean(s.whyWarn),
      channel: channelId,
      status,
      mediaType,
      badge: str(s.badge || mediaType.toUpperCase(), `slots[${idx}].badge`, { max: 24 }),
      thumb: validateLogicalMediaRef(s.thumb, `slots[${idx}].thumb`),
      title: str(s.title, `slots[${idx}].title`, { required: true, max: 180 }),
      liveUrl: safeHttpUrl(s.liveUrl, `slots[${idx}].liveUrl`),
      replyUrl: safeHttpUrl(s.replyUrl, `slots[${idx}].replyUrl`),
      post: validatePost(s.post, ch.platform, ch, id),
    }
  })

  const mediaOverrides = {}
  if (raw.mediaMap !== undefined) {
    check(raw.mediaMap && typeof raw.mediaMap === 'object' && !Array.isArray(raw.mediaMap), 'mediaMap must be an object')
    for (const [logicalKey, targetPath] of Object.entries(raw.mediaMap)) {
      const cleanKey = validateLogicalMediaRef(logicalKey, `mediaMap["${logicalKey}"]`)
      check(!cleanKey.startsWith('demo:'), `mediaMap cannot override demo asset: ${logicalKey}`)
      check(typeof targetPath === 'string' && targetPath.length > 0 && !targetPath.includes('\0'), `Invalid mediaMap target for ${logicalKey}`)
      mediaOverrides[cleanKey] = path.isAbsolute(targetPath)
        ? targetPath
        : path.resolve(planDir || process.cwd(), targetPath)
    }
  }

  return {
    plan: {
      title,
      subtitle,
      timezones,
      channels,
      drops,
      slots,
    },
    mediaOverrides,
  }
}
