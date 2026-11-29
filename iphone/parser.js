// GERADO por build_pwa.py a partir de gas/Parser.gs. NÃO editar à mão: edita o .gs e volta a gerar.
/**
 * Parser de SMS (M-Pesa, e-Mola, EDM/Credelec, bancos: STD, Millennium BIM).
 * Ficheiro separado para testar em Node sem Apps Script (usa só hoje_() do Code.gs).
 * Outros bancos/carteiras (BCI, Absa, mKesh...) entram com SMS reais, na venda.
 */
/** "1,530.00" (M-Pesa) e "10,00" (banco) -> número */
function num_(s) {
  s = String(s).replace(/\s/g, '');
  const p = s.lastIndexOf('.'), v = s.lastIndexOf(',');
  if (p >= 0 && v >= 0) {
    const dec = p > v ? '.' : ',';
    s = dec === '.' ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (v >= 0) {
    s = /,\d{2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (p >= 0 && /^\d{1,3}\.\d{3}$/.test(s)) {
    s = s.replace('.', '');
  }
  return Number(s) || 0;
}
function iso_(d, m, a) {
  a = Number(a); if (a < 100) a += 2000;
  d = Number(d); m = Number(m);
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  return a + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}
function dataSMS_(t) {
  let m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/) || t.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/);
  let d = m ? iso_(m[1], m[2], m[3]) : '';
  if (!d) { m = t.match(/\bRef:?\s*(20\d{2})(\d{2})(\d{2})\d{6,}/i); d = m ? iso_(m[3], m[2], m[1]) : ''; }
  return d || hoje_();
}
function hash_(t) {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return 'h' + (h >>> 0).toString(36);
}
/** soma de taxa/comissão/imposto de selo ("a taxa foi de 10.00MT", "Comissao: 0.00MT") */
function taxas_(t) {
  let s = 0, m;
  const re = /(?:taxa|comiss[aã]o|imposto de selo)[^\d\n]{0,20}(\d[\d.,]*)\s*(?:MT|MZN)/gi;
  while ((m = re.exec(t))) s += num_(m[1]);
  return Math.round(s * 100) / 100;
}

function parseSMS_(texto, remetente) {
  const t = String(texto);
  const U = (String(remetente) + ' ' + t).toUpperCase();
  // SMS do M-Pesa que fala de um banco ("Recebeste ... do Nib XXX - Millennium BIM"): o dinheiro mexeu no M-Pesa
  const conta = /M-?PESA/.test(String(remetente).toUpperCase()) || /SALDO M-?PESA/.test(U) ? 'M-Pesa'
    : /STD\s*BANK|STANDARD BANK|BCI|MILLENNIUM|ABSA|\bBIM\b/.test(U) ? 'Banco'
    : /E-?MOLA|ID DA TRANSACAO/.test(U) ? 'e-Mola' : 'M-Pesa';
  const cod = (t.match(/Confirmado\s+([A-Z0-9]{8,})/) || t.match(/^\s*([A-Z0-9]{8,})\s+[Cc]onfirmado\b/) || t.match(/ID da Transacao:\s*([A-Z0-9.]+)/i)
    || t.match(/\bRef:?\s*(\d{12,})/i) || [])[1];
  const o = { id: cod ? String(cod).toLowerCase().replace(/\.$/, '') : hash_(t), data: dataSMS_(t), tipo: 'saida', valor: 0, conta,
    taxa: taxas_(t), categoria: 'Outros', descricao: '' };
  let m;
  if (/^\s*falhou|n[aã]o tens saldo|nao tens saldo|transaction failed|opera[cç][aã]o falhou/i.test(t)) {
    o.ignorar = true; // operação que não aconteceu: nada a registar
  } else if (/efectuad[ao] com sucesso\.?\s*Refer[eê]ncia/i.test(t) && !/\d[\d.,]*\s*(?:MT|MZN)/i.test(t)) {
    o.ignorar = true; // segundo aviso da mesma operação, sem valor: o SMS "Confirmado ..." já a regista
  } else if ((m = t.match(/registamos uma contribui[cç][aã]o no valor de\s+([\d.,]+)\s*MT/i))) {
    // contribuição/dízimo pelo M-Pesa ("... na IGREJA X com referencia Dizimo aos ...")
    o.valor = num_(m[1]);
    const c = t.match(/\sna\s+(.+?)\s+com referencia/i);
    o.descricao = 'Contribuição: ' + (c ? c[1] : 'M-Pesa');
  } else if (/credelec|val energia/i.test(t) && (m = t.match(/Total Pago:?\s*([\d.,]+)/i))) {
    o.valor = num_(m[1]); o.categoria = 'Casa'; o.descricao = 'Credelec (energia)'; o.taxa = 0;
  } else if (/voucher/i.test(t) && (m = t.match(/Debit amount\s*([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]); o.categoria = 'Comunicação'; o.descricao = 'Recarga TMCEL';
  } else if ((m = t.match(/levantaste\s+([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]); o.tipo = 'transferencia'; o.conta = 'M-Pesa'; o.conta_destino = 'Caixa'; o.categoria = ''; o.descricao = 'Levantamento M-Pesa';
  } else if ((m = t.match(/depositaste[^\d]{0,30}([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]); o.tipo = 'transferencia'; o.conta = 'Caixa'; o.conta_destino = 'M-Pesa'; o.categoria = ''; o.descricao = 'Depósito M-Pesa';
  } else if ((m = t.match(/transferiste\s+([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]); o.descricao = 'Transferência M-Pesa';
  } else if ((m = t.match(/recebeste\s+([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]); o.tipo = 'entrada'; o.descricao = 'Recebido M-Pesa'; o.taxa = 0;
  } else if ((m = t.match(/compraste\s+(.+?)\s+atrav[eé]s do M-Pesa[\s\S]*?no valor de\s+([\d.,]+)\s*MT/i))) {
    // pacotes comprados com o saldo M-Pesa ("Compraste 5.0 Mins atraves do M-Pesa ... no valor de 2.00MT")
    o.valor = num_(m[2]); o.descricao = 'Compra M-Pesa: ' + m[1].trim();
    if (/\bmin|\bsms\b|\d\s*[MG]B\b|megas|cr[eé]dito|recarga|\bnet\b/i.test(m[1])) o.categoria = 'Comunicação';
  } else if ((m = t.match(/opera[cç][aã]o de compra no valor de\s+([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[1]);
    const e = t.match(/na entidade\s+(.+?)\s+com referencia/i);
    o.descricao = 'Compra: ' + (e ? e[1] : 'M-Pesa');
    if (e && /\bEDM\b|electricidade/i.test(e[1])) o.ignorar = true; // o recibo do Credelec já regista este pagamento
  } else if ((m = t.match(/pagamento de\s+([\d.,]+)\s*MT\s+para\s+(.+?)\.\s*A\s/i))) {
    o.valor = num_(m[1]); o.descricao = 'Pagamento ' + m[2];
    if (/movitel|tmcel|vodacom/i.test(m[2])) o.categoria = 'Comunicação';
  } else if ((m = t.match(/levantamento\s+IZI[\s\S]*?montante\s+([\d.,]+)/i))) {
    // código de levantamento no ATM (Millennium): Banco -> numerário. O débito chega noutro SMS (ver sms_)
    const c = t.match(/c[oó]digo de levantamento\s+(\d+)/i);
    if (c) o.id = 'izi' + c[1];
    o.valor = num_(m[1]); o.tipo = 'transferencia'; o.conta = 'Banco'; o.conta_destino = 'Caixa'; o.categoria = '';
    o.descricao = 'Levantamento IZI ATM (BIM)'; o.taxa = 0;
  } else if ((m = t.match(/foi debitada\s+([\d.,]+)\s*MZN\s+referente a\s+(comiss[aã]o[^.]*)/i))) {
    o.valor = num_(m[1]); o.categoria = 'Taxas'; o.conta = 'Banco'; o.descricao = 'BIM: ' + m[2].trim(); o.taxa = 0;
  } else if ((m = t.match(/foi debitada(?:\s+no valor de)?\s+([\d.,]+)\s*MZN/i))) {
    o.valor = num_(m[1]); o.conta = 'Banco'; o.descricao = 'Débito BIM'; // a comissão (se houver) vem em taxas_
  } else if ((m = t.match(/recebeu o valor de\s+([\d.,]+)\s*MZN/i))) {
    o.valor = num_(m[1]); o.tipo = 'entrada'; o.conta = 'Banco'; o.descricao = 'Recebido BIM'; o.taxa = 0;
  } else if ((m = t.match(/(d[eé]bito|cr[eé]dito)\s+de\s+([\d.,]+)\s*MT/i))) {
    o.valor = num_(m[2]); o.tipo = /^c/i.test(m[1]) ? 'entrada' : 'saida'; o.descricao = 'Movimento bancário';
  } else { // desconhecido: fica pendente para o utilizador preencher
    m = t.match(/(\d[\d.,]*)\s*(?:MT|MZN)/i);
    o.valor = m ? num_(m[1]) : 0;
    o.tipo = /recebeu|recebido|credit|dep[oó]sito/i.test(t) ? 'entrada' : 'saida';
    o.descricao = 'SMS por classificar';
    if (!o.valor) o.ignorar = true; // sem valor em MT/MZN: aviso, publicidade ou erro do operador, não é um movimento
  }
  return o;
}

