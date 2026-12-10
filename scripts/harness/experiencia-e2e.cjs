// Padrão de experiência (spec docs/specs/2026/q4/q4-3/central/09-experiencia.md):
// medição de desempenho e verificação das peças comuns (X1 a X10).
//
// Duas origens do front:
//   PREVIEW  build de produção (`vite build` + `vite preview`): MEDIÇÃO e o que
//            depende do pacote real (pré-carregamento, PWA, revisita).
//   WEB      `vite dev`: as peças isoladas (toast com Desfazer, esqueleto com
//            atraso, folha de baixo), importadas pelo caminho do módulo, que é a
//            MESMA instância que o app usa.
//
// Partes (ONLY=a,b,...):
//   medir     tempo até o conteúdo (cache frio, cache quente e revisita pelo
//             roteador), requisições (duplicadas e em cascata), deslocamento de
//             layout, em 1440 e 375. Grava prints/experiencia/medidas-<LABEL>.json
//             (inclui a revisita: voltar para uma tela vista não mostra esqueleto, X4)
//   acoes     resposta visual de mover, concluir e comentar com a API atrasada 2 s
//   pwa       manifest, ícones, theme-color por tema, apple-touch-icon, área segura
//   prefetch  hover de 80 ms baixa o pedaço da rota e a consulta antes do clique
//   toast     undoToast: role=status, 6 s, pausa no hover/foco, Desfazer, Ctrl+Z,
//             acima da tab bar no celular
//   esqueleto rede rápida não pisca esqueleto; lenta mostra depois de 200 ms (X5)
//   folha     BottomSheet: puxador, arrastar para fechar, Esc, foco de volta (X7)
//   movimento nenhuma duração ou curva solta nos arquivos da infraestrutura (X6)
//   pacote    tamanho da entrada contra o orçamento da X10
//
// Env: API (3671), WEB (5271), PREVIEW (5272), HARNESS_DB (wf_ux), PGPORT
// (55442), LABEL (antes|depois), REPS (3), DIST (pasta do build medido, para a
// parte `pacote`), BASE_ENTRY_KB (entrada de antes, para o orçamento).
// Devolve o banco como estava (status das tarefas usadas e comentários criados).
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3671'
const WEB = process.env.WEB ?? 'http://localhost:5271'
const PREVIEW = process.env.PREVIEW ?? 'http://localhost:5272'
const PGPORT = process.env.PGPORT ?? '55442'
const DB = process.env.HARNESS_DB ?? 'wf_ux'
const LABEL = process.env.LABEL ?? 'depois'
const REPS = Number(process.env.REPS ?? 3)
const ONLY = (process.env.ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const OUT = path.join(__dirname, 'prints', 'experiencia')
fs.mkdirSync(OUT, { recursive: true })

const want = (part) => ONLY.length === 0 || ONLY.includes(part)
const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok: !!ok, extra })
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${name}${extra ? ' :: ' + extra : ''}`)
}
const median = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return NaN
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

const VIEWPORTS = {
  d1440: { viewport: { width: 1440, height: 900 } },
  m375: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
}

// ── Sonda dentro da página ───────────────────────────────────────────────────
// Marca o instante da última mudança ESTRUTURAL (elemento entrando ou saindo)
// fora do toast e da barra de progresso, o deslocamento de layout acumulado e se
// algum esqueleto ficou visível (e por quanto tempo). Relógio: performance.now().
const PROBE = () => {
  const SK = '.shimmer, .skeleton, [class*="skeleton"], .v-skeleton-loader, [aria-busy="true"]'
  const ux = (window.__ux = { last: 0, muts: 0, cls: 0, lcp: 0, skFirst: null, skLast: null, skFrames: 0, mark: 0 })
  const visible = (el) => {
    if (!el.getClientRects().length) return false
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') return false
    const r = el.getBoundingClientRect()
    return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight
  }
  const skeletonVisible = () => {
    for (const el of document.querySelectorAll(SK)) if (visible(el)) return true
    return false
  }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) ux.cls += e.value
    }).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((l) => {
      const es = l.getEntries()
      ux.lcp = es[es.length - 1].startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {}
  const ignore = (node) =>
    node && node.closest && node.closest('[data-sonner-toaster], #nprogress, .nprogress-custom-parent, [data-ux-ignore]')
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type !== 'childList') continue
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement
      if (ignore(t)) continue
      if ([...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1 && !ignore(n))) {
        ux.last = performance.now()
        ux.muts++
      }
    }
  })
  const start = () => mo.observe(document.documentElement, { childList: true, subtree: true })
  if (document.documentElement) start()
  else document.addEventListener('readystatechange', start, { once: true })
  const frame = () => {
    if (document.body && skeletonVisible()) {
      const now = performance.now()
      ux.skFirst ??= now
      ux.skLast = now
      ux.skFrames++
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  // "Montado": a VIEW da rota (não só a moldura) já tem instância. Sem isto, o
  // intervalo em que o pedaço da rota ainda está chegando parecia tela parada.
  const mounted = () => {
    const app = document.querySelector('#app')?.__vue_app__
    const router = app?.config.globalProperties.$router
    const matched = router?.currentRoute.value.matched ?? []
    return matched.length > 0 && matched.every((r) => r.instances && r.instances.default)
  }
  window.__uxProbe = () => ({ now: performance.now(), last: ux.last, muts: ux.muts, mounted: mounted(), cls: ux.cls, lcp: ux.lcp, sk: skeletonVisible(), skFirst: ux.skFirst, skLast: ux.skLast, skFrames: ux.skFrames, mark: ux.mark })
  // Zera para medir uma navegação dentro do app (revisita).
  window.__uxMark = () => {
    ux.mark = performance.now()
    ux.cls = 0
    ux.skFirst = null
    ux.skLast = null
    ux.skFrames = 0
    ux.last = ux.mark
    return ux.mark
  }
}

// Requisições à API durante uma janela, com o socket e o batimento fora (são
// longas ou periódicas e não fazem parte do carregamento da tela).
function apiRecorder(page) {
  const list = []
  const skip = (u) => /\/socket\.io\/|\/time\/heartbeat|\/presence/.test(u)
  const onReq = (r) => {
    const u = r.url()
    if (!u.startsWith(API) || skip(u) || r.method() === 'OPTIONS') return
    list.push({ req: r, key: `${r.method()} ${u.slice(API.length)}`, start: Date.now(), end: null })
  }
  const onEnd = (r) => {
    const e = list.find((x) => x.req === r && x.end == null)
    if (e) e.end = Date.now()
  }
  page.on('request', onReq)
  page.on('requestfinished', onEnd)
  page.on('requestfailed', onEnd)
  return {
    list,
    inflight: () => list.filter((x) => x.end == null).length,
    reset: () => list.splice(0),
    stop: () => {
      page.off('request', onReq)
      page.off('requestfinished', onEnd)
      page.off('requestfailed', onEnd)
    },
    summary() {
      const done = list.filter((x) => x.end != null)
      const count = new Map()
      for (const x of list) count.set(x.key, (count.get(x.key) ?? 0) + 1)
      const dupes = [...count].filter(([, n]) => n > 1).map(([k, n]) => `${k} x${n}`)
      // Cascata: nível de cada requisição = 1 + o maior nível entre as que
      // TERMINARAM antes de ela começar (só faz sentido em ordem de início).
      const sorted = [...list].sort((a, b) => a.start - b.start)
      for (const x of sorted) {
        let lvl = 1
        for (const y of sorted) if (y !== x && y.end != null && y.end <= x.start && y.level) lvl = Math.max(lvl, y.level + 1)
        x.level = lvl
      }
      const depth = sorted.reduce((a, x) => Math.max(a, x.level ?? 0), 0)
      return { total: list.length, done: done.length, dupes, depth, keys: sorted.map((x) => `${x.level}:${x.key}`) }
    },
  }
}

/** Espera a tela assentar: API ociosa, sem esqueleto e DOM parado. Devolve a sonda. */
async function settle(page, rec, { quiet = 450, timeout = 15000 } = {}) {
  const t0 = Date.now()
  let stableSince = null
  let probe = null
  while (Date.now() - t0 < timeout) {
    await page.waitForTimeout(40)
    probe = await page.evaluate(() => window.__uxProbe && window.__uxProbe()).catch(() => null)
    if (!probe) continue
    // Só conta depois de o app montar e de a tela ter pedido o que precisa (ou de
    // 2,5 s sem pedir nada): antes disso o DOM parado é só o JS ainda chegando.
    const asked = rec.list.length > 0 || probe.now - (probe.mark || 0) > 2500
    const ok = probe.mounted && asked && rec.inflight() === 0 && !probe.sk && probe.now - probe.last >= quiet
    if (ok) {
      stableSince ??= Date.now()
      if (Date.now() - stableSince >= 120) return { ...probe, timedOut: false }
    } else stableSince = null
  }
  return { ...(probe ?? {}), timedOut: true }
}

async function tokenFor(email) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  })
  const j = await r.json()
  if (!j.accessToken) throw new Error('login falhou: ' + JSON.stringify(j).slice(0, 200))
  return j.accessToken
}

async function newContext(browser, vp, token, company, theme = 'light') {
  // Sem service worker: o page.route não enxerga o que passa por ele.
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], locale: 'pt-BR', serviceWorkers: 'block' })
  await ctx.addInitScript(
    ([t, co, th]) => {
      try {
        localStorage.setItem('token', t)
        localStorage.setItem('activeCompany', co)
        sessionStorage.setItem('ui.mode', 'all')
        localStorage.setItem('onboarding.completed', '1')
        localStorage.setItem('onboarding.autoShown', '1')
        localStorage.setItem('ui.idlePermissionPrompt', 'done')
        localStorage.setItem('ui.theme', th)
        localStorage.setItem('dashboard.tab', 'today')
        localStorage.setItem('ui.timerSounds', 'false')
        localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
      } catch {}
    },
    [token, company, theme],
  )
  await ctx.addInitScript(PROBE)
  return ctx
}

// ── Medição ──────────────────────────────────────────────────────────────────
async function measureRoutes(browser, env) {
  const ROUTES = [
    ['Dashboard', '/'],
    ['Board', '/board'],
    ['Tarefas do mês', `/tasks/${env.month}`],
    ['Detalhe da tarefa', `/tasks/${env.month}/${env.task.id}`],
    ['Meu tempo', '/time'],
    ['Financeiro', '/financeiro'],
    ['Agendamentos', '/agendamentos'],
  ]
  const out = { label: LABEL, at: new Date().toISOString(), reps: REPS, routes: {} }
  for (const vp of Object.keys(VIEWPORTS)) {
    for (const [name, route] of ROUTES) {
      const runs = []
      for (let i = 0; i < REPS; i++) {
        // Cache FRIO: contexto novo (sem cache HTTP e sem Vue Query).
        const ctx = await newContext(browser, vp, env.token, env.company)
        const page = await ctx.newPage()
        const errors = []
        page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)))
        const rec = apiRecorder(page)
        await page.goto(PREVIEW + route, { waitUntil: 'commit' })
        const cold = await settle(page, rec)
        const reqs = rec.summary()
        const res = await page.evaluate(() => {
          const rs = performance.getEntriesByType('resource')
          const kind = (n) => (/\.js(\?|$)/.test(n) ? 'js' : /\.css(\?|$)/.test(n) ? 'css' : /\.woff2?(\?|$)/.test(n) ? 'font' : 'other')
          const sum = { js: 0, css: 0, font: 0, jsCount: 0 }
          for (const r of rs) {
            const k = kind(r.name)
            if (k === 'other' || !r.name.startsWith(location.origin)) continue
            sum[k] += r.decodedBodySize || r.encodedBodySize || 0
            if (k === 'js') sum.jsCount++
          }
          return sum
        })
        // Cache QUENTE: recarrega no mesmo contexto (pedaços no cache HTTP).
        rec.reset()
        await page.reload({ waitUntil: 'commit' })
        const warm = await settle(page, rec)
        // Revisita pelo roteador: vai para outra tela e volta (Vue Query quente).
        rec.reset()
        // (pelo `router.push`, e não `history.back()`: a home pode ter sido
        // aberta com `replace`, e aí voltar sairia do app).
        const other = route === '/time' ? '/board' : '/time'
        const push = (to) =>
          page.evaluate((t) => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(t), to)
        await push(other)
        await settle(page, rec)
        rec.reset()
        await page.evaluate(() => window.__uxMark())
        await push(route)
        const back = await settle(page, rec)
        runs.push({
          coldMs: cold.last,
          coldLcp: cold.lcp,
          coldCls: cold.cls,
          coldTimedOut: cold.timedOut,
          coldSkeleton: cold.skFirst != null,
          warmMs: warm.last,
          backMs: back.last - back.mark,
          backSkeleton: back.skFirst != null,
          backCls: back.cls,
          requests: reqs.total,
          dupes: reqs.dupes,
          depth: reqs.depth,
          keys: reqs.keys,
          js: res.js,
          css: res.css,
          jsCount: res.jsCount,
          errors,
        })
        rec.stop()
        await ctx.close()
      }
      const m = (k) => median(runs.map((r) => r[k]))
      const row = {
        coldMs: Math.round(m('coldMs')),
        coldLcp: Math.round(m('coldLcp')),
        warmMs: Math.round(m('warmMs')),
        backMs: Math.round(m('backMs')),
        backSkeleton: runs.filter((r) => r.backSkeleton).length,
        coldSkeleton: runs.filter((r) => r.coldSkeleton).length,
        cls: +m('coldCls').toFixed(4),
        backCls: +m('backCls').toFixed(4),
        requests: Math.round(m('requests')),
        dupes: runs[0].dupes,
        depth: Math.round(m('depth')),
        jsKB: Math.round(m('js') / 1024),
        cssKB: Math.round(m('css') / 1024),
        jsCount: Math.round(m('jsCount')),
        timedOut: runs.filter((r) => r.coldTimedOut).length,
        errors: [...new Set(runs.flatMap((r) => r.errors))].slice(0, 3),
        keys: runs[0].keys,
      }
      out.routes[`${vp} ${name}`] = row
      console.log(
        `[medir ${LABEL}] ${vp} ${name.padEnd(18)} frio ${String(row.coldMs).padStart(5)} ms (LCP ${row.coldLcp}) quente ${String(row.warmMs).padStart(5)} ms volta ${String(row.backMs).padStart(4)} ms esqueleto na volta ${row.backSkeleton}/${REPS} CLS ${row.cls} req ${row.requests} dup ${row.dupes.length} cascata ${row.depth} JS ${row.jsKB} KB${row.timedOut ? ' (TEMPO ESGOTADO ' + row.timedOut + ')' : ''}${row.errors.length ? ' ERROS ' + row.errors.join(' | ') : ''}`,
      )
    }
  }
  fs.writeFileSync(path.join(OUT, `medidas-${LABEL}.json`), JSON.stringify(out, null, 1))
  return out
}

// ── Ações do dia: resposta visual com a API atrasada 2 s ────────────────────
async function measureActions(browser, env, db) {
  const ctx = await newContext(browser, 'd1440', env.token, env.company)
  const page = await ctx.newPage()
  const delays = []
  await page.route(
    (u) => u.href.startsWith(API) && /\/activit(y|ies)\/[^/]+(\/status|\/move)?$|\/comments/.test(u.pathname),
    async (route) => {
      const m = route.request().method()
      if (m === 'PATCH' || m === 'POST' || m === 'PUT') {
        delays.push(m + ' ' + route.request().url().slice(API.length))
        await new Promise((r) => setTimeout(r, 2000))
      }
      await route.continue()
    },
  )
  const out = {}
  const rec = apiRecorder(page)
  await page.goto(`${PREVIEW}/tasks/${env.month}?task=${env.task.id}`, { waitUntil: 'commit' })
  await settle(page, rec)
  const lozenge = page.locator('button[aria-label^="Status:"]').first()
  async function pickStatus(label) {
    await lozenge.click()
    const item = page.getByRole('menuitemradio', { name: label }).first()
    await item.waitFor({ timeout: 4000 })
    const t = await page.evaluate(() => performance.now())
    await item.click()
    const changedAt = await page
      .waitForFunction(
        (l) => {
          const b = document.querySelector('button[aria-label^="Status:"]')
          return b && b.getAttribute('aria-label').includes(l) ? performance.now() : false
        },
        label,
        { timeout: 6000, polling: 'raf' },
      )
      .then((h) => h.jsonValue())
      .catch(() => NaN)
    return Math.round(changedAt - t)
  }
  try {
    out.moverMs = await pickStatus('Em andamento')
    await page.waitForTimeout(2600)
    out.concluirMs = await pickStatus('Concluído')
    await page.waitForTimeout(2600)
  } catch (e) {
    out.statusErro = String(e.message).slice(0, 200)
  }
  try {
    const box = page.getByRole('textbox', { name: /comentário/i }).first()
    await box.scrollIntoViewIfNeeded()
    const text = `ux-medida ${Date.now()}`
    await box.fill(text)
    // O envio muda conforme o painel (Enter, Ctrl+Enter ou botão): tenta na
    // ordem e mede a partir do gesto que de fato mandou o POST.
    const posted = () => delays.some((d) => d.startsWith('POST /comments'))
    // Observador ANTES do gesto: guarda o instante em que o texto aparece fora
    // da caixa de digitação (as tentativas abaixo não entram na conta).
    await page.evaluate((s) => {
      window.__uxSeen = null
      const found = () => {
        for (const el of document.querySelectorAll('li, article, p, .comment, [class*="comment"]')) {
          if (el.querySelector('textarea') || el.closest('textarea')) continue
          if (el.textContent && el.textContent.includes(s)) return true
        }
        return false
      }
      const mo = new MutationObserver(() => {
        if (window.__uxSeen == null && found()) {
          window.__uxSeen = performance.now()
          mo.disconnect()
        }
      })
      mo.observe(document.body, { subtree: true, childList: true, characterData: true })
    }, text)
    let t = await page.evaluate(() => performance.now())
    await box.press('Enter')
    await page.waitForTimeout(250)
    if (!posted()) {
      t = await page.evaluate(() => performance.now())
      await box.press('Control+Enter')
      await page.waitForTimeout(250)
    }
    if (!posted()) {
      const send = page.getByRole('button', { name: /^(enviar|comentar|publicar)/i }).first()
      t = await page.evaluate(() => performance.now())
      await send.click({ timeout: 2000 }).catch(() => {})
    }
    const at = await page
      .waitForFunction(() => window.__uxSeen, null, { timeout: 6000, polling: 100 })
      .then((h) => h.jsonValue())
      .catch(() => NaN)
    out.comentarMs = Math.max(0, Math.round(at - t))
    out.comentarEnviou = posted()
    await page.waitForTimeout(2600)
  } catch (e) {
    out.comentarErro = String(e.message).slice(0, 200)
  }
  out.atrasadas = delays.length
  rec.stop()
  await ctx.close()
  console.log(`[acoes ${LABEL}] mover ${out.moverMs} ms, concluir ${out.concluirMs} ms, comentar ${out.comentarMs} ms (API atrasada 2 s em ${out.atrasadas} chamadas)`)
  fs.writeFileSync(path.join(OUT, `acoes-${LABEL}.json`), JSON.stringify(out, null, 1))
  return out
}

// ── PWA, primeira pintura e fonte (X7, X10) ─────────────────────────────────
function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

async function checkPwa(browser, env) {
  const man = await (await fetch(PREVIEW + '/manifest.webmanifest')).json()
  check('pwa: manifest com nome, start_url e display standalone', man.name === 'Nevo' && man.start_url === '/' && man.display === 'standalone')
  for (const [purpose, size] of [['any', 192], ['any', 512], ['maskable', 512]]) {
    const icon = man.icons.find((i) => i.purpose === purpose && i.sizes === `${size}x${size}`)
    const res = icon && (await fetch(PREVIEW + icon.src))
    const buf = res && res.ok ? Buffer.from(await res.arrayBuffer()) : null
    const dim = buf ? pngSize(buf) : null
    check(`pwa: ícone ${purpose} ${size}`, !!dim && dim.w === size && dim.h === size, icon?.src)
  }
  const html = await (await fetch(PREVIEW + '/')).text()
  const apple = /rel="apple-touch-icon"[^>]*href="([^"]+)"/.exec(html)?.[1]
  const appleBuf = apple ? Buffer.from(await (await fetch(PREVIEW + apple)).arrayBuffer()) : null
  check('pwa: apple-touch-icon 180 px', !!appleBuf && pngSize(appleBuf).w === 180, apple)
  check('pwa: viewport-fit=cover (área segura)', /viewport-fit=cover/.test(html))
  check('fonte: preload da Figtree no HTML do build', /rel="preload"[^>]*figtree-latin-wght-normal-[^"]+\.woff2/.test(html))
  const sw = await (await fetch(PREVIEW + '/idle-sw.js')).text()
  check('pwa: service worker continua SEM handler de fetch', !/addEventListener\(\s*['"]fetch['"]|onfetch/.test(sw))
  // Fundo do tema ANTES do JS: o pacote de entrada é bloqueado de propósito.
  for (const [theme, rgb, hex] of [['dark', 'rgb(17, 19, 23)', '#111317'], ['light', 'rgb(240, 240, 242)', '#F0F0F2']]) {
    const ctx = await newContext(browser, 'm375', env.token, env.company, theme)
    const page = await ctx.newPage()
    await page.route(/\/assets\/index-[^/]+\.js$/, (r) => r.abort())
    await page.goto(PREVIEW + '/board', { waitUntil: 'domcontentloaded' })
    const boot = await page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).backgroundColor,
      meta: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
    }))
    check(`primeira pintura: fundo ${theme} sem esperar o JS`, boot.bg === rgb && boot.meta.toLowerCase() === hex.toLowerCase(), JSON.stringify(boot))
    await page.unroute(/\/assets\/index-[^/]+\.js$/)
    const rec = apiRecorder(page)
    await page.goto(PREVIEW + '/board', { waitUntil: 'commit' })
    await settle(page, rec)
    const after = await page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
      font: document.fonts.check('13px "Figtree Variable"'),
    }))
    check(`primeira pintura: cor do boot = --bg do tema ${theme}`, after.bg.toLowerCase() === hex.toLowerCase(), after.bg)
    check(`fonte: Figtree carregada (${theme})`, after.font)
    rec.stop()
    await ctx.close()
  }
}

// ── Pré-carregamento (X4) ────────────────────────────────────────────────────
async function checkPrefetch(browser, env) {
  const ctx = await newContext(browser, 'd1440', env.token, env.company)
  const page = await ctx.newPage()
  const rec = apiRecorder(page)
  // Pedaços de JS desde a abertura: o aquecimento ocioso (`warmRouteCode`) pode
  // já ter trazido o código de Tarefas antes do hover, e isso também vale.
  const js = []
  page.on('request', (r) => {
    if (/\/assets\/.*\.js$/.test(r.url())) js.push(r.url())
  })
  await page.goto(PREVIEW + '/time', { waitUntil: 'commit' })
  await settle(page, rec)
  // Um <a href> comum, como o que o RouterLink desenha: a regra é global (todo
  // link interno), então vale para qualquer menu ou lista. O clique navega pelo
  // roteador, como o RouterLink faria.
  const month = env.month
  const href = `/tasks/${month}`
  await page.evaluate((h) => {
    const a = document.createElement('a')
    a.href = h
    a.id = 'ux-pf'
    a.textContent = 'Tarefas do mês'
    a.setAttribute('data-ux-ignore', '')
    a.style.cssText = 'position:fixed;left:320px;top:320px;z-index:9999;padding:12px;background:var(--surface)'
    a.addEventListener('click', (e) => {
      e.preventDefault()
      document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(h)
    })
    document.body.appendChild(a)
  }, href)
  const link = page.locator('#ux-pf')
  rec.reset()
  // Passar de raspão (bem menos de 80 ms em cima) não baixa nada.
  const box = await link.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.move(700, 600)
  await page.waitForTimeout(300)
  const grazed = rec.list.filter((x) => x.key.includes(`/month/${month}/board`)).length
  check('prefetch: ponteiro de raspão não pré-carrega', grazed === 0)
  await link.hover()
  await page.waitForTimeout(600)
  const data = rec.list.filter((x) => x.key.includes(`/month/${month}/board`)).length
  const code = js.filter((u) => /TasksView/.test(u)).length
  check('prefetch: hover de 80 ms baixa o código da rota antes do clique', code > 0, `${code} pedaço(s)`)
  check('prefetch: hover baixa a consulta principal (board do mês) antes do clique', data === 1, `${data} chamada(s)`)
  await page.evaluate(() => window.__uxMark())
  rec.reset()
  await link.click()
  const s = await settle(page, rec)
  check('prefetch: tela de Tarefas sem esqueleto depois do pré-carregamento', s.skFirst == null, `conteúdo em ${Math.round(s.last - s.mark)} ms`)
  await ctx.close()
}

// ── Toast "Desfazer" (X3) ────────────────────────────────────────────────────
async function openDev(browser, vp, env, route = '/time') {
  const ctx = await newContext(browser, vp, env.token, env.company)
  const page = await ctx.newPage()
  const rec = apiRecorder(page)
  await page.goto(WEB + route, { waitUntil: 'commit' })
  await settle(page, rec, { timeout: 40000 })
  rec.stop()
  return { ctx, page }
}

async function checkToast(browser, env) {
  const { ctx, page } = await openDev(browser, 'd1440', env)
  const show = (msg, duration) =>
    page.evaluate(
      ([m, d]) =>
        import('/src/composables/ux/undo-toast.ts').then((mod) => {
          window.__undo = (window.__undo ?? 0)
          window.__h = mod.undoToast({ message: m, duration: d, undo: () => (window.__undo += 1) })
          window.__h.settled.then((o) => (window.__settled = o))
        }),
      [msg, duration],
    )
  const toast = (msg) => page.locator('[data-sonner-toast]', { hasText: msg })
  await show('ux-teste arquivada', undefined)
  await toast('ux-teste arquivada').waitFor({ timeout: 3000 })
  const meta = await toast('ux-teste arquivada').evaluate((li) => ({
    role: li.getAttribute('role'),
    btn: li.querySelector('[data-button][data-action]')?.textContent,
  }))
  check('toast: role=status e botão "Desfazer"', meta.role === 'status' && meta.btn === 'Desfazer', JSON.stringify(meta))
  await page.waitForTimeout(5300)
  const at5 = await toast('ux-teste arquivada').count()
  await page.waitForTimeout(1500)
  const at7 = await toast('ux-teste arquivada').isVisible().catch(() => false)
  const settled = await page.evaluate(() => window.__settled)
  check('toast: fica 6 s e fecha sozinho gravando', at5 === 1 && !at7 && settled === 'committed', `${at5}/${at7}/${settled}`)
  // Pausa com o ponteiro e com o foco.
  await show('ux-teste pausa', 1500)
  await toast('ux-teste pausa').hover()
  await page.waitForTimeout(2500)
  check('toast: pausa com o ponteiro em cima', await toast('ux-teste pausa').isVisible())
  await page.mouse.move(10, 10)
  await page.waitForTimeout(2200)
  check('toast: retoma ao tirar o ponteiro', !(await toast('ux-teste pausa').isVisible().catch(() => false)))
  await show('ux-teste foco', 1500)
  await toast('ux-teste foco').locator('[data-button][data-action]').focus()
  await page.waitForTimeout(2500)
  check('toast: pausa com o foco do teclado', await toast('ux-teste foco').isVisible())
  await page.evaluate(() => document.activeElement.blur())
  await page.waitForTimeout(2200)
  check('toast: retoma ao sair o foco', !(await toast('ux-teste foco').isVisible().catch(() => false)))
  // Desfazer pelo botão e pelo Ctrl+Z (fora de campo de texto).
  await page.evaluate(() => (window.__undo = 0))
  await show('ux-teste botão', undefined)
  await toast('ux-teste botão').locator('[data-button][data-action]').click()
  await page.waitForTimeout(300)
  check('toast: Desfazer chama a volta uma vez e fecha', (await page.evaluate(() => window.__undo)) === 1 && !(await toast('ux-teste botão').isVisible().catch(() => false)))
  await show('ux-teste atalho', undefined)
  await page.evaluate(() => document.body.focus())
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(300)
  check('toast: Ctrl+Z desfaz o último', (await page.evaluate(() => window.__undo)) === 2)
  const err = await page.evaluate(() =>
    import('/src/composables/useToast.ts').then((m) => {
      m.useToast().error('ux-teste erro')
    }),
  )
  void err
  const errRole = await toast('ux-teste erro').getAttribute('role').catch(() => null)
  check('toast: erro com role=alert', errRole === 'alert', String(errRole))
  await ctx.close()
  // Celular: acima da tab bar e alvo de 44 px.
  const m = await openDev(browser, 'm375', env)
  await m.page.evaluate(() =>
    import('/src/composables/ux/undo-toast.ts').then((mod) => mod.undoToast({ message: 'ux-teste celular', undo: () => {} })),
  )
  const li = m.page.locator('[data-sonner-toast]', { hasText: 'ux-teste celular' })
  await li.waitFor({ timeout: 3000 })
  const geo = await li.evaluate((el) => {
    const inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--shell-bottom-inset')) || 0
    const r = el.getBoundingClientRect()
    const b = el.querySelector('[data-button][data-action]').getBoundingClientRect()
    return { bottom: r.bottom, limit: innerHeight - inset, inset, btnH: b.height, left: r.left, right: r.right }
  })
  check('toast celular: acima da tab bar', geo.inset > 0 && geo.bottom <= geo.limit + 0.5, JSON.stringify(geo))
  check('toast celular: Desfazer com 44 px', geo.btnH >= 44, String(geo.btnH))
  if (process.env.SHOTS !== '0') await m.page.screenshot({ path: path.join(OUT, `toast-m375-${LABEL}.png`) })
  await m.ctx.close()
}

// ── Folha de baixo (X7) ──────────────────────────────────────────────────────
async function touchDrag(page, x, y0, y1, ms = 300, steps = 10) {
  const cdp = await page.context().newCDPSession(page)
  const pt = (y) => [{ x, y, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y0) })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y0 + ((y1 - y0) * i) / steps) })
    await page.waitForTimeout(ms / steps)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

async function checkSheet(browser, env) {
  const { ctx, page } = await openDev(browser, 'm375', env)
  await page.evaluate(() => import('/scripts/harness/ux-sheet-mount.ts').then((m) => m.mountSheet()))
  const sheet = page.locator('[role="dialog"][aria-label="Folha de teste"]')
  const state = () => page.evaluate(() => window.__uxSheet)
  await page.locator('#ux-open-sheet').click()
  await sheet.waitFor({ timeout: 3000 })
  await page.waitForTimeout(450)
  const geo = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const g = el.querySelector('.bs-grabber').getBoundingClientRect()
    return { bottom: r.bottom, h: r.height, gw: g.width, gh: g.height, focusIn: el.contains(document.activeElement), modal: el.getAttribute('aria-modal') }
  })
  check('folha: presa embaixo, puxador 36x5, foco dentro, aria-modal', Math.abs(geo.bottom - 812) < 1 && geo.gw === 36 && geo.gh === 5 && geo.focusIn && geo.modal === 'true', JSON.stringify(geo))
  if (process.env.SHOTS !== '0') await page.screenshot({ path: path.join(OUT, `folha-m375-${LABEL}.png`) })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  const afterEsc = await state()
  const back = await page.evaluate(() => document.activeElement?.id)
  check('folha: Esc fecha e devolve o foco a quem abriu', !afterEsc.open && back === 'ux-open-sheet', back)
  // Arraste curto pelo puxador: volta.
  await page.locator('#ux-open-sheet').click()
  await page.waitForTimeout(450)
  const top = (await sheet.boundingBox()).y
  await touchDrag(page, 187, top + 10, top + 50, 400)
  await page.waitForTimeout(450)
  check('folha: arraste curto volta para o lugar', (await state()).open && Math.abs((await sheet.boundingBox()).y - top) < 2)
  // Arraste longo: fecha.
  await touchDrag(page, 187, top + 10, top + geo.h * 0.5, 400)
  await page.waitForTimeout(500)
  check('folha: arrastar até a metade fecha', !(await state()).open)
  // Gesto rápido curto: fecha pela velocidade.
  await page.locator('#ux-open-sheet').click()
  await page.waitForTimeout(450)
  await touchDrag(page, 187, top + 10, top + 90, 60, 4)
  await page.waitForTimeout(500)
  check('folha: gesto rápido fecha', !(await state()).open)
  // Corpo rolado: o dedo rola a lista, a folha não sai; no topo, desce e fecha.
  await page.locator('#ux-open-sheet').click()
  await page.waitForTimeout(450)
  await page.locator('.bs-body').evaluate((el) => (el.scrollTop = 200))
  const mid = top + geo.h * 0.5
  await touchDrag(page, 187, mid, mid + 150, 300)
  await page.waitForTimeout(450)
  check('folha: com a lista rolada, descer o dedo rola e não fecha', (await state()).open)
  await page.locator('.bs-body').evaluate((el) => (el.scrollTop = 0))
  await touchDrag(page, 187, mid, mid + 300, 300)
  await page.waitForTimeout(500)
  check('folha: com a lista no topo, descer o dedo fecha', !(await state()).open)
  // Travada (dismissible=false): estica e volta; Esc não fecha.
  await page.evaluate(() => window.__uxSheet.setDismissible(false))
  await page.locator('#ux-open-sheet').click()
  await page.waitForTimeout(450)
  await touchDrag(page, 187, top + 10, top + geo.h * 0.7, 400)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  check('folha travada: arrastar e Esc não fecham', (await state()).open && Math.abs((await sheet.boundingBox()).y - top) < 2)
  await page.locator('#ux-sheet-cancel').click()
  await page.waitForTimeout(450)
  // AppDialog com sheet-on-phone.
  await page.locator('#ux-open-dialog').click()
  const dlg = page.locator('[role="dialog"][aria-label="Diálogo de teste"]')
  await dlg.waitFor({ timeout: 3000 })
  await page.waitForTimeout(450)
  const d = await dlg.evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, grab: !!el.querySelector('.dlg-grabber'), w: el.getBoundingClientRect().width }))
  check('AppDialog sheet-on-phone: folha presa embaixo com puxador', Math.abs(d.bottom - 812) < 1 && d.grab && d.w >= 374, JSON.stringify(d))
  const dTop = (await dlg.boundingBox()).y
  await touchDrag(page, 187, dTop + 8, dTop + 260, 300)
  await page.waitForTimeout(500)
  check('AppDialog sheet-on-phone: arrastar fecha', !(await state()).dialog)
  await ctx.close()
  // No computador o mesmo diálogo continua centralizado e sem puxador.
  const dk = await openDev(browser, 'd1440', env)
  await dk.page.evaluate(() => import('/scripts/harness/ux-sheet-mount.ts').then((m) => m.mountSheet()))
  await dk.page.locator('#ux-open-dialog').click()
  const dd = dk.page.locator('[role="dialog"][aria-label="Diálogo de teste"]')
  await dd.waitFor({ timeout: 3000 })
  await dk.page.waitForTimeout(400)
  const c = await dd.evaluate((el) => ({ grab: !!el.querySelector('.dlg-grabber'), mid: el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 }))
  check('AppDialog no computador: centralizado, sem puxador', !c.grab && Math.abs(c.mid - 450) < 40, JSON.stringify(c))
  await dk.ctx.close()
}

// ── Esqueleto com atraso (X5) ────────────────────────────────────────────────
async function checkSkeleton(browser, env) {
  for (const [delay, expectVisible] of [[60, false], [1500, true]]) {
    const ctx = await newContext(browser, 'd1440', env.token, env.company)
    await ctx.addInitScript(() => {
      window.__sk = { mounted: null, visible: null }
      const vis = (el) => getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0
      const loop = () => {
        const all = document.querySelectorAll('.shimmer')
        if (all.length && window.__sk.mounted == null) window.__sk.mounted = performance.now()
        if (window.__sk.visible == null) for (const el of all) if (vis(el)) window.__sk.visible = performance.now()
        requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
    })
    const page = await ctx.newPage()
    await page.route(/\/booking\/page(\?|$)/, async (r) => {
      await new Promise((res) => setTimeout(res, delay))
      await r.continue()
    })
    const rec = apiRecorder(page)
    await page.goto(PREVIEW + '/agendamentos', { waitUntil: 'commit' })
    await settle(page, rec)
    const sk = await page.evaluate(() => window.__sk)
    if (expectVisible) {
      check('esqueleto: rede lenta mostra, só depois de 200 ms', sk.mounted != null && sk.visible != null && sk.visible - sk.mounted >= 185, JSON.stringify(sk))
    } else {
      check('esqueleto: rede rápida não pisca', sk.visible == null, JSON.stringify(sk))
    }
    rec.stop()
    await ctx.close()
  }
}

// ── Movimento (X6) e pacote (X10) ────────────────────────────────────────────
function checkMotion() {
  const ROOT = path.resolve(__dirname, '../..')
  const files = [
    'src/styles/motion.css',
    'src/components/ui/BottomSheet.vue',
    'src/components/ui/Skeleton.vue',
    'src/components/AppToast.vue',
    'src/composables/ux/useSheetDrag.ts',
    'src/composables/ux/undo-toast.ts',
    'src/composables/ux/prefetch.ts',
  ]
  const loose = []
  for (const f of files) {
    const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n')
    lines.forEach((l, i) => {
      if (!/(transition|animation)\s*[:=]|style\.transition/.test(l) && !/^\s+(transform|opacity|filter)\s+\d/.test(l)) return
      // O brilho do esqueleto é o único laço (vem de antes e respeita movimento reduzido).
      if (/shimmer 1\.4s/.test(l)) return
      if (/\b\d+(\.\d+)?m?s\b/.test(l.replace(/var\([^)]*\)/g, '')) || /cubic-bezier\(/.test(l)) loose.push(`${f}:${i + 1}`)
    })
  }
  check('movimento: nenhuma duração ou curva solta na infraestrutura', loose.length === 0, loose.join(' '))
}

function checkBundle() {
  const dist = process.env.DIST
  if (!dist) return
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  const entry = /<script type="module" crossorigin src="\/(assets\/index-[^"]+\.js)"/.exec(html)?.[1]
  const kb = entry ? fs.statSync(path.join(dist, entry)).size / 1024 : NaN
  const base = Number(process.env.BASE_ENTRY_KB ?? 1203.2)
  check(`pacote: entrada ${kb.toFixed(1)} KB <= 75% de ${base} KB`, kb <= base * 0.75)
}

;(async () => {
  const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
  await db.connect()
  await require('./modes-seen.cjs').markModesSeen(db)
  const company = (await db.query(`SELECT id FROM "Company" WHERE name='PetJourney'`)).rows[0].id
  const nicolas = (await db.query(`SELECT id FROM "User" WHERE email='nicolas@nevo.test'`)).rows[0].id
  // Financeiro com dado de verdade: Nicolas responsável pelo financeiro da PetJourney.
  await db.query(
    `INSERT INTO "FinanceMember" ("companyId","userId",role,"updatedAt") VALUES ($1,$2,'MANAGER',now())
     ON CONFLICT ("companyId","userId") DO UPDATE SET role='MANAGER'`,
    [company, nicolas],
  )
  // Mês corrente da PetJourney e uma tarefa aberta do Nicolas nele.
  const now = new Date()
  const task = (
    await db.query(
      `SELECT a.id, a.title, a.status, a.position, a."updatedAt", a."monthId" FROM "Activity" a
       JOIN "ActivityResponsible" r ON r."activityId"=a.id
       JOIN "Month" m ON m.id=a."monthId" JOIN "Quarter" q ON q.id=m."quarterId"
       WHERE r."userId"=$1 AND q."companyId"=$2 AND a."parentId" IS NULL AND a.status='TODO'
       ORDER BY (m.number=$3) DESC, a.id LIMIT 1`,
      [nicolas, company, now.getMonth() + 1],
    )
  ).rows[0]
  if (!task) throw new Error('harness sem tarefa aberta do Nicolas na PetJourney')
  const monthTasks = (await db.query(`SELECT id, status, position, "updatedAt" FROM "Activity" WHERE "monthId"=$1`, [task.monthId])).rows
  const restore = async () => {
    for (const r of monthTasks) {
      await db.query(`UPDATE "Activity" SET status=$2, position=$3, "updatedAt"=$4 WHERE id=$1`, [r.id, r.status, r.position, r.updatedAt])
    }
    await db.query(`DELETE FROM "Comment" WHERE body LIKE 'ux-medida %' OR body LIKE 'ux-teste %'`)
  }
  const token = await tokenFor('nicolas@nevo.test')
  const env = { company, nicolas, token, month: task.monthId, task }
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    if (want('movimento')) checkMotion()
    if (want('pacote')) checkBundle()
    if (want('pwa')) await checkPwa(browser, env)
    if (want('prefetch')) await checkPrefetch(browser, env)
    if (want('esqueleto')) await checkSkeleton(browser, env)
    if (want('toast')) await checkToast(browser, env)
    if (want('folha')) await checkSheet(browser, env)
    if (want('medir')) {
      const m = await measureRoutes(browser, env)
      // X4: voltar para uma tela já vista não mostra esqueleto (Vue Query quente).
      for (const [k, v] of Object.entries(m.routes)) {
        if (/Detalhe da tarefa/.test(k)) continue // a página da tarefa é de outro território (ver relatório)
        check(`revisita sem esqueleto: ${k}`, v.backSkeleton === 0, `${v.backSkeleton}/${REPS}`)
      }
    }
    if (want('acoes')) {
      const a = await measureActions(browser, env, db)
      check('ações: mover com a API atrasada 2 s responde em < 150 ms', a.moverMs < 150, `${a.moverMs} ms`)
      check('ações: concluir com a API atrasada 2 s responde em < 150 ms', a.concluirMs < 150, `${a.concluirMs} ms`)
      console.log(`AVISO comentar com a API atrasada 2 s: ${a.comentarMs} ms (território COMENTARIOS; meta < 100 ms com useOptimisticMutation)`)
    }
  } catch (e) {
    check('roteiro sem exceção', false, String(e.stack ?? e).slice(0, 400))
  } finally {
    await browser.close().catch(() => {})
    await restore().catch((e) => console.log('restauração falhou', e.message))
    await db.end()
  }
  const bad = results.filter((r) => !r.ok)
  console.log(`\n${results.length - bad.length}/${results.length} verificações OK`)
  process.exitCode = bad.length ? 1 : 0
})()
