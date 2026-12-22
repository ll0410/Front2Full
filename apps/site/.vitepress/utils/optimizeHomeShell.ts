import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import Beasties from 'beasties'

/**
 * 首页关键外壳后处理（仅处理 dist/index.html，dev 与其它页面不受影响）：
 * 1. 裁剪后的首页 DOM 交给 Beasties：首屏关键 CSS 内联，全量 CSS 改为非阻塞加载；
 * 2. 97.6KB 内联站点数据脚本外置为带 hash 的 /assets/vp-data.*.js；
 * 3. 移除 modulepreload，app 入口改为 FCP 之后动态加载（hydration 不挡首屏绘制）。
 */
export async function optimizeHomeShell(outDir: string, base: string) {
  const file = path.join(outDir, 'index.html')
  if (!fs.existsSync(file)) throw new Error('[home-shell] 未找到 dist/index.html')

  const original = fs.readFileSync(file, 'utf8')
  let html = original

  // ---- 1. 关键 CSS 内联（Beasties）----
  const cssLinkRe = new RegExp(
    `<link rel="preload stylesheet" href="(${escapeRegExp(base)}assets/style\\.[^"]+\\.css)" as="style">`
  )
  const cssMatch = html.match(cssLinkRe)
  if (!cssMatch) {
    throw new Error('[home-shell] 首页未找到 VitePress 阻塞样式表链接，结构可能已变化')
  }
  const cssHref = cssMatch[1]
  html = html.replace(cssMatch[0], `<link rel="stylesheet" href="${cssHref}">`)

  // 静态 HTML 的 <html> 没有 .dark；临时加上让 Beasties 同时保留 :root 与 .dark 两套关键变量
  html = html.replace(/<html(\s[^>]*)?>/, (tag) => {
    return tag.includes('class=') ? tag : tag.replace('<html', '<html class="dark"')
  })
  const beasties = new Beasties({
    path: outDir,
    publicPath: base,
    preload: 'swap',
    mergeStylesheets: true,
    pruneSource: false,
    logLevel: 'warn',
    allowRules: [/^\.dark\b/, /^html\.dark\b/]
  })
  html = await beasties.process(html)
  html = html.replace(/<html([^>]*)class="dark"([^>]*)>/, '<html$1$2>')

  // 给非阻塞全量 CSS 打标记，供 loader 等样式应用后再 hydration
  const fullCssLinkRe = new RegExp(
    `<link rel="preload" href="${escapeRegExp(cssHref)}"([^>]*)>`
  )
  if (!fullCssLinkRe.test(html)) {
    throw new Error('[home-shell] Beasties 未生成预期的非阻塞全量 CSS 链接')
  }
  html = html.replace(
    fullCssLinkRe,
    (_, attrs) => `<link id="vp-full-css" rel="preload" href="${cssHref}"${attrs}>`
  )

  // ---- 2. 外置站点数据脚本 ----
  const dataScriptRe = /<script>window\.__VP_HASH_MAP__=[\s\S]*?<\/script>/
  const dataMatches = html.match(new RegExp(dataScriptRe.source, 'g')) || []
  if (dataMatches.length !== 1) {
    throw new Error(
      `[home-shell] 期望 1 个内联站点数据脚本，实际 ${dataMatches.length} 个`
    )
  }
  const dataTag = dataMatches[0]
  const dataCode = dataTag.slice('<script>'.length, -'</script>'.length)
  const dataHash = crypto.createHash('sha256').update(dataCode).digest('hex').slice(0, 8)
  const dataFile = `vp-data.${dataHash}.js`
  fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true })
  fs.writeFileSync(path.join(outDir, 'assets', dataFile), dataCode)
  html = html.replace(dataTag, '')

  // ---- 3. 去掉 modulepreload ----
  html = html.replace(/<link rel="modulepreload"[^>]*>\s*/g, '')

  // ---- 4. app 入口改为 FCP 后加载 ----
  const appScriptRe = /<script type="module" src="([^"]*\/assets\/app\.[^"]+\.js)"><\/script>/
  const appMatch = html.match(appScriptRe)
  if (!appMatch) {
    throw new Error('[home-shell] 首页未找到 VitePress app 入口脚本')
  }
  const appUrl = appMatch[1]
  const dataUrl = `${base}assets/${dataFile}`
  html = html.replace(appScriptRe, buildLoader(dataUrl, appUrl))

  fs.writeFileSync(file, html)

  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/)
  const inlineCss = styleMatch?.[1] ?? ''
  console.log(
    `[home-shell] home html ${kb(Buffer.byteLength(original))} -> ${kb(Buffer.byteLength(html))} ` +
      `(gzip ${kb(gzip(original))} -> ${kb(gzip(html))}), ` +
      `critical css raw ${kb(Buffer.byteLength(inlineCss))} / gzip ${kb(gzip(inlineCss))}, data ${dataFile}`
  )
}

function buildLoader(dataUrl: string, appUrl: string) {
  return `<script>(function(){
  var dataUrl=${JSON.stringify(dataUrl)}, appUrl=${JSON.stringify(appUrl)};
  function loadApp(){
    var d=document.createElement('script');
    d.src=dataUrl;
    function boot(){
      var s=document.createElement('script');
      s.type='module';
      s.src=appUrl;
      document.head.appendChild(s);
    }
    d.onload=boot;
    d.onerror=boot;
    document.head.appendChild(d);
  }
  function afterPaint(){
    var link=document.getElementById('vp-full-css');
    if(link&&!link.sheet){
      var done=false;
      var waitCss=function(){ if(done) return; done=true; setTimeout(loadApp,0); };
      link.addEventListener('load', waitCss, {once:true});
      setTimeout(waitCss, 1500);
    } else {
      setTimeout(loadApp,0);
    }
  }
  function schedule(){
    var started=false;
    var po=null;
    var start=function(){
      if(started) return;
      started=true;
      try{ po&&po.disconnect(); }catch(e){}
      afterPaint();
    };
    if(window.PerformanceObserver){
      try{
        po=new PerformanceObserver(function(list){
          if(list.getEntries().some(function(e){return e.name==='first-contentful-paint'})) start();
        });
        po.observe({type:'paint', buffered:true});
      }catch(e){}
      setTimeout(start, 2500);
    } else {
      setTimeout(start, 500);
    }
  }
  schedule();
})();</script>`
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function gzip(value: string) {
  return zlib.gzipSync(Buffer.from(value)).length
}

function kb(bytes: number) {
  return `${(bytes / 1024).toFixed(1)}KB`
}
