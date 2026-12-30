/**
 * Torre C&A · Campo v2 — recebe os registros do app de campo (manobrista e motorista, repositório campo-torre).
 * Guarda a foto numa pasta do Drive de quem publicou e uma linha por envio numa planilha de respostas.
 * A lista de viagens do dia NÃO nasce aqui: a Torre grava a aba "Viagens do dia" da mesma planilha (ver PROMPT_CAMPO_V2.md, Parte B).
 * A Torre só LÊ as respostas (como faz com o Forms). Nada de nome de pessoa: o manobrista é o usuário de acesso e o motorista é a placa.
 *
 * PUBLICAR / ATUALIZAR (uma vez; só o dono do produto, na conta dele):
 *  1. script.google.com > projeto "App C&A" > cole este arquivo no lugar do anterior.
 *  2. Execute a função  prepararV2  (cria as abas "Viagens do dia" e "Ensaio" e as colunas novas da aba Respostas). Não apaga nada.
 *  3. Usuário do manobrista: troque USUARIO e SENHA dentro de  criarUsuario , execute, e depois APAGUE a senha do código.
 *     NUNCA crie uma versão/implantação com a senha escrita no código. O motorista não tem senha: entra só com a placa.
 *  4. Implantar > Gerenciar implantações > editar > Nova versão (o endereço /exec continua o mesmo).
 *  5. Compartilhe a planilha "Torre C&A · Respostas do campo" como Leitor com a conta bi-ca-leitura e como Editor com a bi-ca-publicador.
 *  ENSAIO: em Configurações do projeto > Propriedades do script, crie ENSAIO_IDS com os números de viagem de teste separados por vírgula.
 *  Essas viagens gravam na aba "Ensaio" (a Torre não lê) e a página mostra a faixa "ENSAIO". Apague a propriedade para encerrar.
 */
var PREFIXO_PLANILHA = 'Torre C&A · Respostas do campo';
var PASTA_NOME = 'Fotos do campo';
var TZ = 'America/Sao_Paulo';
var ABA_RESP = 'Respostas', ABA_ENSAIO = 'Ensaio', ABA_VIAGENS = 'Viagens do dia';
// As 12 primeiras colunas não mudam (a Torre lê pelo nome); as novas ficam no fim.
var COLUNAS = ['servidor_em', 'usuario', 'momento', 'id_viagem', 'lacre', 'foto_url', 'latitude', 'longitude', 'precisao_m', 'cliente_em', 'desvio_s', 'mapa',
               'papel', 'tipo', 'loja', 'ordem'];
var COLUNAS_VIAGENS = ['atualizado_em', 'data', 'id_viagem', 'cd', 'rota', 'placa_i', 'placa_ii', 'prev_carregamento', 'ordem_parada', 'loja'];
var MAX_FOTO = 8 * 1024 * 1024;
var VALIDADE_H = 14;
// Quem pode registrar o quê. Ajustável: a pergunta "o número do lacre é obrigatório em cada loja?" ficou com a sugestão (sim).
var PERMISSAO = {
  manobrista: ['Encosta', 'Lacre CD', 'Volta'],
  motorista: ['Lacre loja', 'Ultimo lacre']
};
var LACRE_OBRIGATORIO = { 'Lacre CD': true, 'Lacre loja': true, 'Ultimo lacre': true };
var SEM_FOTO = { 'Volta': true };
// Coluna "momento" que a Torre já conhece (Encosta, Liberação e Retorno) e os novos.
var MOMENTO = { 'Encosta': 'Encosta', 'Lacre CD': 'Liberação', 'Lacre loja': 'Lacre loja', 'Ultimo lacre': 'Último lacre', 'Volta': 'Retorno' };   // a Torre (tela Agora) já lê "Retorno" como chegada de volta ao CD

