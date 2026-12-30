'use strict';
const test = require('node:test'), assert = require('node:assert');
const { criar } = require('./gs_falso');

const FOTO = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(2000, 7)]).toString('base64');
const dataHoje = (g) => g.ctx.Utilities.formatDate(new Date(g.relogio.agora), 'America/Sao_Paulo', 'dd/MM/yyyy');

function montar() {
  const g = criar({ agora: Date.UTC(2026, 11, 30, 15, 0, 0) });   // 30/12/2026 12:00 em São Paulo
  g.iniciar();
  const d = dataHoje(g), at = d + ' 11:50:00';
  // atualizado_em, data, id_viagem, cd, rota, placa_i, placa_ii, prev_carregamento, ordem_parada, loja
  g.gravarViagens([
    [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '1', 'Loja 101'],
    [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '2', 'Loja 102'],
    [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '3', 'Loja 103'],
    [at, d, '9301226', 'CDS', '9', 'DEF4G56', 'XYZ9K88', '06:30', '1', 'Loja 201'],
    [at, d, '9301226', 'CDS', '9', 'DEF4G56', 'XYZ9K88', '06:30', '2', 'Loja 202'],
    [at, d, '1151301226', 'CDA', '1151', '', '', '07:00', '1', 'Loja 301'],
    [at, '29/12/2026', '1127291226', 'CDJ', '1127', 'OLD1A11', '', '06:00', '1', 'Loja 401'],
  ]);
  return g;
}
const mano = (g) => g.chamar({ acao: 'login', usuario: 'Ana Teste' }).token;
const moto = (g, placa) => g.chamar({ acao: 'entrar_placa', placa }).token;
const gps = { latitude: -23.59, longitude: -46.8, precisao_m: 11, cliente_ms: 1 };
const env = (g, token, extra) => g.chamar(Object.assign({ acao: 'enviar', token, foto: FOTO }, gps, extra));
const linhas = (g, aba) => (g.planilha().getSheetByName(aba).v.length - 1);

test('prepararV2 cria as abas e é repetível sem perder dados', () => {
  const g = criar(); g.iniciar();
  const ss = g.planilha();
  assert.deepStrictEqual(ss.getSheetByName('Viagens do dia').v[0].slice(0, 3), ['atualizado_em', 'data', 'id_viagem']);
  assert.ok(ss.getSheetByName('Ensaio'));
  const resp = ss.getSheetByName('Respostas');
  assert.strictEqual(resp.v[0].slice(0, 12).join(), 'servidor_em,usuario,momento,id_viagem,lacre,foto_url,latitude,longitude,precisao_m,cliente_em,desvio_s,mapa');
  resp.appendRow(['x']); g.ctx.prepararV2();
  assert.strictEqual(resp.v.length, 2); assert.strictEqual(resp.v[0].length, 17);
});

test('cabeçalho antigo de 12 colunas ganha as 4 novas no fim, sem mexer nas antigas', () => {
  const g = criar(); g.iniciar();
  const resp = g.planilha().getSheetByName('Respostas'); resp.v[0] = resp.v[0].slice(0, 12);
  g.ctx.prepararV2();
  assert.deepStrictEqual(resp.v[0].slice(12), ['papel', 'tipo', 'loja', 'ordem', 'doca']);
});

test('manobrista entra só com o nome; nome vazio, com número, fórmula ou "placa:" não entra', () => {
  const g = montar();
  const r = g.chamar({ acao: 'login', usuario: '  Ana   Teste ' });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.usuario, 'Ana Teste');
  for (const ruim of ['', 'a', 'm01', '=SOMA(A1)', 'placa:ABC1D23', 'Ana|x', 'x'.repeat(41)]) assert.strictEqual(g.chamar({ acao: 'login', usuario: ruim }).erro, 'nome', ruim);
});

test('motorista entra só com a placa: placa_i, placa_ii, minúscula e com traço', () => {
  const g = montar();
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'abc1d23' }).ok, true);
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'XYZ-9K88' }).ok, true);
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'ZZZ0Z00' }).erro, 'sem_viagem');
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: '123' }).erro, 'placa');
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'OLD1A11' }).erro, 'sem_viagem', 'viagem de ontem não vale hoje');
});

