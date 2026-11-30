/* AutoFluxo — partilha do vídeo e do link (usado na página de compra e na de afiliados).
   O código do afiliado fica guardado neste telemóvel (localStorage 'af_meu') quando se inscreve. */
var Partilha = (function () {
  var VIDEO = 'video/autofluxo_promo.mp4';
  var base = location.href.replace(/[?#].*$/, '').replace(/(index|afiliados)\.html$/, '');

  function meuCodigo() {
    try { var d = JSON.parse(localStorage.getItem('af_meu') || 'null'); return d && d.cod ? d.cod : ''; }
    catch (e) { return ''; }
  }
  function meuLink() { var c = meuCodigo(); return c ? base + '?ref=' + c : base; }
  function texto() {
    return 'Uso o AutoFluxo: organiza o dinheiro a partir dos SMS do M-Pesa, e-Mola e banco. ' +
           'Android e iPhone, 14 dias grátis, Fundador 500 MT por um ano (só 100 vagas). Vê aqui: ' + meuLink();
  }
  function porWhatsApp() { location.href = 'https://wa.me/?text=' + encodeURIComponent(texto()); }

  function link() {
    if (navigator.share) navigator.share({ title: 'AutoFluxo', text: texto() }).catch(function () {});
    else porWhatsApp();
  }

  // Partilha o ficheiro do vídeo com o texto e o link (Android: WhatsApp, estado, Facebook…).
  // Se o telemóvel não deixar partilhar ficheiros, partilha só o texto com o link.
  function video(botao) {
    var original = botao ? botao.textContent : '';
    if (botao) botao.textContent = 'A preparar o vídeo…';
    var repor = function () { if (botao) botao.textContent = original; };
    fetch(VIDEO).then(function (r) {
      if (!r.ok) throw new Error('sem vídeo');
      return r.blob();
    }).then(function (b) {
      var f = new File([b], 'AutoFluxo.mp4', { type: 'video/mp4' });
      repor();
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        return navigator.share({ files: [f], title: 'AutoFluxo', text: texto() }).catch(function () {});
      }
      // Sem partilha de ficheiros: descarrega o vídeo e abre a partilha do link.
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 'AutoFluxo.mp4';
      document.body.appendChild(a); a.click(); a.remove();
      alert('O vídeo foi descarregado. Publica-o no teu estado e junta o teu link.');
      link();
    }).catch(function () { repor(); link(); });
  }

  return { meuCodigo: meuCodigo, meuLink: meuLink, link: link, video: video };
})();
