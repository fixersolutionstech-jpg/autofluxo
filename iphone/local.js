/* AutoFluxo — modo local (app Android).
 * Faz no telemóvel o que o Apps Script faz no modo servidor: a PWA chama api({acao, ...}) e, quando existe a ponte
 * `window.AF` (WebView da app), a chamada é resolvida aqui, sobre dados guardados no telemóvel.
 * Usa o mesmo núcleo do backend (parser.js e calculos.js, gerados de gas/Parser.gs e gas/Calculos.gs).
 * Só os movimentos APROVADOS seguem para a Sheet (cópia de segurança), pela fila de saída nativa. */

let _diaForcado = null; // dia do SMS (quando é tratado mais tarde do que chegou)
function hoje_() { return _diaForcado || new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Maputo' }); }

const Local = (() => {
  let st = null;
  const agora = () => new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Maputo' }).replace(' ', 'T');
  const CONTAS_PADRAO = () => ({ Caixa: 0, 'M-Pesa': 0, 'e-Mola': 0, Banco: 0 });

  function estado() {
    if (st) return st;
    try { st = JSON.parse(AF.carregar() || 'null'); } catch (e) { st = null; }
    if (!st || !Array.isArray(st.movs)) st = { v: 1, movs: [], contas: CONTAS_PADRAO() };
    if (!st.contas) st.contas = CONTAS_PADRAO();
    return st;
  }
  function gravar() { AF.guardar(JSON.stringify(st)); }
  const achar = id => estado().movs.find(m => m.id === String(id));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /** Só o necessário vai para a Sheet: nunca o texto do SMS. */
  function paraSheet(m) {
    return { acao: 'registar', mov: { id: m.id, data: m.data, tipo: m.tipo, valor: m.valor, conta: m.conta,
      conta_destino: m.conta_destino, categoria: m.categoria, descricao: m.descricao } };
  }
  function enfileirar(corpo) { try { AF.enfileirar(JSON.stringify(corpo)); } catch (e) { /* sem ponte: ignora */ } }

  function registar(m, origem, estadoMov) {
    const id = String(m.id || uid());
    if (achar(id)) return { ok: true, id, duplicado: true }; // idempotente
    const t = agora();
    const novo = { id, data: m.data || hoje_(), tipo: m.tipo || 'saida', valor: Number(m.valor) || 0,
      conta: m.conta || 'Caixa', conta_destino: m.conta_destino || '', categoria: m.categoria || 'Outros',
      descricao: m.descricao || '', origem, estado: estadoMov, sms: m.sms || '', criado_em: t, actualizado_em: t };
    estado().movs.push(novo);
    gravar();
    if (estadoMov === 'aprovado') enfileirar(paraSheet(novo));
    return { ok: true, id };
  }

  function actualizar(id, m, estadoMov) {
    const r = achar(id);
    if (!r) return { ok: false, erro: 'movimento não encontrado' };
    ['data', 'tipo', 'valor', 'conta', 'conta_destino', 'categoria', 'descricao'].forEach(k => {
      if (m[k] !== undefined && m[k] !== null) r[k] = k === 'valor' ? Number(m[k]) || 0 : m[k];
    });
    r.estado = estadoMov;
    r.actualizado_em = agora();
    gravar();
    if (estadoMov === 'aprovado') enfileirar(paraSheet(r));
    return { ok: true, id: r.id };
  }

  function sms(texto, remetente, ts) {
    const dia = ts ? new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Africa/Maputo' }) : null;
    _diaForcado = dia;
    try {
      const p = planoSms_(estado().movs, texto, remetente);
      if (p.ignorado) return { ok: true, ignorado: true, id: p.id, resumo: p.resumo };
      const regs = p.registar.map(m => registar(m, 'sms', 'pendente'));
      if (p.confirma) return { ok: true, id: p.id, resumo: p.resumo };
      const r = regs[0];
      r.resumo = p.resumo;
      if (p.taxa > 0 && !r.duplicado) r.taxa = p.taxa;
      return r;
    } finally { _diaForcado = null; }
  }

  function listar() {
    const s = estado(), rows = s.movs;
    const recentes = rows.filter(r => r.estado === 'aprovado')
      .sort((a, b) => (b.data + b.criado_em).localeCompare(a.data + a.criado_em)).slice(0, 40);
    return { ok: true, pendentes: rows.filter(r => r.estado === 'pendente'), saldos: saldosDe_(s.contas, rows), saldos_em: agora(), recentes };
  }

  /** Saldos iniciais: "Caixa=100, M-Pesa=50". Também seguem para a Sheet (restauro). */
  function definirContas(obj) {
    const c = {};
    Object.keys(obj || {}).forEach(k => { if (String(k).trim()) c[String(k).trim()] = Number(obj[k]) || 0; });
    estado().contas = Object.keys(c).length ? c : CONTAS_PADRAO();
    gravar();
    enfileirar({ acao: 'contas', contas: estado().contas });
    return { ok: true };
  }

  /** Junta o que veio da Sheet (acção exportar) sem tocar no que já existe. */
  function restaurar(j) {
    if (!j || !j.ok) return { ok: false, erro: (j && j.erro) || 'sem resposta' };
    const s = estado();
    let n = 0;
    (j.movimentos || []).forEach(m => {
      if (achar(m.id)) return;
      s.movs.push(Object.assign({ conta_destino: '', descricao: '', sms: '', origem: 'restaurado' }, m,
        { id: String(m.id), valor: Number(m.valor) || 0, estado: 'aprovado' }));
      n++;
    });
    const vazias = Object.keys(s.contas).every(k => !s.contas[k]);
    if (vazias && j.contas && Object.keys(j.contas).length) s.contas = j.contas;
    gravar();
    return { ok: true, restaurados: n };
  }

  /** Trata os SMS que a casca nativa guardou enquanto a app estava fechada. */
  function ingerir() {
    let lista = [];
    try { lista = JSON.parse(AF.smsPendentes() || '[]'); } catch (e) { return 0; }
    if (!lista.length) return 0;
    lista.forEach(x => sms(x.texto, x.remetente, x.ts));
    AF.smsConsumidos(JSON.stringify(lista.map(x => x.id))); // só depois de gravados: reprocessar é inofensivo (ids)
    return lista.length;
  }

  function handle(b) {
    switch (b.acao) {
      case 'ping': return { ok: true, servico: 'autofluxo-local' };
      case 'listar': return listar();
      case 'resumo': return Object.assign({ ok: true }, resumoMes_(estado().movs, /^\d{4}-\d{2}$/.test(b.mes) ? b.mes : hoje_().slice(0, 7)));
      case 'registar': return registar(b.mov || {}, 'manual', 'aprovado');
      case 'aprovar': return actualizar(b.id, b.mov || {}, 'aprovado');
      case 'rejeitar': return actualizar(b.id, {}, 'rejeitado');
      case 'sms': return sms(b.texto || '', b.remetente || '', b.ts);
      default: return { ok: false, erro: 'acção desconhecida' };
    }
  }

  return { handle, ingerir, definirContas, restaurar, contas: () => estado().contas, _reset: () => { st = null; } };
})();
if (typeof module !== 'undefined') module.exports = Local;
