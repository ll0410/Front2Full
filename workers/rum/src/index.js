/**
 * Front2Full RUM 上报接收端（Cloudflare Worker + Workers KV）
 *
 * 与 apps/site/.vitepress/theme/utils/rum.ts 配套：
 * - POST /rum：接收页面 pagehide / visibilitychange(hidden) 时用 sendBeacon（或 keepalive fetch）
 *   上报的单条 JSON；校验后写入 KV，保留 30 天（key 带反向时间戳，list 时新数据在前）。
 * - GET /stats?token=...&days=7：返回聚合统计（计数、各指标 p50/p75/p95/avg、path/conn 分布），
 *   需要 Worker Secret RUM_TOKEN（或 Authorization: Bearer <token>）。
 * - GET /healthz：健康检查。
 *
 * 部署方式见 .github/workflows/deploy-rum-receiver.yml（使用仓库已有的 Cloudflare 密钥自动创建
 * KV namespace 并发布；网站 RUM_ENDPOINT 仓库变量指向 https://<worker>.<subdomain>.workers.dev/rum）。
 *
 * KV 说明：单条事件 value 为完整 JSON，metadata 存同样字段供 /stats 直接聚合；
 * 最多读取最近 1000 条（超过时 stats 返回 truncated: true）。
 */

const EVENT_PREFIX = 'ev:'
const EVENT_TTL_SECONDS = 60 * 60 * 24 * 30
const MAX_EVENTS = 1000
const MAX_BODY_BYTES = 4096

// 允许上报的页面来源（Origin）；非浏览器 / 无 Origin 的请求（如 curl 验收）放行。
// 以后新增自定义域名时需同步加到这里，否则该域名下的上报会被 403。
const ALLOWED_ORIGINS = new Set(['https://front2full.pages.dev', 'https://ll0410.github.io'])
const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-max-age': '86400'
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS
    }
  })

const round = (value, digits = 0) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

const readMs = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 600000) return null
  return round(value, 2)
}

const sanitizeEvent = (input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  if (typeof input.path !== 'string' || !input.path.startsWith('/')) return null
  const now = Date.now()
  const ts =
    typeof input.ts === 'number' && Number.isFinite(input.ts) && Math.abs(input.ts - now) < 86400000
      ? Math.round(input.ts)
      : now
  const cls =
    typeof input.cls === 'number' && Number.isFinite(input.cls) && input.cls >= 0 && input.cls <= 100
      ? round(input.cls, 4)
      : null
  const conn =
    typeof input.conn === 'string' && /^[a-z0-9-]{1,20}$/i.test(input.conn) ? input.conn : null
  const vw =
    typeof input.vw === 'number' && input.vw > 0 && input.vw <= 10000 ? Math.round(input.vw) : null
  const vh =
    typeof input.vh === 'number' && input.vh > 0 && input.vh <= 10000 ? Math.round(input.vh) : null
  const dpr =
    typeof input.dpr === 'number' && input.dpr > 0 && input.dpr <= 8 ? round(input.dpr, 2) : null
  return {
    path: input.path.slice(0, 200),
    ts,
    ttfb: readMs(input.ttfb),
    fcp: readMs(input.fcp),
    lcp: readMs(input.lcp),
    cls,
    inp: readMs(input.inp),
    tbt: readMs(input.tbt),
    conn,
    dpr,
    vw,
    vh
  }
}

const isAllowedOrigin = (origin) =>
  !origin || ALLOWED_ORIGINS.has(origin) || LOCAL_ORIGIN_RE.test(origin)

const handleRum = async (request, env) => {
  if (!isAllowedOrigin(request.headers.get('origin'))) {
    return json({ ok: false, error: 'origin_not_allowed' }, 403)
  }
  const length = Number(request.headers.get('content-length') || 0)
  if (length > MAX_BODY_BYTES) return json({ ok: false, error: 'payload_too_large' }, 413)
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return json({ ok: false, error: 'payload_too_large' }, 413)
  let input
  try {
    input = JSON.parse(text)
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400)
  }
  const event = sanitizeEvent(input)
  if (!event) return json({ ok: false, error: 'invalid_event' }, 400)
  try {
    // 反向时间戳保证 KV list 按字典序返回时最新事件在前，最多取最近 MAX_EVENTS 条
    const stamp = String(99999999999999 - event.ts).padStart(14, '0')
    const key = `${EVENT_PREFIX}${stamp}:${crypto.randomUUID().slice(0, 8)}`
    await env.RUM_KV.put(key, JSON.stringify(event), {
      expirationTtl: EVENT_TTL_SECONDS,
      metadata: event
    })
  } catch {
    return json({ ok: false, error: 'storage_failed' }, 500)
  }
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

const percentile = (sorted, p) => {
  if (!sorted.length) return null
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index]
}

const summarize = (values, digits = 2) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const avg = values.reduce((sum, value) => sum + value, 0) / values.length
  const avgRounded = digits ? round(avg, digits) : avg
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p75: percentile(sorted, 75),
    p95: percentile(sorted, 95),
    avg: avgRounded
  }
}

const countBy = (events, field) => {
  const counts = new Map()
  for (const event of events) {
    const key = event[field] || '(unknown)'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([value, count]) => ({ value, count }))
}

const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const handleStats = async (request, env) => {
  if (!env.RUM_TOKEN) return json({ ok: false, error: 'token_not_configured' }, 503)
  const url = new URL(request.url)
  const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const token = url.searchParams.get('token') || bearer
  if (!safeEqual(token, env.RUM_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401)

  const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 7, 1), 30)
  const since = Date.now() - days * 86400000
  const listed = await env.RUM_KV.list({ prefix: EVENT_PREFIX, limit: MAX_EVENTS })
  const events = listed.keys
    .map((key) => key.metadata)
    .filter((meta) => meta && typeof meta.ts === 'number' && meta.ts >= since)

  const metrics = {}
  for (const name of ['ttfb', 'fcp', 'lcp', 'cls', 'inp', 'tbt']) {
    metrics[name] = summarize(
      events.map((event) => event[name]).filter((value) => typeof value === 'number'),
      name === 'cls' ? 4 : 0
    )
  }

  return json({
    ok: true,
    days,
    since: new Date(since).toISOString(),
    updatedAt: new Date().toISOString(),
    total: events.length,
    truncated: listed.list_complete === false,
    metrics,
    paths: countBy(events, 'path'),
    conns: countBy(events, 'conn')
  })
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url)
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS })
      }
      if (url.pathname === '/healthz') {
        return json({ ok: true, service: 'front2full-rum' })
      }
      if (url.pathname === '/rum' || url.pathname === '/') {
        if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
        return handleRum(request, env)
      }
      if (url.pathname === '/stats') {
        if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405)
        return handleStats(request, env)
      }
      return json({ ok: false, error: 'not_found' }, 404)
    } catch {
      return json({ ok: false, error: 'internal_error' }, 500)
    }
  }
}