test('varredura de placas é barrada (5 por placa e 100 no total)', () => {
  const g = montar();
  for (let i = 0; i < 5; i++) g.chamar({ acao: 'entrar_placa', placa: 'ZZZ0Z00' });
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'ZZZ0Z00' }).erro, 'bloqueado');
  assert.strictEqual(g.chamar({ acao: 'entrar_placa', placa: 'ABC1D23' }).ok, true, 'outra placa segue livre');
  const g2 = montar();
  for (let i = 0; i < 100; i++) g2.chamar({ acao: 'entrar_placa', placa: 'Q' + String(1000000 + i).slice(1) });
  assert.strictEqual(g2.chamar({ acao: 'entrar_placa', placa: 'ABC1D23' }).erro, 'bloqueado');
});

test('lista do dia: manobrista vê tudo de hoje; motorista só a sua placa; lojas em ordem', () => {
  const g = montar();
  const m = g.chamar({ acao: 'viagens', token: mano(g) });
  assert.deepStrictEqual(m.viagens.map((v) => v.id).sort(), ['1027301226', '1151301226', '9301226']);
  const v1 = m.viagens.filter((v) => v.id === '1027301226')[0];
  assert.deepStrictEqual(v1.lojas.map((x) => x.loja), ['Loja 101', 'Loja 102', 'Loja 103']);
  assert.strictEqual(m.viagens.filter((v) => v.id === '1151301226')[0].placa_i, '', 'sem placa aparece para o manobrista');
  const d = g.chamar({ acao: 'viagens', token: moto(g, 'XYZ9K88') });
  assert.deepStrictEqual(d.viagens.map((v) => v.id), ['9301226']);
  assert.strictEqual(m.atualizado_em.endsWith('11:50:00'), true);
});

test('token adulterado ou vencido cai na hora', () => {
  const g = montar(); const t = mano(g);
  assert.strictEqual(g.chamar({ acao: 'viagens', token: t.slice(0, -3) + 'abc' }).erro, 'sessao');
  assert.strictEqual(g.chamar({ acao: 'viagens', token: 'lixo' }).erro, 'sessao');
  const tm = moto(g, 'ABC1D23');
  g.avancar(15 * 3600 * 1000);
  assert.strictEqual(g.chamar({ acao: 'viagens', token: tm }).erro, 'sessao');
});

test('permissões: manobrista não manda lacre de loja; motorista não manda encosta', () => {
  const g = montar();
  assert.strictEqual(env(g, mano(g), { tipo: 'Lacre loja', id_viagem: '1027301226', ordem: 1, lacre: '111' }).erro, 'permissao');
  assert.strictEqual(env(g, moto(g, 'ABC1D23'), { tipo: 'Encosta', id_viagem: '1027301226' }).erro, 'permissao');
});

test('número de viagem fora da lista (ou de outra placa) é recusado e nada é gravado', () => {
  const g = montar();
  assert.strictEqual(env(g, mano(g), { tipo: 'Encosta', id_viagem: '9158161811' }).erro, 'viagem');
  assert.strictEqual(env(g, mano(g), { tipo: 'Encosta', id_viagem: '1127291226' }).erro, 'viagem', 'viagem de ontem');
  assert.strictEqual(env(g, moto(g, 'ABC1D23'), { tipo: 'Lacre loja', id_viagem: '9301226', ordem: 1, lacre: '1' }).erro, 'viagem', 'viagem de outra placa');
  assert.strictEqual(linhas(g, 'Respostas'), 0); assert.strictEqual(g.arquivos.length, 0);
});

