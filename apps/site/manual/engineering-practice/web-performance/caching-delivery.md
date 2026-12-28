---
title: "缓存、CDN 与部署策略"
description: "同样的代码，缓存策略不同复访速度可以差几倍。讲清 Cache-Control 各指令的真实语义、HTML 与带 hash 资源的分层策略、Service Worker 的适用边界，以及本站双域名部署的缓存差异与规则合并陷阱。"
---

# 缓存、CDN 与部署策略

前面几篇解决「第一次访问尽量快」；这一篇解决「**第二次及以后访问**」以及「离用户更近地返回内容」。核心只有两句话：**带 hash 的资源永久缓存，HTML 每次校验；缓存头规则不要互相污染。**

## 先看结论

| 资源 | 推荐策略 | 原因 |
| --- | --- | --- |
| 带内容 hash 的静态资源（`/assets/app.abc123.js`） | `Cache-Control: public, max-age=31536000, immutable` | 内容变则 URL 变，可放心长期缓存 |
| HTML | 不设长缓存，交给浏览器重新校验（或 `Cache-Control: no-cache`） | 新版本要靠新 HTML 指向新 hash 资源 |
| 媒体文件（如公开音频） | 按需设较短缓存（例如 `max-age=86400`），且不要自动预取 | 体积大、更新频率低但不需要一年缓存 |
| API / 数据接口 | 按业务设 `private` / `max-age` / `s-maxage` / SWR | 与 HTML 分开治理，见 SSR 缓存专题 |

- **`no-cache` ≠ 不缓存**：它表示可以存，但每次使用前必须向服务端校验（配合 `ETag` 命中返回 304）。
- **`no-store`** 才是完全不存。
- **`stale-while-revalidate`** 让过期后的短暂窗口里先返回旧副本，同时后台校验，用户不用等。

## 缓存策略模拟

<CacheLab />

## 分层缓存：浏览器 → CDN → 源站

<PerfFigure caption="一次请求先看浏览器缓存，再看 CDN / 边缘缓存，最后才回源；过期后通过 ETag / Last-Modified 做条件请求（304 不传响应体）。">
  <svg class="perf-svg" viewBox="0 0 760 196" role="img" aria-label="浏览器、CDN 与源站的分层缓存与再验证">
    <rect class="perf-svg-box perf-svg-box--brand" x="14" y="30" width="200" height="66" rx="10" />
    <text class="perf-svg-text--strong" x="114" y="56" text-anchor="middle">浏览器缓存</text>
    <text class="perf-svg-text--muted" x="114" y="76" text-anchor="middle">disk / memory / Service Worker</text>
    <path class="perf-svg-arrow" d="M222 63 H274" />
    <text class="perf-svg-text--muted" x="248" y="54" text-anchor="middle">未命中</text>
    <rect class="perf-svg-box" x="280" y="30" width="200" height="66" rx="10" />
    <text class="perf-svg-text--strong" x="380" y="56" text-anchor="middle">CDN / 边缘节点</text>
    <text class="perf-svg-text--muted" x="380" y="76" text-anchor="middle">缓存键 · 命中状态 · 压缩</text>
    <path class="perf-svg-arrow" d="M488 63 H540" />
    <text class="perf-svg-text--muted" x="514" y="54" text-anchor="middle">未命中</text>
    <rect class="perf-svg-box perf-svg-box--warn" x="546" y="30" width="200" height="66" rx="10" />
    <text class="perf-svg-text--strong" x="646" y="56" text-anchor="middle">源站</text>
    <text class="perf-svg-text--muted" x="646" y="76" text-anchor="middle">SSG 静态文件 / SSR / API</text>
    <path class="perf-svg-arrow" d="M646 100 V132 H114 V100" stroke-dasharray="5 4" />
    <text class="perf-svg-text--muted" x="380" y="152" text-anchor="middle">过期后：带 If-None-Match / If-Modified-Since 重新校验</text>
    <text class="perf-svg-text--accent" x="14" y="182">策略：带 hash 资源 immutable（校验都不发）　·　HTML 每次校验（拿到新版本入口）</text>
  </svg>
</PerfFigure>

压缩与协议也在这一层完成：本站主站托管在 Cloudflare Pages，提供全球 CDN、HTTP/3 与 Brotli——首页 HTML 55.8KB raw 在传输层变成约 10.7KB（br）。协议对连接建立与多路复用的影响见 [HTTP/3 总览](/manual/computer-programming/http2-3/h3-overview)；SSR 的 HTML 缓存、缓存键与 `stale-while-revalidate` 深入内容见 [HTTP 缓存基石](/manual/computer-programming/ssr/http-caching) 与 [CDN / 边缘缓存](/manual/computer-programming/ssr/cdn-caching)。

