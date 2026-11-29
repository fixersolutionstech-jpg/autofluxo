// GERADO por build_pwa.py a partir de gas/Calculos.gs. NÃO editar à mão: edita o .gs e volta a gerar.
/**
 * Cálculos puros (sem APIs do Apps Script) — testáveis em Node: saldos e resumo mensal.
 * Só contam movimentos APROVADOS; pendentes e rejeitados ficam de fora.
 */
function saldosDe_(inicial, rows) {
  const saldos = Object.assign({}, inicial);
  rows.filter(r => r.estado === 'aprovado').forEach(r => {
    if (!(r.conta in saldos)) saldos[r.conta] = 0;
    if (r.tipo === 'entrada') saldos[r.conta] += r.valor;
    else if (r.tipo === 'saida') saldos[r.conta] -= r.valor;
    else if (r.tipo === 'transferencia') {
      saldos[r.conta] -= r.valor;
      if (r.conta_destino) saldos[r.conta_destino] = (saldos[r.conta_destino] || 0) + r.valor;
    }
  });
  Object.keys(saldos).forEach(k => saldos[k] = Math.round(saldos[k] * 100) / 100);
  return saldos;
}

/** mes = 'AAAA-MM'. Transferências não são receita nem despesa. */
function resumoMes_(rows, mes) {
  const doMes = rows.filter(r => r.estado === 'aprovado' && String(r.data).slice(0, 7) === mes)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  let entradas = 0, saidas = 0;
  const cat = {};
  doMes.forEach(r => {
    if (r.tipo === 'entrada') entradas += r.valor;
    else if (r.tipo === 'saida') { saidas += r.valor; const c = r.categoria || 'Outros'; cat[c] = (cat[c] || 0) + r.valor; }
  });
  const r2 = n => Math.round(n * 100) / 100;
  const porCategoria = Object.keys(cat).map(c => ({ categoria: c, total: r2(cat[c]) })).sort((a, b) => b.total - a.total);
  return { mes, entradas: r2(entradas), saidas: r2(saidas), saldo: r2(entradas - saidas), porCategoria, movimentos: doMes };
}

/** Procura um levantamento IZI (mesmo valor, não rejeitado, até 1 dia de distância) que o débito BIM vem confirmar */
function iziPendente_(rows, sug) {
  const d0 = new Date(sug.data + 'T00:00:00Z').getTime();
  const r = rows.find(x => x.estado !== 'rejeitado' && /IZI/.test(x.sms || '') && x.valor === sug.valor &&
    Math.abs(new Date(x.data + 'T00:00:00Z').getTime() - d0) <= 86400000);
  return r ? r.id : null;
}

/**
 * Núcleo único do tratamento de um SMS (usado pelo GAS e pela app local): decide o que registar.
 * Devolve { ignorado } | { confirma:true, id, resumo, registar:[taxa?] } | { id, resumo, taxa, registar:[principal, taxa?] }.
 * Quem chama regista cada item de `registar` como pendente (registar é idempotente por id).
 */
function planoSms_(rows, texto, remetente) {
  const sug = parseSMS_(texto, remetente);
  if (sug.ignorar) return { ignorado: true, id: sug.id, resumo: 'SMS ignorado (falhada ou duplicada)', registar: [] };
  sug.sms = texto;
  const taxa = sug.taxa; delete sug.taxa;
  const izi = sug.descricao === 'Débito BIM' ? iziPendente_(rows, sug) : null;
  if (izi) { // o débito confirma um levantamento IZI já registado: só falta a comissão
    const reg = [];
    if (taxa > 0) reg.push({ id: sug.id + '-tx', data: sug.data, tipo: 'saida', valor: taxa, conta: 'Banco', categoria: 'Taxas',
      descricao: 'Comissão levantamento IZI', sms: texto });
    return { confirma: true, id: izi, registar: reg,
      resumo: 'Débito BIM ' + sug.valor + ' MZN confirma o levantamento IZI' + (taxa > 0 ? ' (comissão ' + taxa + ')' : '') };
  }
  const reg = [sug];
  if (taxa > 0) { // a taxa vem no SMS: movimento próprio, para aprovar à parte
    const c = sug.tipo === 'transferencia' ? 'M-Pesa' : sug.conta;
    reg.push({ id: sug.id + '-tx', data: sug.data, tipo: 'saida', valor: taxa, conta: c, categoria: 'Taxas', descricao: 'Taxa ' + c, sms: texto });
  }
  const tipo = sug.tipo === 'entrada' ? 'entrada' : sug.tipo === 'transferencia' ? 'transferência' : 'saída';
  return { id: sug.id, taxa, registar: reg, resumo: (sug.valor || '?') + ' MZN · ' + sug.conta + ' · ' + tipo };
}
