'use strict';
/* Leitura do número do lacre: com o leitor de código de barras do aparelho (simulado aqui) o campo vem preenchido; sem leitura, fica livre para digitar. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
(async () => {
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/config.js')) { r.setHeader('content-type', 'text/javascript'); return r.end('var CAMPO_CONFIG={API_URL:""};'); }   // modo teste, dados fictícios
    const f = path.join(__dirname, '..', q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', f.endsWith('.html') ? 'text/html' : 'text/javascript'); r.end(fs.readFileSync(f));
  }).listen(0);
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  for (const [nome, leitor, esperado] of [['barras', 'return [{ rawValue: "0094507" }];', '0094507'], ['barras com lixo', 'return [{ rawValue: "AB" }, { rawValue: "*0094507*" }];', '0094507'], ['sem leitura', 'return [];', '']]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, permissions: ['camera', 'geolocation'], geolocation: { latitude: -23.5, longitude: -46.8, accuracy: 10 } });
    await ctx.route(/jsdelivr|fonts\./, (r) => r.abort());
    await ctx.addInitScript(`window.BarcodeDetector = class { static getSupportedFormats() { return Promise.resolve(['code_128', 'ean_13']); } detect() { ${leitor.replace('return', 'return Promise.resolve(') .replace(/;$/, ');')} } };`);
    const p = await b.contexts()[0] && await ctx.newPage();
    await p.goto(`http://localhost:${srv.address().port}/`);
    await p.click('#bm'); await p.fill('#u', 'x'); await p.fill('#s', 'y'); await p.click('#ent');
    await p.locator('.lin').first().click(); await p.click('#a2');
    assert.ok(await p.locator('#guia').isVisible(), 'moldura visível na câmera do lacre');
    await p.waitForSelector('#tirar:not([disabled])', { timeout: 8000 }); await p.click('#tirar'); await p.waitForSelector('#lacreBox:not(.hide)');
    await p.waitForFunction(() => !/Lendo/.test(document.getElementById('lacreDica').textContent), null, { timeout: 40000 });
    const v = await p.inputValue('#lacre');
    assert.strictEqual(v, esperado, nome);
    console.log('ok:', nome, '->', JSON.stringify(v), '|', await p.textContent('#lacreDica'));
    // câmera do próprio celular: foto de agora entra e é lida; foto antiga (galeria) é recusada
    await p.click('#refazer'); await p.waitForSelector('#nativaBtn');
    const foto = await p.screenshot(), velha = path.join(require('os').tmpdir(), 'velha.png');
    fs.writeFileSync(velha, foto); fs.utimesSync(velha, new Date(Date.now() - 3600e3), new Date(Date.now() - 3600e3));
    await p.setInputFiles('#nativa', velha);
    assert.match(await p.textContent('#msg'), /não é de agora/, 'foto antiga recusada');
    await p.setInputFiles('#nativa', { name: 'nova.png', mimeType: 'image/png', buffer: foto });
    await p.waitForFunction(() => /Foto lida: .*câmera do celular/.test(document.getElementById('lacreTam').textContent), null, { timeout: 15000 });
    await p.waitForFunction(() => !/Lendo/.test(document.getElementById('lacreDica').textContent), null, { timeout: 40000 });
    assert.strictEqual(await p.inputValue('#lacre'), esperado, nome + ' (câmera do celular)');
    console.log('ok: câmera do celular,', nome);
    await ctx.close();
  }
  await b.close(); srv.close();
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