test('jornada completa: encosta, lacre do CD, lacre de cada loja, último lacre e volta', () => {
  const g = montar(), M = mano(g), D = moto(g, 'ABC1D23'), id = '1027301226';
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: id }).ok, true);
  assert.strictEqual(env(g, M, { tipo: 'Lacre CD', id_viagem: id }).erro, 'lacre', 'lacre é obrigatório');
  assert.strictEqual(env(g, M, { tipo: 'Lacre CD', id_viagem: id, lacre: '98747' }).ok, true);
  assert.strictEqual(env(g, D, { tipo: 'Lacre loja', id_viagem: id, ordem: 1, lacre: '5001' }).ok, true);
  assert.strictEqual(env(g, D, { tipo: 'Lacre loja', id_viagem: id, ordem: 3, lacre: '5003' }).erro, 'loja', 'a última loja usa o último lacre');
  assert.strictEqual(env(g, D, { tipo: 'Lacre loja', id_viagem: id, ordem: 2, lacre: '5002' }).ok, true);
  assert.strictEqual(g.chamar({ acao: 'enviar', token: M, tipo: 'Volta', id_viagem: id }).erro, 'sem_ultimo_lacre');
  assert.strictEqual(env(g, D, { tipo: 'Ultimo lacre', id_viagem: id, lacre: '5009' }).ok, true);
  assert.strictEqual(g.chamar({ acao: 'enviar', token: M, tipo: 'Volta', id_viagem: id }).ok, true, 'volta não exige foto');
  const l = g.planilha().getSheetByName('Respostas').v, cab = l[0], col = (r, c) => r[cab.indexOf(c)];
  assert.strictEqual(l.length - 1, 6); assert.strictEqual(g.arquivos.length, 5);
  assert.strictEqual(col(l[2], 'momento'), 'Liberação', 'a Torre de hoje continua lendo a liberação');
  assert.strictEqual(col(l[2], 'lacre'), '98747');
  assert.strictEqual(col(l[4], 'loja'), 'Loja 102'); assert.strictEqual(col(l[4], 'ordem'), 2);
  assert.strictEqual(col(l[5], 'loja'), 'Loja 103'); assert.strictEqual(col(l[5], 'tipo'), 'Ultimo lacre');
  assert.strictEqual(col(l[6], 'momento'), 'Retorno', 'a Torre já lê Retorno como chegada ao CD'); assert.strictEqual(col(l[6], 'papel'), 'manobrista'); assert.strictEqual(col(l[6], 'foto_url'), '');
  assert.strictEqual(col(l[1], 'usuario'), 'Ana Teste'); assert.strictEqual(col(l[3], 'usuario'), 'placa:ABC1D23');
  const v = g.chamar({ acao: 'viagens', token: D }).viagens[0];
  assert.deepStrictEqual(v.feitos.map((f) => f.tipo).sort(), ['Encosta', 'Lacre CD', 'Lacre loja', 'Lacre loja', 'Ultimo lacre', 'Volta']);
});

test('reenvio do mesmo registro não duplica linha nem foto', () => {
  const g = montar(), M = mano(g);
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226' }).ok, true);
  const r = env(g, M, { tipo: 'Encosta', id_viagem: '9301226' });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.repetido, true);
  assert.strictEqual(linhas(g, 'Respostas'), 1); assert.strictEqual(g.arquivos.length, 1);
});

test('foto inválida, sem GPS e limite por hora', () => {
  const g = montar(), M = mano(g);
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226', foto: 'AAAA' }).erro, 'foto');
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226', latitude: 0, longitude: 0 }).erro, 'local');
  assert.strictEqual(linhas(g, 'Respostas'), 0);
  g.ctx.CacheService.getScriptCache().put('n_Ana Teste_' + g.ctx.Utilities.formatDate(new Date(g.relogio.agora), 'America/Sao_Paulo', 'yyyyMMddHH'), '40', 3600);
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226' }).erro, 'limite');
});

test('ensaio: grava na aba Ensaio, a aba Respostas fica intacta, e a lista marca ensaio', () => {
  const g = montar(), M = mano(g);
  g.props.ENSAIO_IDS = '9301226, 1151301226';
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226' }).ok, true);
  assert.strictEqual(linhas(g, 'Respostas'), 0); assert.strictEqual(linhas(g, 'Ensaio'), 1);
  assert.ok(g.arquivos[0].nome.startsWith('ensaio_'));
  const v = g.chamar({ acao: 'viagens', token: M }).viagens;
  assert.strictEqual(v.filter((x) => x.id === '9301226')[0].ensaio, true);
  assert.strictEqual(v.filter((x) => x.id === '9301226')[0].feitos.length, 1, 'o ensaio aparece como feito para a própria tela');
  assert.strictEqual(v.filter((x) => x.id === '1027301226')[0].ensaio, false);
});

