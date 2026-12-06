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
    if (!Array.isArray(st.regrasAuto)) st.regrasAuto = [];
    if (st.autoAprovar === undefined) st.autoAprovar = true;
    return st;
  }
  function gravar() { AF.guardar(JSON.stringify(st)); }
  const achar = id => estado().movs.find(m => m.id === String(id));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const AUTO = 'auto', DESFEITO = 'desfeito';
  /** Licença: sem ela os SMS entram, mas nada é aprovado sozinho (a interface troca esta função). */
  let podeAprovar = () => true;

  /** Só o necessário vai para a Sheet: nunca o texto do SMS. */
  function paraSheet(m, jaNaSheet) {
    return { acao: jaNaSheet ? 'aprovar' : 'registar', id: m.id, mov: { id: m.id, data: m.data, tipo: m.tipo, valor: m.valor, conta: m.conta,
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
    if (estadoMov === 'aprovado') enfileirar(paraSheet(r, r.origem === DESFEITO));
    return { ok: true, id: r.id };
  }

  /* ---------- Automatizador: regras SE/ENTÃO do utilizador (igual a nucleo/Automatizador.kt) ---------- */
  const normal = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function validarRegra(r) {
    if (!r || !String(r.nome || '').trim()) return 'Dá um nome à regra';
    if (!(Number(r.max) > 0)) return 'Indica o valor máximo (acima dele a app pergunta sempre)';
    if (Number(r.min) < 0 || Number(r.min) > Number(r.max)) return 'O valor mínimo tem de ser menor que o máximo';
    if (r.tipo && !['entrada', 'saida', 'transferencia'].includes(r.tipo)) return 'Tipo inválido';
    if (!r.conta && !String(r.contem || '').trim()) return 'Escolhe uma conta ou o texto que o SMS tem de conter';
    return null;
  }
  function encaixa(r, m) {
    if (r.activa === false || validarRegra(r)) return false;
    if (r.conta && String(r.conta).toLowerCase() !== String(m.conta).toLowerCase()) return false;
    if (r.tipo && r.tipo !== m.tipo) return false;
    if (m.valor < (Number(r.min) || 0) || m.valor > Number(r.max)) return false;
    if (String(r.contem || '').trim() && !normal(m.sms + ' ' + m.descricao).includes(normal(r.contem))) return false;
    return true;
  }
  function regraPara(m) {
    const s = estado();
    if (!s.autoAprovar || m.estado !== 'pendente' || !m.sms || !(m.valor > 0)) return null;
    if (!m.descricao || m.descricao === 'SMS por classificar') return null; // não reconhecido: nunca automático
    return s.regrasAuto.find(r => encaixa(r, m)) || null;
  }
  function autoAprovar(id) {
    if (!podeAprovar()) return false;
    const m = achar(id); if (!m) return false;
    const r = regraPara(m); if (!r) return false;
    if (m.tipo === 'transferencia') { if (r.destino) m.conta_destino = r.destino; m.categoria = ''; }
    else if (r.categoria) m.categoria = r.categoria;
    const jaNaSheet = m.origem === DESFEITO;
    m.estado = 'aprovado'; m.origem = AUTO; m.actualizado_em = agora();
    gravar(); enfileirar(paraSheet(m, jaNaSheet));
    return true;
  }
  function guardarRegra(r) {
    const e = validarRegra(r); if (e) return { ok: false, erro: e };
    const s = estado();
    const nova = Object.assign({ conta: '', tipo: '', contem: '', min: 0, categoria: '', destino: '', activa: true }, r,
      { id: r.id || uid(), nome: String(r.nome).trim(), min: Number(r.min) || 0, max: Number(r.max) });
    const i = s.regrasAuto.findIndex(x => x.id === nova.id);
    if (i >= 0) s.regrasAuto[i] = nova;
    else { if (s.regrasAuto.length >= 50) return { ok: false, erro: 'Máximo de 50 regras' }; s.regrasAuto.push(nova); }
    gravar();
    return { ok: true, id: nova.id };
  }
  const aplicarAosPendentes = () => estado().movs.filter(m => m.estado === 'pendente').map(m => m.id).filter(autoAprovar).length;

  /* ---------- desfazer / refazer ---------- */
  function desfazer(id) {
    const m = achar(id);
    if (!m) return { ok: false, erro: 'movimento não encontrado' };
    if (m.estado !== 'aprovado') return { ok: false, erro: 'só se desfaz o que está aprovado' };
    const antes = Object.assign({}, m);
    const removido = !m.sms;
    if (removido) estado().movs.splice(estado().movs.indexOf(m), 1);
    else { m.estado = 'pendente'; m.origem = DESFEITO; m.actualizado_em = agora(); }
    gravar();
    enfileirar({ acao: 'rejeitar', id: m.id });
    return { ok: true, id: m.id, desfeito: { antes, removido } };
  }
  function refazer(d) {
    if (!d || !d.antes) return { ok: false, erro: 'nada para refazer' };
    let m = achar(d.antes.id);
    if (d.removido) {
      if (m) return { ok: false, erro: 'já existe' };
      m = Object.assign({}, d.antes); estado().movs.push(m);
    } else {
      if (!m || m.estado !== 'pendente') return { ok: false, erro: 'já foi tratado' };
      ['tipo', 'valor', 'conta', 'conta_destino', 'categoria', 'descricao', 'data', 'origem'].forEach(k => { m[k] = d.antes[k]; });
      m.estado = 'aprovado';
    }
    m.actualizado_em = agora();
    gravar(); enfileirar(paraSheet(m, true));
    return { ok: true, id: m.id };
  }

  /* ---------- repor dados (a licença não está aqui; devolve a cópia de antes) ---------- */
  function repor(tudo) {
    const copia = JSON.stringify(estado());
    if (tudo) st = { v: 1, movs: [], contas: CONTAS_PADRAO(), regrasAuto: [], autoAprovar: true };
    else st.movs = [];
    gravar();
    return { ok: true, copia };
  }
  function voltarCopia(json) {
    let j = null;
    try { j = JSON.parse(json); } catch (e) { j = null; }
    if (!j || !Array.isArray(j.movs)) return { ok: false, erro: 'cópia inválida' };
    st = j; estado(); gravar();
    return { ok: true, movimentos: st.movs.length };
  }

  function sms(texto, remetente, ts) {
    const dia = ts ? new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Africa/Maputo' }) : null;
    _diaForcado = dia;
    try {
      const p = planoSms_(estado().movs, texto, remetente);
      if (p.ignorado) return { ok: true, ignorado: true, id: p.id, resumo: p.resumo };
      const regs = p.registar.map(m => registar(m, 'sms', 'pendente'));
      const automaticos = regs.filter(r => !r.duplicado).filter(r => autoAprovar(r.id)).length;
      if (p.confirma) return { ok: true, id: p.id, resumo: p.resumo, automaticos };
      const r = regs[0];
      r.automaticos = automaticos;
      r.resumo = p.resumo;
      if (p.taxa > 0 && !r.duplicado) r.taxa = p.taxa;
      return r;
    } finally { _diaForcado = null; }
  }

  function listar() {
    const s = estado(), rows = s.movs;
    const recentes = rows.filter(r => r.estado === 'aprovado')
      .sort((a, b) => (b.data + b.criado_em).localeCompare(a.data + a.criado_em)).slice(0, 40);
    const automaticos = rows.filter(r => r.estado === 'aprovado' && r.origem === AUTO)
      .sort((a, b) => b.actualizado_em.localeCompare(a.actualizado_em)).slice(0, 50);
    return { ok: true, pendentes: rows.filter(r => r.estado === 'pendente'), saldos: saldosDe_(s.contas, rows), saldos_em: agora(), recentes, automaticos };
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
      case 'desfazer': return desfazer(b.id);
      case 'refazer': return refazer(b.desfeito);
      case 'regras': return { ok: true, regras: estado().regrasAuto, autoAprovar: estado().autoAprovar };
      case 'regra_guardar': { const r = guardarRegra(b.regra || {}); if (r.ok) r.aprovados = aplicarAosPendentes(); return r; }
      case 'regra_apagar': { const s = estado(); s.regrasAuto = s.regrasAuto.filter(r => r.id !== b.id); gravar(); return { ok: true }; }
      case 'auto': estado().autoAprovar = !!b.ligado; gravar(); return { ok: true };
      case 'repor': return repor(!!b.tudo);
      case 'voltar_copia': return voltarCopia(b.copia);
      default: return { ok: false, erro: 'acção desconhecida' };
    }
  }

  return { handle, ingerir, definirContas, restaurar, validarRegra, contas: () => estado().contas, _reset: () => { st = null; },
    set podeAprovar(f) { podeAprovar = f; } };
})();
if (typeof module !== 'undefined') module.exports = Local;
