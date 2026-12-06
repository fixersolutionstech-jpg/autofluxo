/* AutoFluxo — botão flutuante de contacto (WhatsApp + Ligar) e contador de visitas sem cookies.
   Incluído em todas as páginas do site e no guia do iPhone. Não depende de mais nada.
   Contador: GoatCounter (grátis, sem cookies). Enquanto CONTADOR estiver vazio, nada é enviado. */
(function () {
  var WHATSAPP = '258843984003';
  var TELEFONE = '+258843984003';
  var CONTADOR = 'https://autofluxo.goatcounter.com/count'; // conta GoatCounter criada a 2026-12-06 (painel: autofluxo.goatcounter.com)

  var pagina = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  var ref = '';
  try {
    ref = (new URLSearchParams(location.search).get('ref') || localStorage.getItem('af_ref') || '')
      .toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  } catch (e) {}

  /* ---------- contador ---------- */
  function contar(evento) {
    if (!CONTADOR || !/^https?:$/.test(location.protocol) || /^(localhost|127\.)/.test(location.hostname)) return; // só no site publicado
    var p = evento ? 'evento/' + evento : location.pathname;
    var q = '?p=' + encodeURIComponent(p) + (evento ? '&e=true' : '') +
      '&r=' + encodeURIComponent(evento ? '' : document.referrer) +
      (evento ? '' : '&t=' + encodeURIComponent(document.title)) + (ref ? '&q=' + encodeURIComponent('?ref=' + ref) : '') +
      '&s=' + encodeURIComponent(screen.width + ',' + screen.height + ',' + (window.devicePixelRatio || 1)) +
      '&b=0&rnd=' + Math.random().toString(36).slice(2);
    try { if (navigator.sendBeacon) { navigator.sendBeacon(CONTADOR + q); return; } } catch (e) {}
    new Image().src = CONTADOR + q;
  }
  window.AFContar = contar;
  contar('');

  // Cliques com significado: download do APK, abrir a versão iPhone, WhatsApp de pagamento.
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a,button');
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (/AutoFluxo\.apk/i.test(h)) contar('download-android');
    else if (/iphone\//.test(h)) contar('abrir-iphone');
    else if (a.id === 'btn-paguei') contar('whatsapp-pagamento');
  }, true);
  var v = document.querySelector('video');
  if (v) v.addEventListener('play', function () { contar('video'); }, { once: true });

  /* ---------- botão flutuante ---------- */
  var css = '' +
    '.afc{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:9999;display:flex;flex-direction:column;align-items:flex-end;gap:10px;font:15px/1.3 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif}' +
    '.afc-bt{width:58px;height:58px;border-radius:50%;border:0;background:#0b7d66;color:#fff;box-shadow:0 6px 20px rgba(4,32,28,.35);display:grid;place-items:center;cursor:pointer;transition:transform .2s}' +
    '.afc-bt:hover{transform:scale(1.06)}.afc-bt svg{width:28px;height:28px}' +
    '.afc-op{display:flex;align-items:center;gap:10px;padding:10px 16px 10px 12px;border-radius:999px;background:#fff;color:#073b33;text-decoration:none;box-shadow:0 4px 16px rgba(4,32,28,.25);opacity:0;transform:translateY(8px);pointer-events:none;transition:opacity .2s,transform .2s}' +
    '.afc-op svg{width:22px;height:22px;flex:none}.afc-op small{display:block;color:#3a665d;font-size:12px}' +
    '.afc.aberto .afc-op{opacity:1;transform:none;pointer-events:auto}' +
    '.afc-wa svg{color:#128c4a}.afc-tel svg{color:#0b7d66}' +
    '@media (prefers-color-scheme:dark){.afc-bt{background:#5eead4;color:#022c22}.afc-op{background:#0a2e28;color:#eafaf5}.afc-op small{color:#a6d8cc}}' +
    '@media (prefers-reduced-motion:reduce){.afc-bt,.afc-op{transition:none}}' +
    '@media print{.afc{display:none}}';
  var ic = function (d) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  };
  var IC_CONVERSA = ic('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>');
  var IC_TELEFONE = ic('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>');
  var IC_FECHAR = ic('<path d="M6 6l12 12M18 6L6 18"/>');

  function montar() {
    if (document.querySelector('.afc')) return;
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    var texto = 'AUTOFLUXO' + (ref ? ' ' + ref : '') + '\nOlá! Vim pela página (' + pagina + ') e tenho uma dúvida.';
    var caixa = document.createElement('div');
    caixa.className = 'afc';
    caixa.innerHTML =
      '<a class="afc-op afc-wa" href="https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(texto) + '" target="_blank" rel="noopener">' +
        IC_CONVERSA + '<span><strong>WhatsApp</strong><small>Resposta no mesmo dia</small></span></a>' +
      '<a class="afc-op afc-tel" href="tel:' + TELEFONE + '">' +
        IC_TELEFONE + '<span><strong>Ligar</strong><small>+258 84 398 4003</small></span></a>' +
      '<button class="afc-bt" type="button" aria-expanded="false" aria-label="Falar connosco">' + IC_CONVERSA + '</button>';
    document.body.appendChild(caixa);
    var bt = caixa.querySelector('.afc-bt');
    bt.addEventListener('click', function () {
      var aberto = caixa.classList.toggle('aberto');
      bt.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      bt.innerHTML = aberto ? IC_FECHAR : IC_CONVERSA;
      if (aberto) contar('contacto-abrir');
    });
    caixa.querySelector('.afc-wa').addEventListener('click', function () { contar('contacto-whatsapp'); });
    caixa.querySelector('.afc-tel').addEventListener('click', function () { contar('contacto-ligar'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && caixa.classList.contains('aberto')) bt.click(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
