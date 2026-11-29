/* AutoFluxo Web — ler o ficheiro que a automação dos Atalhos do iPhone escreve (ex.: Atalhos/autofluxo.txt).
 * Cada mensagem começa por uma linha "### <data actual>" seguida do texto do SMS (o atalho: Texto = "###" + Data actual
 * + nova linha + Entrada do atalho → "Anexar ao ficheiro"). A data serve só quando o SMS não traz a sua.
 * Sem linhas "###" (texto colado à mão), cada bloco separado por uma linha em branco é um SMS. */
const Importar = (() => {
  const MESES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
    set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };

  /** instante (ms) de uma data/hora de Maputo (UTC+2, sem hora de Verão) */
  const maputo = (a, m, d, h, mi) => Date.UTC(a, m - 1, d, (h || 0) - 2, mi || 0);
  const ano4 = a => (a < 100 ? 2000 + a : a);

  /** Lê as datas que os Atalhos escrevem em pt/en (curta, média, longa ou ISO). null se não perceber. */
  function data(s) {
    const t = String(s || '').toLowerCase();
    const hm = t.match(/(\d{1,2})[:h](\d{2})(?:\s*([ap])\.?\s*m\.?)?/);
    let h = hm ? Number(hm[1]) : 12, mi = hm ? Number(hm[2]) : 0; // sem hora: meio-dia (o dia é o que importa)
    if (hm && hm[3] === 'p' && h < 12) h += 12;
    if (hm && hm[3] === 'a' && h === 12) h = 0;
    let m;
    if ((m = t.match(/(\d{4})-(\d{2})-(\d{2})/))) return maputo(+m[1], +m[2], +m[3], h, mi);
    if ((m = t.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) return maputo(ano4(+m[3]), +m[2], +m[1], h, mi);
    if ((m = t.match(/(\d{1,2})\s+(?:de\s+)?([a-zç]{3})[a-zç]*\.?\s+(?:de\s+)?(\d{4})/))) {
      const mes = MESES[m[2]]; if (mes) return maputo(+m[3], mes, +m[1], h, mi);
    }
    if ((m = t.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/))) { // en-US: "Nov 28, 2026"
      const mes = MESES[m[1]]; if (mes) return maputo(+m[3], mes, +m[2], h, mi);
    }
    return null;
  }

  /** Divide o ficheiro em mensagens: [{ texto, ts }] (ts = null se a linha ### não tiver data legível). */
  function dividir(conteudo) {
    const linhas = String(conteudo || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    if (linhas.some(l => /^\s*###/.test(l))) {
      let atual = null;
      for (const l of linhas) {
        const cab = l.match(/^\s*###\s*(.*)$/);
        if (cab) { if (atual) out.push(atual); atual = { ts: data(cab[1]), linhas: [] }; }
        else if (atual) atual.linhas.push(l);
        // texto antes do primeiro ### (ficheiro criado com uma linha qualquer): ignora-se
      }
      if (atual) out.push(atual);
      return out.map(x => ({ texto: x.linhas.join('\n').trim(), ts: x.ts })).filter(x => x.texto);
    }
    return String(conteudo || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(s => ({ texto: s.trim(), ts: null })).filter(x => x.texto);
  }

  /** Mensagem que parece de dinheiro (evita importar conversas que entrem por engano no ficheiro). */
  const pareceDinheiro = t => /\d[\d.,]*\s*(?:MT|MZN)\b/i.test(t) || /M-?PESA|E-?MOLA|SALDO|CONFIRMADO|TRANSAC/i.test(t);

  /**
   * Trata as mensagens com o modo local (pwa/local.js: o mesmo núcleo da app Android). Devolve o resumo:
   * novos = movimentos novos por aprovar; repetidos = já importados antes (o id do SMS não muda); ignorados.
   */
  function tratar(local, mensagens) {
    const r = { lidos: mensagens.length, novos: 0, repetidos: 0, ignorados: 0 };
    for (const m of mensagens) {
      if (!pareceDinheiro(m.texto)) { r.ignorados++; continue; }
      const j = local.handle({ acao: 'sms', texto: m.texto, remetente: '', ts: m.ts || undefined });
      if (!j.ok || j.ignorado) r.ignorados++;
      else if (j.duplicado) r.repetidos++;
      else r.novos++;
    }
    return r;
  }

  return { data, dividir, tratar, pareceDinheiro };
})();
if (typeof module !== 'undefined') module.exports = Importar;