## 本站双域名的差异处理

同一个构建产物部署在两个域名，平台能力不同，缓存策略也不能照抄：

| 域名 | 资源缓存能力 | 本站策略 |
| --- | --- | --- |
| Cloudflare Pages（主站，根路径 `/`） | 可自定义响应头；`/assets/*` 一年 immutable | `_headers` 设长缓存；**不注册 Service Worker**，避免与 CDN 缓存重复 / 冲突 |
| GitHub Pages（镜像，子路径 `/Front2Full/`） | 不能自定义响应头，带 hash 的 `/assets/*` 只有 `max-age=600` | 仅在子路径构建（`base !== '/'`）注册 `sw.js`：`/assets/*` cache-first，导航请求 stale-while-revalidate |

`apps/site/public/_headers` 的真实配置：

```text
# 注意：Cloudflare Pages 的 _headers 多条匹配规则会合并而非覆盖，
# 不要用 /* 设通用 Cache-Control，否则会附加到 /assets/* 和 *.mp3 上，
# 导致 max-age=0 污染长缓存。HTML 默认即走 must-revalidate，无需显式设置。
/*.mp3
  Cache-Control: public, max-age=86400

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

Service Worker 注册条件（`utils/serviceWorker.ts`）：

```ts
const base = import.meta.env.BASE_URL
if (base === '/') return // Cloudflare Pages：CDN 已有 immutable 长缓存，不注册 SW
// 仅在子路径部署（GitHub Pages，base = /Front2Full/）注册
navigator.serviceWorker.register(`${base}sw.js`, { scope: base })
```

### 两个真实踩坑

1. **规则合并污染**：Cloudflare Pages 的 `_headers` 多条匹配规则是**合并**而不是覆盖。如果写了 `/*` 的通用 `Cache-Control: max-age=0, must-revalidate`，它会被附加到 `/assets/*` 与 `*.mp3` 上，响应出现两个 `cache-control` 值，浏览器取 `max-age=0` 导致长缓存失效。HTML 默认就是重新校验，不需要写 `/*`。
2. **平台不可控时才用 SW**：GitHub Pages 子路径资源只缓存 600 秒，重复访问仍需回源校验；`sw.js` 对 `/assets/*` 做 cache-first 才能抵消。Cloudflare Pages 已经能设 immutable，再叠一个 SW 只会增加复杂度与更新风险。SW 的导航请求用 stale-while-revalidate：复访先返回缓存的 HTML 并后台更新，下一次导航拿到新版。

## 验证：别只看 Lighthouse

- **看响应头**：`curl -I https://<站点>/assets/<文件>` 检查 `Cache-Control`、`Content-Encoding: br`；Cloudflare 环境下可看 `CF-Cache-Status: HIT`。
- **看复访**：Network 面板确认第二次访问 `/assets/*` 来自 memory / disk cache 或 Service Worker；HTML 走 304 或重新拉取。
- **SW 要持久 profile 验证**：Lighthouse 每次使用全新临时 profile，首次访问尚未安装 Service Worker，**看不到复访缓存收益**；需用持久浏览器 profile 打开第二次验证。
- **单页测不出长尾**：缓存对弱网与远地域用户的收益更明显，最终以真实用户 p75 为准（见 [测量口径](/manual/engineering-practice/web-performance/measure)）。

## 常见坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 资源明明带 hash，复访还是重新下载 | 平台缓存头被 `/*` 规则污染或未配置长缓存 | 去掉通用规则；确认响应头只有一个 `Cache-Control` |
| 发版后用户仍看到旧页面 | HTML 被长缓存 | HTML 不设 long max-age，让浏览器重新校验 |
| 子域名镜像复访慢 | 平台资源只有 `max-age=600` | 仅在平台不可控时注册 SW cache-first |
| 注册 SW 后更难更新 | 本已有 immutable 的平台多余注册 | Cloudflare 根路径不注册；SW 更新需谨慎处理激活与旧缓存清理 |
| 误用 `no-cache` 认为「不缓存」 | 混淆 `no-cache` 与 `no-store` | `no-cache` = 存但每次校验；`no-store` = 不存 |

## 下一步

加载链路到这里告一段落，进入运行时：先把渲染管线的触发条件弄清楚，[渲染管线：重排、重绘与合成](/manual/engineering-practice/web-performance/rendering-pipeline)。

## 参考资料

- MDN. [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)
- RFC 9111. [HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111.html)
- web.dev. [HTTP cache](https://web.dev/articles/http-cache)
- Chrome for Developers. [Service worker overview](https://developer.chrome.com/docs/workbox/service-worker-overview)
- Cloudflare Docs. [Pages — Headers](https://developers.cloudflare.com/pages/configuration/headers/)
