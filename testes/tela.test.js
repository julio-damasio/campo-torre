'use strict';
/* Teste de ponta a ponta: a página real (index.html) falando com o campo_api.gs real, dentro do ambiente falso do Apps Script. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { criar } = require('./gs_falso');
const RAIZ = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '/tmp/campo-shots';
fs.mkdirSync(SHOTS, { recursive: true });

(async () => {
  const g = criar({ agora: Date.now() });
  g.iniciar();
  const d = g.ctx.Utilities.formatDate(new Date(g.relogio.agora), 'America/Sao_Paulo', 'dd/MM/yyyy'), at = d + ' 06:00:00';
  g.gravarViagens([
    [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '1', 'Loja 101'], [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '2', 'Loja 102'], [at, d, '1027301226', 'CDJ', '1027', 'ABC1D23', '', '06:00', '3', 'Loja 103'],
    [at, d, '9301226', 'CDS', '9', 'DEF4G56', 'XYZ9K88', '06:30', '1', 'Loja 201'], [at, d, '9301226', 'CDS', '9', 'DEF4G56', 'XYZ9K88', '06:30', '2', 'Loja 202'],
    [at, d, '1151301226', 'CDA', '1151', '', '', '07:00', '1', 'Loja 301'] ]);
  g.props.ENSAIO_IDS = '9301226';
  let corrida = 0, falhar = false;
  const srv = http.createServer((q, r) => {
    const f = path.join(RAIZ, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (q.url.startsWith('/config.js')) { r.setHeader('content-type', 'text/javascript'); return r.end("var CAMPO_CONFIG={API_URL:'https://api.exemplo.test/exec'};"); }
    if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', f.endsWith('.html') ? 'text/html' : 'text/javascript'); r.end(fs.readFileSync(f));
  }).listen(0);
  const porta = srv.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const erros = [];
  for (const esquema of ['light', 'dark']) {
    if (esquema === 'dark') { const a = g.planilha().getSheetByName('Respostas'); a.v = [a.v[0]]; g.arquivos.length = 0; g.limparCache(); }
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 1, permissions: ['camera', 'geolocation'], geolocation: { latitude: -23.5985, longitude: -46.8068, accuracy: 12 }, colorScheme: esquema });
    await ctx.route('https://api.exemplo.test/exec', async (rota) => {
      corrida++;
      if (falhar) return rota.abort();
      const corpo = JSON.parse(rota.request().postData());
      g.limparCache();
      await rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(g.chamar(corpo)) });
    });
    await ctx.route('**/*tesseract*', (r) => r.abort());
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erros.push(esquema + ': ' + e.message));
    p.on('dialog', (x) => x.dismiss());
    const tirar = async () => { await p.waitForSelector('#tirar:not([disabled])', { timeout: 8000 }); await p.click('#tirar'); await p.waitForSelector('#acoes:not(.hide)'); };
    const lacre = async (n) => { await p.waitForSelector('#lacre:visible'); await p.fill('#lacre', n); };
    const linhas = (aba) => g.planilha().getSheetByName(aba).v.length - 1;

    await p.goto(`http://localhost:${porta}/`);
    await p.screenshot({ path: `${SHOTS}/${esquema}-1-inicio.png` });

    // ---- manobrista
    await p.click('#bm'); await p.fill('#u', 'x1'); await p.click('#ent');
    await p.waitForSelector('.err'); assert.match(await p.textContent('.err'), /só com letras/);
    await p.fill('#u', 'Ana Teste'); await p.click('#ent');
    await p.waitForSelector('.lin'); assert.strictEqual(await p.locator('.lin').count(), 3, 'manobrista vê as 3 viagens');
    await p.screenshot({ path: `${SHOTS}/${esquema}-2-lista-manobrista.png` });
    await p.locator('.lin', { hasText: 'ABC1D23' }).click();
    assert.ok(await p.locator('#a3').isDisabled(), 'volta só liga depois do último lacre');
    await p.screenshot({ path: `${SHOTS}/${esquema}-3-acoes.png` });
    await p.click('#a1'); await tirar();
    if (esquema === 'light') await p.screenshot({ path: `${SHOTS}/${esquema}-4-foto-encosta.png` });
    const antes = linhas('Respostas');
    await p.click('#enviar');
    assert.match(await p.textContent('#msg'), /número da doca/, 'doca obrigatória');
    await p.fill('#doca', '9');
    await p.screenshot({ path: `${SHOTS}/${esquema}-4b-doca.png` });
    await p.click('#enviar');
    await p.waitForFunction(() => document.querySelector('#a1') && document.querySelector('#a1').textContent.includes('Encosta registrada'));
    await p.waitForTimeout(500);
    if (esquema === 'light') assert.strictEqual(linhas('Respostas'), antes + 1, 'encosta gravada');
    await p.click('#a2'); await tirar(); await lacre('98747');
    await p.screenshot({ path: `${SHOTS}/${esquema}-5-foto-lacre.png` });
    await p.click('#enviar'); await p.waitForFunction(() => document.querySelector('#a2') && document.querySelector('#a2').disabled);
    // sair e entrar como motorista
    await p.click('#vol'); await p.click('#sair');
    await p.click('#bd'); await p.fill('#pl', 'zzz0z00'); await p.click('#ent'); await p.waitForSelector('.err'); assert.match(await p.textContent('.err'), /Não há viagem/);
    await p.fill('#pl', 'abc1d23'); await p.click('#ent');
    await p.waitForSelector('.passo'); assert.strictEqual(await p.locator('.passo').count(), 3);
    await p.screenshot({ path: `${SHOTS}/${esquema}-6-motorista.png` });
    // lacre da loja 1, com a internet caindo no meio: entra na fila e sai sozinho
    await p.click('[data-i="1"]'); await tirar(); await lacre('5001');
    falhar = true; await p.click('#enviar'); await p.waitForSelector('.fila');
    await p.screenshot({ path: `${SHOTS}/${esquema}-7-fila.png` });
    falhar = false;
    await p.waitForFunction(() => !document.querySelector('.fila'), null, { timeout: 25000 });
    await p.click('[data-i="2"]'); await tirar(); await lacre('5002'); await p.click('#enviar');
    await p.waitForSelector('[data-u="1"]'); await p.click('[data-u="1"]'); await tirar(); await lacre('5009'); await p.click('#enviar');
    await p.waitForSelector('.passo.feito >> nth=2'); await p.waitForFunction(() => document.body.textContent.includes('Aguardando o manobrista'));
    await p.click('#sair');
    // manobrista confirma a volta
    await p.click('#bm'); await p.fill('#u', 'Ana Teste'); await p.click('#ent');
    await p.locator('.lin', { hasText: 'ABC1D23' }).click(); await p.waitForSelector('#a3:not([disabled])');
    await p.click('#a3'); await p.waitForFunction(() => document.querySelector('#a3') && document.querySelector('#a3').textContent.includes('Volta confirmada'));
    await p.screenshot({ path: `${SHOTS}/${esquema}-8-volta.png` });
    // ensaio
    await p.click('#vol'); await p.locator('.lin', { hasText: 'DEF4G56' }).click(); await p.waitForSelector('#ens:not(.hide)');
    await p.screenshot({ path: `${SHOTS}/${esquema}-9-ensaio.png` });
    await ctx.close();
    if (esquema === 'light') {
      const r = g.planilha().getSheetByName('Respostas').v; const cab = r[0];
      const tipos = r.slice(1).map((x) => x[cab.indexOf('tipo')]);
      assert.deepStrictEqual(tipos, ['Encosta', 'Lacre CD', 'Lacre loja', 'Lacre loja', 'Ultimo lacre', 'Volta']);
      assert.strictEqual(linhas('Ensaio'), 0);
      assert.deepStrictEqual(r.slice(1).filter((x) => x[cab.indexOf('lacre')]).map((x) => x[cab.indexOf('lacre')]), ['98747', '5001', '5002', '5009'], 'sem duplicar o lacre da fila');
      console.log('planilha ok:', tipos.join(' > '), '| fotos:', g.arquivos.length);
    }
  }
  await browser.close(); srv.close();
  assert.deepStrictEqual(erros, [], 'erros de script na página');
  console.log('TELA OK · prints em', SHOTS, '· chamadas à API:', corrida);
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