test('linhas antigas do app (sem coluna tipo) contam como feitas', () => {
  const g = montar(); const resp = g.planilha().getSheetByName('Respostas');
  const d = dataHoje(g);
  const cab = resp.v[0], l = cab.map(() => '');
  l[cab.indexOf('servidor_em')] = d + ' 07:00:00'; l[cab.indexOf('momento')] = 'Liberação'; l[cab.indexOf('id_viagem')] = '1027301226'; l[cab.indexOf('lacre')] = '111';
  resp.appendRow(l);
  const f = g.chamar({ acao: 'viagens', token: mano(g) }).viagens.filter((v) => v.id === '1027301226')[0].feitos;
  assert.strictEqual(f[0].tipo, 'Lacre CD');
});

test('a lista só vale para hoje e muda quando a Torre grava de novo (cache de 20 s)', () => {
  const g = montar(), M = mano(g);
  const d = dataHoje(g);
  assert.strictEqual(g.chamar({ acao: 'viagens', token: M }).viagens.length, 3);
  const aba = g.planilha().getSheetByName('Viagens do dia');
  aba.appendRow([d + ' 12:05:00', d, '7777301226', 'CDJ', '7777', 'NEW1B22', '', '08:00', '1', 'Loja 9']);
  assert.strictEqual(g.chamar({ acao: 'viagens', token: M }).viagens.length, 3, 'ainda no cache');
  g.avancar(21000);
  assert.strictEqual(g.chamar({ acao: 'viagens', token: M }).viagens.length, 4);
});

test('lacre vai para a loja pelo NOME: se a lista mudou, não cai na loja errada nem some como repetido', () => {
  const g = montar(), D = moto(g, 'ABC1D23'), id = '1027301226';
  assert.strictEqual(env(g, D, { tipo: 'Lacre loja', id_viagem: id, loja: 'Loja 101', ordem: 1, lacre: '1' }).ok, true);
  // a Torre retira a Loja 101 da lista; a Loja 102 passa a ser a 1ª
  const d = dataHoje(g), at = d + ' 12:00:00';
  g.gravarViagens([[at, d, id, 'CDJ', '1027', 'ABC1D23', '', '06:00', '1', 'Loja 102'], [at, d, id, 'CDJ', '1027', 'ABC1D23', '', '06:00', '2', 'Loja 103']]);
  const r = env(g, D, { tipo: 'Lacre loja', id_viagem: id, loja: 'Loja 102', ordem: 1, lacre: '2' });
  assert.strictEqual(r.ok, true); assert.notStrictEqual(r.repetido, true, 'a Loja 102 não é repetida da 101');
  assert.strictEqual(env(g, D, { tipo: 'Lacre loja', id_viagem: id, loja: 'Loja 101', lacre: '3' }).erro, 'loja', 'loja que saiu da lista é recusada');
});

test('limite de envios é por hora de verdade (1 envio a cada 12 min não bloqueia)', () => {
  const g = montar(), M = mano(g);
  for (let i = 0; i < 12; i++) { assert.notStrictEqual(env(g, M, { tipo: 'Encosta', id_viagem: i % 2 ? '9301226' : '1151301226' }).erro, 'limite'); g.avancar(12 * 60000); g.gravarViagens(g.planilha().getSheetByName('Viagens do dia').v.slice(1)); }
});

test('lacre com zero na frente é guardado como texto', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'campo_api.gs'), 'utf8');
  assert.match(src, /lacre: lacre \? "'" \+ lacre : ''/);
});

test('encosta guarda o número da doca como texto; nos outros registros a coluna fica vazia', () => {
  const g = montar(), M = mano(g);
  assert.strictEqual(env(g, M, { tipo: 'Encosta', id_viagem: '9301226', doca: '09' }).ok, true);
  assert.strictEqual(env(g, M, { tipo: 'Lacre CD', id_viagem: '9301226', lacre: '0094507', doca: '9' }).ok, true);
  const v = g.planilha().getSheetByName('Respostas').v, i = v[0].indexOf('doca');
  assert.strictEqual(v[1][i], '09'); assert.strictEqual(v[2][i], '');
});
