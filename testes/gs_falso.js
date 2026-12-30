/* Ambiente falso do Apps Script, só para testar campo_api.gs no computador. Nada daqui vai para o Google. */
'use strict';
const vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto');

function criar(opts) {
  opts = opts || {};
  const relogio = { agora: opts.agora || Date.now() };
  const props = {}, planilhas = {}, cacheMapa = new Map(), arquivos = [];
  const sinal = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
  const bytesDe = (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map((b) => (b + 256) % 256)));

  function Aba(nome) {
    this.nome = nome; this.v = []; this.congelada = 0;
  }
  Aba.prototype.getLastRow = function () { return this.v.length; };
  Aba.prototype.getLastColumn = function () { return this.v.reduce((m, l) => Math.max(m, l.length), 0); };
  Aba.prototype.setFrozenRows = function (n) { this.congelada = n; };
  Aba.prototype.setName = function (n) { this.nome = n; };
  // como o Sheets: texto começando com apóstrofo fica texto sem o apóstrofo; texto só de números vira número
  Aba.prototype.appendRow = function (l) { this.v.push(l.map((x) => typeof x !== 'string' ? x : x.startsWith("'") ? x.slice(1) : /^0\d+$/.test(x) ? Number(x) : x)); };
  Aba.prototype.getRange = function (a, b, c, d) {
    const aba = this;
    if (typeof a === 'string') return { setNumberFormat() { return this; } };
    const nr = c || 1, nc = d || 1;
    const ler = () => { const o = []; for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) l.push((aba.v[a - 1 + i] || [])[b - 1 + j] === undefined ? '' : aba.v[a - 1 + i][b - 1 + j]); o.push(l); } return o; };
    return {
      getValues: ler, getDisplayValues: () => ler().map((l) => l.map(String)),
      setValues(m) { m.forEach((l, i) => { aba.v[a - 1 + i] = aba.v[a - 1 + i] || []; l.forEach((x, j) => { aba.v[a - 1 + i][b - 1 + j] = x; }); }); return this; },
      setNumberFormat() { return this; },
    };
  };
  function Planilha(nome) { this.nome = nome; this.abas = [new Aba('Página1')]; this.id = 'planilha_' + Math.random().toString(36).slice(2, 8); planilhas[this.id] = this; }
  Planilha.prototype.getSheets = function () { return this.abas; };
  Planilha.prototype.getSheetByName = function (n) { return this.abas.filter((x) => x.nome === n)[0] || null; };
  Planilha.prototype.insertSheet = function (n) { const a = new Aba(n); this.abas.push(a); return a; };
  Planilha.prototype.getId = function () { return this.id; };
  Planilha.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.id; };

  const hoje = (d, tz, f) => {
    const p = {}; new Intl.DateTimeFormat('pt-BR', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
  };

  const ctx = {
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(relogio.agora); } static now() { return relogio.agora; } },
    JSON, Math, Number, String, Array, Object, isFinite, parseInt, RegExp, console,
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => { const e = cacheMapa.get(k); if (!e || e.ate < relogio.agora) return null; return e.v; },
      put: (k, v, s) => { cacheMapa.set(k, { v: String(v), ate: relogio.agora + (s || 600) * 1000 }); },
      remove: (k) => { cacheMapa.delete(k); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ conteudo: s, setMimeType() { return this; } }) },
    SpreadsheetApp: { openById: (id) => { if (!planilhas[id]) throw new Error('planilha inexistente'); return planilhas[id]; }, create: (n) => new Planilha(n) },
    DriveApp: {
      createFolder: () => ({ getId: () => 'pasta1' }),
      getFolderById: () => ({ createFile: (blob) => { const id = 'arq' + (arquivos.length + 1); arquivos.push({ id, nome: blob.nome, bytes: blob.bytes }); return { getId: () => id }; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_, t) => sinal(crypto.createHash('sha256').update(bytesDe(t)).digest()),
      computeHmacSha256Signature: (m, k) => sinal(crypto.createHmac('sha256', k).update(bytesDe(m)).digest()),
      base64EncodeWebSafe: (x) => bytesDe(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: (s) => sinal(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      base64Decode: (s) => sinal(Buffer.from(String(s), 'base64')),
      newBlob: (b, tipo, nome) => ({ bytes: b, nome, getDataAsString: () => bytesDe(b).toString('utf8') }),
      getUuid: () => crypto.randomUUID(),
      formatDate: hoje,
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'campo_api.gs'), 'utf8'), ctx);

  const api = {
    ctx, props, planilhas, arquivos, relogio,
    limparCache() { cacheMapa.clear(); },
    avancar(ms) { relogio.agora += ms; },
    iniciar() { vm.runInContext('iniciar()', ctx); return planilhas[props.PLANILHA_ID]; },
    planilha() { return planilhas[props.PLANILHA_ID]; },
    criarUsuario(usuario, senha) {
      const u = JSON.parse(props.USUARIOS || '{}'), sal = 'abcd1234';
      u[usuario] = sal + ':' + crypto.createHash('sha256').update(sal + senha).digest('hex');
      props.USUARIOS = JSON.stringify(u);
    },
    chamar(corpo) { const r = ctx.doPost({ postData: { contents: JSON.stringify(corpo) } }); return JSON.parse(r.conteudo); },
    /** Escreve a lista do dia como a Torre faria (tudo texto). */
    gravarViagens(linhas) {
      const aba = api.planilha().getSheetByName('Viagens do dia');
      aba.v = [aba.v[0]];
      linhas.forEach((l) => aba.appendRow(l));
      api.limparCache();
    },
  };
  return api;
}
module.exports = { criar };