function props() { return PropertiesService.getScriptProperties(); }
function sha(txt) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, txt).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function resp(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function planilha() { return SpreadsheetApp.openById(props().getProperty('PLANILHA_ID')); }
function hojeTxt() { return Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy'); }

function iniciar() {
  var p = props();
  if (!p.getProperty('SEGREDO')) p.setProperty('SEGREDO', Utilities.getUuid() + Utilities.getUuid());
  if (!p.getProperty('PASTA_ID')) p.setProperty('PASTA_ID', DriveApp.createFolder(PASTA_NOME).getId());
  if (!p.getProperty('PLANILHA_ID')) {
    var ss = SpreadsheetApp.create(PREFIXO_PLANILHA);
    var aba = ss.getSheets()[0]; aba.setName(ABA_RESP);
    p.setProperty('PLANILHA_ID', ss.getId());
  }
  prepararV2();
  Logger.log('Planilha: ' + planilha().getUrl());
}

/** Seguro para rodar mais de uma vez: cria o que falta e acrescenta colunas no fim. Não apaga nem muda dados. */
function prepararV2() {
  var ss = planilha();
  [ABA_RESP, ABA_ENSAIO].forEach(function (nome) {
    var aba = ss.getSheetByName(nome) || ss.insertSheet(nome);
    garantirCabecalho(aba, COLUNAS);
    aba.setFrozenRows(1);
    aba.getRange('A:A').setNumberFormat('@'); aba.getRange('D:E').setNumberFormat('@'); aba.getRange('O:O').setNumberFormat('@');   // ID da viagem e lacre como texto (não perde zero à esquerda)
  });
  var v = ss.getSheetByName(ABA_VIAGENS) || ss.insertSheet(ABA_VIAGENS);
  garantirCabecalho(v, COLUNAS_VIAGENS);
  v.setFrozenRows(1);
  v.getRange('A:J').setNumberFormat('@');         // tudo texto: data, ID, placa e ordem não viram número nem data
}

/** Devolve o cabeçalho atual; acrescenta no fim as colunas que faltam. */
function garantirCabecalho(aba, colunas) {
  var ultima = aba.getLastColumn();
  var atual = ultima ? aba.getRange(1, 1, 1, ultima).getValues()[0].map(String) : [];
  var faltam = colunas.filter(function (c) { return atual.indexOf(c) < 0; });
  if (faltam.length) {
    aba.getRange(1, atual.length + 1, 1, faltam.length).setValues([faltam]);
    atual = atual.concat(faltam);
  }
  return atual;
}

/** Edite USUARIO e SENHA, execute, e depois apague a senha daqui. Rode de novo para trocar a senha. Só para o manobrista. */
function criarUsuario() {
  var USUARIO = 'm01', SENHA = 'TROQUE-AQUI';
  if (!/^[a-z0-9._-]{2,20}$/.test(USUARIO) || SENHA.length < 8 || SENHA === 'TROQUE-AQUI') throw new Error('Defina USUARIO (a-z, 0-9) e uma SENHA de 8+ caracteres.');
  var p = props(), u = JSON.parse(p.getProperty('USUARIOS') || '{}');
  var sal = Utilities.getUuid().slice(0, 8);
  u[USUARIO] = sal + ':' + sha(sal + SENHA);
  p.setProperty('USUARIOS', JSON.stringify(u));
  Logger.log('Usuário ' + USUARIO + ' salvo.');
}
function removerUsuario() {
  var USUARIO = 'm01';
  var p = props(), u = JSON.parse(p.getProperty('USUARIOS') || '{}');
  delete u[USUARIO]; p.setProperty('USUARIOS', JSON.stringify(u));
}

/* ---------- sessão ---------- */
function assinar(usuario, exp, papel) {
  var msg = usuario + '|' + exp + '|' + papel;
  var mac = Utilities.computeHmacSha256Signature(msg, props().getProperty('SEGREDO'));
  return Utilities.base64EncodeWebSafe(msg) + '.' + Utilities.base64EncodeWebSafe(mac);
}
/** {usuario, papel} ou null. Manobrista removido: a sessão cai na hora. */
function validar(token) {
  try {
    var partes = String(token).split('.');
    var msg = Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString();
    var m = msg.split('|');
    if (m.length !== 3 || assinar(m[0], m[1], m[2]) !== token) return null;
    if (Number(m[1]) < Date.now()) return null;
    if (m[2] === 'manobrista') {
      if (!JSON.parse(props().getProperty('USUARIOS') || '{}')[m[0]]) return null;
      return { usuario: m[0], papel: 'manobrista' };
    }
    if (m[2] === 'motorista' && /^placa:[A-Z0-9]{7}$/.test(m[0])) return { usuario: m[0], papel: 'motorista', placa: m[0].slice(6) };
    return null;
  } catch (e) { return null; }
}

function login(p) {
  var usuario = String(p.usuario || '').toLowerCase().trim();
  var cache = CacheService.getScriptCache(), chave = 'f_' + usuario;
  if (Number(cache.get(chave) || 0) >= 5) return {ok: false, erro: 'bloqueado'};
  var u = JSON.parse(props().getProperty('USUARIOS') || '{}')[usuario];
  var ok = false;
  if (u) { var s = u.split(':'); ok = sha(s[0] + String(p.senha || '')) === s[1]; }
  if (!ok) { cache.put(chave, String(Number(cache.get(chave) || 0) + 1), 900); return {ok: false, erro: 'credenciais'}; }
  cache.remove(chave);
  var exp = Date.now() + VALIDADE_H * 3600 * 1000;
  return {ok: true, token: assinar(usuario, exp, 'manobrista'), papel: 'manobrista', servidor_ms: Date.now()};
}

/** Motorista: só a placa, sem senha (decisão do dono do produto, 29/12). Risco: outra pessoa pode lançar no lugar dele. */
function entrarPlaca(p) {
  var placa = String(p.placa || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{7}$/.test(placa)) return {ok: false, erro: 'placa'};
  var cache = CacheService.getScriptCache(), chave = 'fp_' + placa;
  if (Number(cache.get(chave) || 0) >= 5 || Number(cache.get('fp_todas') || 0) >= 100) return {ok: false, erro: 'bloqueado'};
  var tem = lerViagensHoje().some(function (v) { return v.placa_i === placa || v.placa_ii === placa; });
  if (!tem) {
    cache.put(chave, String(Number(cache.get(chave) || 0) + 1), 900);
    cache.put('fp_todas', String(Number(cache.get('fp_todas') || 0) + 1), 900);
    return {ok: false, erro: 'sem_viagem'};
  }
  var exp = Date.now() + VALIDADE_H * 3600 * 1000;
  return {ok: true, token: assinar('placa:' + placa, exp, 'motorista'), papel: 'motorista', placa: placa, servidor_ms: Date.now()};
}

/* ---------- lista do dia (gravada pela Torre) ---------- */
function ensaioIds() {
  return String(props().getProperty('ENSAIO_IDS') || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}
function ehEnsaio(id) { return ensaioIds().indexOf(String(id)) >= 0; }

/** [{id, data, cd, rota, placa_i, placa_ii, prev, atualizado_em, lojas:[{ordem, loja}]}] só de hoje. Cache de 20 s. */
function lerViagensHoje() {
  var cache = CacheService.getScriptCache(), hoje = hojeTxt(), chave = 'vd_' + hoje;
  var guardado = cache.get(chave);
  if (guardado) { try { return JSON.parse(guardado); } catch (e) {} }
  var aba = planilha().getSheetByName(ABA_VIAGENS), out = [];
  if (aba && aba.getLastRow() > 1) {
    var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(String);
    var linhas = aba.getRange(2, 1, aba.getLastRow() - 1, cab.length).getDisplayValues(), por = {};
    var ix = function (c) { return cab.indexOf(c); };
    linhas.forEach(function (l) {
      if (String(l[ix('data')]).trim() !== hoje) return;
      var id = String(l[ix('id_viagem')]).replace(/\s+/g, '');
      if (!id) return;
      var v = por[id];
      if (!v) {
        v = por[id] = {id: id, data: hoje, cd: String(l[ix('cd')]).trim(), rota: String(l[ix('rota')]).trim(),
          placa_i: String(l[ix('placa_i')]).toUpperCase().replace(/[^A-Z0-9]/g, ''), placa_ii: String(l[ix('placa_ii')]).toUpperCase().replace(/[^A-Z0-9]/g, ''),
          prev: String(l[ix('prev_carregamento')]).trim(), atualizado_em: String(l[ix('atualizado_em')]).trim(), lojas: []};
        out.push(v);
      }
      var loja = String(l[ix('loja')]).trim();
      if (loja) v.lojas.push({ordem: Number(l[ix('ordem_parada')]) || v.lojas.length + 1, loja: loja});
    });
    out.forEach(function (v) { v.lojas.sort(function (a, b) { return a.ordem - b.ordem; }); });
  }
  try { cache.put(chave, JSON.stringify(out), 20); } catch (e) {}
  return out;
}

/** O que já foi registrado hoje: {id: [{tipo, loja, ordem, hora}]}. Lê só o fim das abas. */
function feitosHoje(ids) {
  var hoje = hojeTxt(), mapa = {};
  var querer = {}; ids.forEach(function (i) { querer[i] = 1; });
  [ABA_RESP, ABA_ENSAIO].forEach(function (nome) {
    var aba = planilha().getSheetByName(nome);
    if (!aba || aba.getLastRow() < 2) return;
    var cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(String);
    var ini = Math.max(2, aba.getLastRow() - 1999);
    var linhas = aba.getRange(ini, 1, aba.getLastRow() - ini + 1, cab.length).getDisplayValues();
    var ix = function (c) { return cab.indexOf(c); };
    linhas.forEach(function (l) {
      var quando = String(l[ix('servidor_em')]);
      if (quando.slice(0, 10) !== hoje) return;
      var id = String(l[ix('id_viagem')]).replace(/\s+/g, '');
      if (!querer[id]) return;
      var tipo = ix('tipo') >= 0 ? String(l[ix('tipo')]) : '';
      if (!tipo) {   // linha do app antigo: deduz pelo momento
        var m = String(l[ix('momento')]);
        tipo = m === 'Encosta' ? 'Encosta' : m === 'Liberação' ? 'Lacre CD' : m === 'Retorno' ? 'Ultimo lacre' : '';
      }
      if (!tipo) return;
      (mapa[id] = mapa[id] || []).push({tipo: tipo, loja: ix('loja') >= 0 ? String(l[ix('loja')]) : '', ordem: ix('ordem') >= 0 ? Number(l[ix('ordem')]) || 0 : 0,
        lacre: ix('lacre') >= 0 ? String(l[ix('lacre')]) : '', hora: quando.slice(11, 16)});
    });
  });
  return mapa;
}

function viagens(sess) {
  var lista = lerViagensHoje();
  if (sess.papel === 'motorista') lista = lista.filter(function (v) { return v.placa_i === sess.placa || v.placa_ii === sess.placa; });
  var feitos = feitosHoje(lista.map(function (v) { return v.id; })), maisNova = '';
  lista = lista.map(function (v) {
    if (v.atualizado_em > maisNova) maisNova = v.atualizado_em;
    return {id: v.id, cd: v.cd, rota: v.rota, placa_i: v.placa_i, placa_ii: v.placa_ii, prev: v.prev, lojas: v.lojas,
            ensaio: ehEnsaio(v.id), feitos: feitos[v.id] || []};
  });
  return {ok: true, viagens: lista, atualizado_em: maisNova, hoje: hojeTxt(), papel: sess.papel, servidor_ms: Date.now()};
}

/* ---------- registro ---------- */
function assinaturaImagem(b) {
  var x = b.map(function (v) { return (v + 256) % 256; });
  return x[0] === 0xFF && x[1] === 0xD8 && x[2] === 0xFF;
}

function enviar(p, sess) {
  var tipo = String(p.tipo || '');
  if (!MOMENTO[tipo]) return {ok: false, erro: 'dados'};
  if (PERMISSAO[sess.papel].indexOf(tipo) < 0) return {ok: false, erro: 'permissao'};
  var idv = String(p.id_viagem || '').replace(/\s+/g, '');
  var viagem = lerViagensHoje().filter(function (v) { return v.id === idv; })[0];
  if (!viagem) return {ok: false, erro: 'viagem'};   // nunca grava número que não está na lista do dia
  if (sess.papel === 'motorista' && viagem.placa_i !== sess.placa && viagem.placa_ii !== sess.placa) return {ok: false, erro: 'viagem'};
  var loja = '', ordem = '';
  if (tipo === 'Lacre loja' || tipo === 'Ultimo lacre') {
    var n = 0;
    if (tipo === 'Ultimo lacre') n = viagem.lojas.length;
    else if (p.loja) { viagem.lojas.forEach(function (l, i) { if (l.loja === String(p.loja)) n = i + 1; }); }   // pela loja: se a lista mudou, a foto não vai para a loja errada
    else n = Number(p.ordem);
    if (!(n >= 1 && n <= viagem.lojas.length)) return {ok: false, erro: 'loja'};
    if (tipo === 'Lacre loja' && n >= viagem.lojas.length) return {ok: false, erro: 'loja'};   // a última loja usa "Ultimo lacre"
    loja = viagem.lojas[n - 1].loja; ordem = n;
  }
  var lacre = String(p.lacre || '').replace(/[^0-9A-Za-z-]/g, '').slice(0, 40);
  if (LACRE_OBRIGATORIO[tipo] && !lacre) return {ok: false, erro: 'lacre'};
  var lat = Number(p.latitude), lon = Number(p.longitude), prec = Number(p.precisao_m);
  var semFoto = !!SEM_FOTO[tipo];
  if (!semFoto && (p.latitude === '' || p.longitude === '' || p.latitude == null || p.longitude == null || !isFinite(lat) || !isFinite(lon) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0))) return {ok: false, erro: 'local'};
  var cache = CacheService.getScriptCache(), chaveLimite = 'n_' + sess.usuario + '_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMddHH');
  if (Number(cache.get(chaveLimite) || 0) >= 40) return {ok: false, erro: 'limite'};   // no máximo 40 envios por hora por usuário
  var bytes = null;
  if (!semFoto) {
    if (String(p.foto || '').length > MAX_FOTO * 1.4) return {ok: false, erro: 'foto'};
    bytes = Utilities.base64Decode(String(p.foto || ''));
    if (bytes.length < 1000 || bytes.length > MAX_FOTO || !assinaturaImagem(bytes)) return {ok: false, erro: 'foto'};
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return {ok: false, erro: 'ocupado'};   // antes de criar a foto: não sobra arquivo sem linha
  try {
    // repetido (mesma viagem, mesmo tipo, mesma loja): não grava de novo nem cria outra foto
    var ja = (feitosHoje([idv])[idv] || []).some(function (f) { return f.tipo === tipo && (tipo !== 'Lacre loja' || f.loja === loja); });   // lacre de loja repete por loja; os demais, por viagem e tipo
    if (ja) return {ok: true, repetido: true};
    if (tipo === 'Volta' && !(feitosHoje([idv])[idv] || []).some(function (f) { return f.tipo === 'Ultimo lacre'; })) return {ok: false, erro: 'sem_ultimo_lacre'};
    cache.put(chaveLimite, String(Number(cache.get(chaveLimite) || 0) + 1), 3600);
    var ensaio = ehEnsaio(idv), agora = new Date();
    var carimbo = Utilities.formatDate(agora, TZ, 'dd/MM/yyyy HH:mm:ss');
    var link = '', mapa = '';
    if (!semFoto) {
      var nome = (ensaio ? 'ensaio_' : '') + tipo.toLowerCase().replace(/ /g, '-') + '_' + idv + (ordem ? '_' + ordem : '') + '_' + Utilities.formatDate(agora, TZ, 'yyyyMMdd-HHmmss') + '.jpg';
      var arq = DriveApp.getFolderById(props().getProperty('PASTA_ID')).createFile(Utilities.newBlob(bytes, 'image/jpeg', nome));
      link = 'https://drive.google.com/file/d/' + arq.getId() + '/view';
      mapa = 'https://maps.google.com/?q=' + lat + ',' + lon;
    }
    var cliente = Number(p.cliente_ms) || 0;
    var desvio = cliente ? Math.round((cliente - agora.getTime()) / 1000) : '';
    var aba = planilha().getSheetByName(ensaio ? ABA_ENSAIO : ABA_RESP);
    var cab = garantirCabecalho(aba, COLUNAS);
    var valores = {servidor_em: carimbo, usuario: sess.usuario, momento: MOMENTO[tipo], id_viagem: idv, lacre: lacre ? "'" + lacre : '', foto_url: link,   // apóstrofo: a planilha guarda como texto e não come o zero da frente
      latitude: semFoto ? '' : lat, longitude: semFoto ? '' : lon, precisao_m: semFoto ? '' : (isFinite(prec) ? Math.round(prec) : ''),
      cliente_em: cliente ? Utilities.formatDate(new Date(cliente), TZ, 'dd/MM/yyyy HH:mm:ss') : '', desvio_s: desvio, mapa: mapa,
      papel: sess.papel, tipo: tipo, loja: loja, ordem: ordem};
    aba.appendRow(cab.map(function (c) { return valores[c] === undefined ? '' : valores[c]; }));
  } finally { lock.releaseLock(); }
  return {ok: true, servidor_em: carimbo};
}

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    if (p.acao === 'ping') return resp({ok: true, servidor_ms: Date.now()});
    if (p.acao === 'login') return resp(login(p));
    if (p.acao === 'entrar_placa') return resp(entrarPlaca(p));
    var sess = validar(p.token);
    if (!sess) return resp({ok: false, erro: 'sessao'});
    if (p.acao === 'viagens') return resp(viagens(sess));
    if (p.acao === 'enviar') return resp(enviar(p, sess));
    return resp({ok: false, erro: 'acao'});
  } catch (err) {
    console.error(String(err && err.stack || err));   // aparece em Execuções, no registro da execução
    return resp({ok: false, erro: 'falha', detalhe: String(err && err.message || err).slice(0, 160)});
  }
}
