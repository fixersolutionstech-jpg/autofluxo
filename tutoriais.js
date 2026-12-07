/* AutoFluxo — tutoriais em vídeo (YouTube). Lista única para o site, o guia do iPhone e a AutoFluxo Web.
   Para publicar um vídeo: pôr o link em `url` (https://youtu.be/…). Sem nenhum link, a secção fica escondida.
   A app Android tem a mesma lista em Config.kt (TUTORIAIS). */
(function () {
  var TUTORIAIS = [
    { titulo: 'O que é o AutoFluxo', dur: '30 s', url: '' },
    { titulo: 'Instalar no Android (sem medo do aviso)', dur: '1 min', url: '' },
    { titulo: 'Activar o arranque automático (Xiaomi, Huawei, Samsung)', dur: '1 min', url: '' },
    { titulo: 'Aprovar, corrigir e desfazer um movimento', dur: '1 min', url: '' },
    { titulo: 'Automatizador: criar regras', dur: '1 min', url: '' },
    { titulo: 'Saldo do SMS e saldo inicial', dur: '1 min', url: '' },
    { titulo: 'Pagar e activar o código', dur: '1 min', url: '' },
    { titulo: 'iPhone: Atalhos + AutoFluxo Web', dur: '8 min', url: 'https://youtu.be/5DIvR9e7chE' },
    { titulo: 'Afiliados: ganhar 20%', dur: '45 s', url: '' }
  ];
  window.AF_TUTORIAIS = TUTORIAIS;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function montar() {
    var caixa = document.getElementById('tutoriais');
    if (!caixa) return;
    var com = TUTORIAIS.filter(function (t) { return /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(t.url); });
    var bloco = document.getElementById('bloco-tutoriais') || caixa;
    if (!com.length) { bloco.style.display = 'none'; return; }
    bloco.style.display = '';
    caixa.innerHTML = com.map(function (t) {
      return '<a class="tutorial" href="' + esc(t.url) + '" target="_blank" rel="noopener">' +
        '<span class="tut-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>' +
        '<span><strong>' + esc(t.titulo) + '</strong><small>' + esc(t.dur) + ' · YouTube</small></span></a>';
    }).join('');
    caixa.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a.tutorial');
      if (a && window.AFContar) window.AFContar('tutorial');
    });
  }
  var css = '.tutorial{display:flex;align-items:center;gap:12px;padding:10px 0;color:inherit;text-decoration:none;border-bottom:1px solid rgba(127,127,127,.18)}' +
    '.tutorial:last-child{border:0}.tutorial small{display:block;opacity:.7;font-size:13px}' +
    '.tut-play{flex:none;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:#e62117;color:#fff}';
  var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
