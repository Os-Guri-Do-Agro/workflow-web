/*!
 * Strings com acento vão escapadas (á): o script roda na página de fora,
 * que pode não ser UTF-8.
 *
 * Agenda do Nevo para sites (spec central/03, C10). JS puro, sem dependência.
 *
 * Inline (a agenda dentro da página, crescendo com o conteúdo):
 *   <div class="nevo-agenda" data-url="https://SEU-NEVO/agendar/voce/30min"></div>
 *   <script src="https://SEU-NEVO/embed/nevo-agenda.js" async></script>
 *
 * Popup (botão ou link que abre a agenda por cima da página):
 *   <a href="https://SEU-NEVO/agendar/voce" data-nevo-agenda="https://SEU-NEVO/agendar/voce">Agendar</a>
 *
 * Opcional: data-theme="light|dark" em qualquer um dos dois.
 * API: window.NevoAgenda.open(url, { theme }), .close(), .init(raiz)
 * Evento na página: window.addEventListener('nevo-agenda:booked', e => e.detail)
 *
 * Segurança: só abre endereços /agendar/ do mesmo Nevo de onde o script veio,
 * e só ouve mensagens do iframe que ele mesmo criou.
 */
;(function () {
  'use strict'
  if (window.NevoAgenda) return

  var script = document.currentScript
  var ORIGIN = (function () {
    try {
      return new URL(script && script.src ? script.src : window.location.href).origin
    } catch (e) {
      return window.location.origin
    }
  })()

  // 'Agendar um horario' com o a agudo montado por codigo: o script roda na
  // pagina de fora, que pode nao ser UTF-8 (o acento sairia quebrado).
  var TITLE = 'Agendar um hor' + String.fromCharCode(225) + 'rio'
  var STYLE_ID = 'nevo-agenda-style'
  var CSS = [
    '.nevo-agenda-frame{display:block;width:100%;min-width:300px;border:0;background:transparent;color-scheme:normal}',
    '.nevo-agenda-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:rgba(12,14,18,.62)}',
    '.nevo-agenda-panel{position:relative;width:100%;max-width:1080px;height:min(860px,100%);border-radius:14px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,.35)}',
    '.nevo-agenda-panel iframe{display:block;width:100%;height:100%;border:0}',
    '.nevo-agenda-close{position:absolute;top:10px;right:10px;z-index:1;display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:0;border-radius:50%;background:rgba(20,22,26,.72);color:white;font:600 20px/1 system-ui,sans-serif;cursor:pointer}',
    '.nevo-agenda-close:hover{background:rgba(20,22,26,.9)}',
    '.nevo-agenda-close:focus-visible{outline:2px solid white;outline-offset:2px}',
    '.nevo-agenda-trap{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    '@media (max-width:640px){.nevo-agenda-overlay{padding:0}.nevo-agenda-panel{height:100%;max-width:none;border-radius:0}}',
  ].join('')

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return
    var style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = CSS
    document.head.appendChild(style)
  }

  /** Só /agendar/ do mesmo Nevo. Devolve a URL com embed e tema, ou null. */
  function agendaUrl(raw, mode, theme) {
    try {
      var url = new URL(raw, ORIGIN)
      if (url.origin !== ORIGIN || url.pathname.indexOf('/agendar/') !== 0) return null
      url.searchParams.set('embed', mode)
      if (theme === 'light' || theme === 'dark') url.searchParams.set('theme', theme)
      return url.toString()
    } catch (e) {
      return null
    }
  }

  // ─── Mensagens dos iframes ─────────────────────────────────────────────────
  var frames = [] // { frame, inline }
  var overlay = null
  var lastFocus = null

  function frameOf(source) {
    for (var i = 0; i < frames.length; i++) if (frames[i].frame.contentWindow === source) return frames[i]
    return null
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== ORIGIN) return
    var entry = frameOf(event.source)
    var data = event.data
    if (!entry || !data || typeof data.type !== 'string') return
    if (data.type === 'nevo-agenda:height' && entry.inline && typeof data.height === 'number') {
      entry.frame.style.height = Math.max(320, Math.min(4000, Math.ceil(data.height))) + 'px'
    } else if (data.type === 'nevo-agenda:booked') {
      try {
        window.dispatchEvent(
          new CustomEvent('nevo-agenda:booked', {
            detail: { start: data.start, end: data.end, eventType: data.eventType },
          }),
        )
      } catch (e) {
        /* navegador sem CustomEvent: segue */
      }
    } else if (data.type === 'nevo-agenda:redirect') {
      // Só o aviso: a URL (que pode levar nome e e-mail) não vem mais na
      // mensagem; quem leva a janela é a própria agenda ou o botão Continuar.
      try {
        window.dispatchEvent(new CustomEvent('nevo-agenda:redirect'))
      } catch (e) {
        /* navegador sem CustomEvent: segue */
      }
    } else if (data.type === 'nevo-agenda:close' && !entry.inline) {
      close()
    }
  })

  // ─── Inline ────────────────────────────────────────────────────────────────
  function mountInline(el) {
    if (el.getAttribute('data-nevo-ready') === '1') return
    var url = agendaUrl(el.getAttribute('data-url') || '', '1', el.getAttribute('data-theme'))
    if (!url) return
    injectStyle()
    var frame = document.createElement('iframe')
    frame.className = 'nevo-agenda-frame'
    frame.src = url
    frame.title = TITLE
    frame.loading = 'lazy'
    frame.style.height = (parseInt(el.getAttribute('data-height') || '', 10) || 720) + 'px'
    el.setAttribute('data-nevo-ready', '1')
    el.appendChild(frame)
    frames.push({ frame: frame, inline: true })
  }

  function init(root) {
    var scope = root && root.querySelectorAll ? root : document
    var list = scope.querySelectorAll('.nevo-agenda[data-url]')
    for (var i = 0; i < list.length; i++) mountInline(list[i])
  }

  // ─── Popup ─────────────────────────────────────────────────────────────────
  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  function open(raw, options) {
    var theme = options && options.theme
    var url = agendaUrl(raw, 'popup', theme)
    if (!url) return false
    close()
    injectStyle()
    lastFocus = document.activeElement

    overlay = document.createElement('div')
    overlay.className = 'nevo-agenda-overlay'
    overlay.setAttribute('role', 'dialog')
    overlay.setAttribute('aria-modal', 'true')
    overlay.setAttribute('aria-label', TITLE)

    var panel = document.createElement('div')
    panel.className = 'nevo-agenda-panel'

    var close_ = document.createElement('button')
    close_.type = 'button'
    close_.className = 'nevo-agenda-close'
    close_.setAttribute('aria-label', 'Fechar')
    close_.textContent = String.fromCharCode(215) // sinal de multiplicação (o "x" de fechar)
    close_.addEventListener('click', close)

    var frame = document.createElement('iframe')
    frame.src = url
    frame.title = TITLE

    // Foco preso: Tab depois do iframe volta para o fechar; antes do fechar, vai ao iframe.
    var before = document.createElement('span')
    before.className = 'nevo-agenda-trap'
    before.tabIndex = 0
    before.addEventListener('focus', function () {
      frame.focus()
    })
    var after = document.createElement('span')
    after.className = 'nevo-agenda-trap'
    after.tabIndex = 0
    after.addEventListener('focus', function () {
      close_.focus()
    })

    panel.appendChild(before)
    panel.appendChild(close_)
    panel.appendChild(frame)
    panel.appendChild(after)
    overlay.appendChild(panel)
    overlay.addEventListener('mousedown', function (event) {
      if (event.target === overlay) close()
    })

    document.body.appendChild(overlay)
    document.documentElement.setAttribute('data-nevo-agenda-open', '1')
    overlay.setAttribute('data-prev-overflow', document.documentElement.style.overflow || '')
    document.documentElement.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey, true)
    frames.push({ frame: frame, inline: false })
    close_.focus()
    return true
  }

  function close() {
    if (!overlay) return
    var prev = overlay.getAttribute('data-prev-overflow') || ''
    frames = frames.filter(function (entry) {
      return entry.inline
    })
    overlay.parentNode && overlay.parentNode.removeChild(overlay)
    overlay = null
    document.documentElement.style.overflow = prev
    document.documentElement.removeAttribute('data-nevo-agenda-open')
    document.removeEventListener('keydown', onKey, true)
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus()
    lastFocus = null
  }

  document.addEventListener('click', function (event) {
    var target = event.target
    var el = target && target.closest ? target.closest('[data-nevo-agenda]') : null
    if (!el) return
    var url = el.getAttribute('data-nevo-agenda') || el.getAttribute('href') || ''
    if (open(url, { theme: el.getAttribute('data-theme') })) event.preventDefault()
  })

  window.NevoAgenda = { open: open, close: close, init: init, origin: ORIGIN }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init() })
  else init()
})()
