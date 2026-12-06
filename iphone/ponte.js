/* AutoFluxo Web — "ponte" do navegador para o modo local (pwa/local.js).
 * Na app Android a ponte window.AF é nativa; aqui guarda tudo no armazenamento do próprio navegador (localStorage),
 * por isso os dados ficam só neste iPhone. Não há Sheet: enfileirar não faz nada; a cópia é o ficheiro de cópia/CSV.
 * Uma app adicionada ao ecrã principal tem o seu próprio armazenamento (não é o do Safari) e não é limpa sozinha;
 * mesmo assim pede-se armazenamento persistente. */
const Ponte = (() => {
  const P = 'autofluxo_';
  let mem = {}; // recurso se o localStorage falhar (modo privado)
  const ler = k => { try { return localStorage.getItem(P + k); } catch (e) { return mem[k] ?? null; } };
  const escrever = (k, v) => { try { localStorage.setItem(P + k, v); } catch (e) { mem[k] = v; } };
  const json = (k, d) => { try { const v = ler(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };

  const af = {
    carregar: () => ler('dados'),
    guardar: j => escrever('dados', j),
    smsPendentes: () => '[]',
    smsConsumidos: () => {},
    enfileirar: () => {},
  };

  /** Definições da interface e da licença (tudo neste navegador). */
  const cfg = {
    get: () => json('cfg', {}),
    set(o) { escrever('cfg', JSON.stringify(Object.assign(json('cfg', {}), o))); },
  };

  /** ID e relógio protegido (o maior instante já visto, para não se voltar a ter teste atrasando a hora). */
  function licenca(novoId, agora) {
    const c = cfg.get();
    const t = agora || Date.now();
    const mudou = {};
    if (!c.id) mudou.id = novoId();
    if (!c.inicioTeste) mudou.inicioTeste = t;
    if (!c.vistoMax || t > c.vistoMax) mudou.vistoMax = t;
    if (Object.keys(mudou).length) cfg.set(mudou);
    const f = cfg.get();
    return { id: f.id, inicioTeste: f.inicioTeste, visto: f.vistoMax, codigo: f.codigo || '' };
  }

  async function persistir() {
    try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {}
    return false;
  }

  /** Apagar tudo (Definições → Apagar dados deste telemóvel). O ID e a licença ficam. */
  function apagarDados() { escrever('dados', ''); }

  /** Cópia de antes de "Repor dados" (só a última; para Desfazer/Recuperar). */
  const copiaRepor = { get: () => ler('copia_repor') || '', set: j => escrever('copia_repor', j) };

  return { af, cfg, licenca, persistir, apagarDados, copiaRepor, _ler: ler };
})();
if (typeof window !== 'undefined' && !window.AF) window.AF = Ponte.af;
if (typeof module !== 'undefined') module.exports = Ponte;
