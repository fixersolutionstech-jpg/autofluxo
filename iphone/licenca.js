/* AutoFluxo Web — licença no navegador (igual à da app Android: android/.../nucleo/Licenca.kt).
 * Código = versão + dia limite + assinatura ECDSA P-256 (r‖s) de "AutoFluxo|1|<ID>|<dia>", em base32 Crockford.
 * O navegador só tem a chave PÚBLICA (WebCrypto). O iPhone não tem ANDROID_ID: o ID é aleatório e fica guardado neste
 * navegador (se o cliente apagar os dados do Safari, perde o ID e a Fixer reemite o código).
 * Os códigos fazem-se com o mesmo gerador: ferramentas/licenca/licenca.cmd <ID> [AAAA-MM-DD]. */
const LicencaWeb = (() => {
  const DIAS_TESTE = 14;
  const DIA_MS = 86400000;
  const VERSAO = 1;
  const BASE_MS = 1767225600000; // 2026-01-01 UTC
  const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const CHAVE_PUBLICA = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYoPia3fc67F+JwrABo1oOO4K+eEwc3InLA4iEy2LP02biwFtxpFpfeCN34U+4gCTm5lvs9SBrOxIprzzwvs2JA==';

  const sutil = () => (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : require('crypto').webcrypto.subtle;
  const aleatorio = n => {
    const b = new Uint8Array(n);
    (typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : require('crypto').webcrypto).getRandomValues(b);
    return b;
  };

  function base32(b) {
    let s = '', buf = 0, bits = 0;
    for (const x of b) {
      buf = (buf << 8) | x; bits += 8;
      while (bits >= 5) { s += ALFABETO[(buf >> (bits - 5)) & 31]; bits -= 5; }
      buf &= 0xff;
    }
    if (bits > 0) s += ALFABETO[(buf << (5 - bits)) & 31];
    return s;
  }
  function deBase32(s) {
    const out = []; let buf = 0, bits = 0;
    for (const c of s) {
      const v = ALFABETO.indexOf(c); if (v < 0) return null;
      buf = (buf << 5) | v; bits += 5;
      if (bits >= 8) { out.push((buf >> (bits - 8)) & 0xff); bits -= 8; }
      buf &= 0xff;
    }
    return new Uint8Array(out);
  }
  /** maiúsculas, só letras/algarismos, O→0 e I/L→1 (como no Kotlin) */
  const limpar = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

  /** ID novo para este navegador: 40 bits aleatórios → "AF-XXXX-XXXX" */
  function novoId() { const s = base32(aleatorio(5)); return 'AF-' + s.slice(0, 4) + '-' + s.slice(4, 8); }

  const diaDe = ms => Math.floor((ms - BASE_MS) / DIA_MS);
  const msDoDia = d => BASE_MS + d * DIA_MS;
  const dataDe = ms => new Date(ms).toISOString().slice(0, 10);

  let chaves = {};
  async function chave(b64) {
    if (!chaves[b64]) {
      const bin = typeof atob === 'function' ? Uint8Array.from(atob(b64), c => c.charCodeAt(0)) : new Uint8Array(Buffer.from(b64, 'base64'));
      chaves[b64] = sutil().importKey('spki', bin, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    }
    return chaves[b64];
  }

  /** Confere o código para este ID. Devolve o dia limite (0 = sem fim) ou null. */
  async function ler(codigo, id, chavePublica) {
    try {
      const b = deBase32(limpar(codigo));
      if (!b || b.length !== 67 || b[0] !== VERSAO) return null;
      const dia = (b[1] << 8) | b[2];
      const msg = new TextEncoder().encode('AutoFluxo|' + VERSAO + '|' + id + '|' + dia);
      const ok = await sutil().verify({ name: 'ECDSA', hash: 'SHA-256' }, await chave(chavePublica || CHAVE_PUBLICA), b.slice(3, 67), msg);
      return ok ? dia : null;
    } catch (e) { return null; }
  }

  /** Mesmo resultado que Licenca.estado do Kotlin. `dia` = resultado de ler() (null = sem código válido). */
  function estado(dia, inicioMs, agoraMs) {
    if (dia !== null && dia !== undefined) {
      if (dia === 0) return { tipo: 'ACTIVA', dias: 0, ate: '', podeUsar: true };
      const ate = dataDe(msDoDia(dia));
      return diaDe(agoraMs) <= dia ? { tipo: 'ACTIVA', dias: 0, ate, podeUsar: true } : { tipo: 'EXPIRADA', dias: 0, ate, podeUsar: false };
    }
    const faltam = DIAS_TESTE - Math.floor(Math.max(0, agoraMs - inicioMs) / DIA_MS);
    return faltam > 0 ? { tipo: 'TESTE', dias: faltam, ate: '', podeUsar: true } : { tipo: 'TESTE_ACABOU', dias: 0, ate: '', podeUsar: false };
  }

  const pedido = id => 'Olá Fixer, quero activar o AutoFluxo no iPhone.\nID: ' + id;

  return { DIAS_TESTE, CHAVE_PUBLICA, novoId, ler, estado, pedido, base32, deBase32, limpar, diaDe };
})();
if (typeof module !== 'undefined') module.exports = LicencaWeb;
