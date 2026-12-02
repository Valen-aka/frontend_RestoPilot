// Browser integration with Angular's HTTP test backend; no live account or Gemini.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.CLIENT_CHAT_BUILD || 'artifacts/client-chat-app/browser');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

async function testVoiceCancellation(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() { window.recognitionQA = this; this.onstart?.(); }
      abort() { this.onend?.(); }
    };
    window.SpeechSynthesisUtterance = class {};
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ name: 'Voz QA', lang: 'es-PE', localService: true }],
      speak(utterance) { utterance.onstart?.(); setTimeout(() => utterance.onend?.(), 0); },
      cancel() {}, resume() {}, addEventListener() {}, removeEventListener() {},
    } });
  });
  const history = '/api/ia/conversaciones';
  const command = 'Quiero cancelar mi pedido número 42.';
  const summary = 'Cancelar pedido #42 de Central. Para cancelar el pedido, di «confirmo».';
  await page.goto(url);
  await page.getByRole('button', { name: 'Abrir asistente', exact: true }).click();
  await page.evaluate(history => window.clientQA.http.expectOne(history).flush([]), history);
  await page.getByRole('button', { name: 'Voz', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar conversación', exact: true }).click();
  const dictate = async transcript => {
    await page.waitForFunction(() => window.recognitionQA && window.recognitionQA !== window.lastRecognitionQA);
    await page.evaluate(transcript => {
      const recognition = window.lastRecognitionQA = window.recognitionQA;
      recognition.onresult({ results: [{ 0: { transcript }, isFinal: true }] });
      recognition.onend();
    }, transcript);
  };
  const prepare = async confirmation => {
    const message = await page.evaluate(({ history, summary, confirmation }) => {
      const req = window.clientQA.http.expectOne(request => request.url === history + '/mensajes' && request.method === 'POST');
      req.flush({ conversacionId: 'chat-42', confirmacion: confirmation, resumenConfirmacion: summary,
        respuesta: { estado: 'ANSWER', mensaje: summary, pedidoId: 42 } });
      return req.request.body.mensaje;
    }, { history, summary, confirmation });
    assert.equal(message, command);
  };
  await dictate(command);
  await prepare('confirm-42');
  await page.getByRole('button', { name: 'Confirmar cancelación', exact: true }).waitFor();
  await dictate('Sí, cancélalo.');
  await page.evaluate(history => {
    const http = window.clientQA.http;
    const url = history + '/chat-42/confirmaciones/confirm-42';
    http.expectNone(request => request.url === url && request.method === 'DELETE');
    http.expectOne({ method: 'POST', url }).flush({ estado: 'ANSWER', mensaje: 'Tu pedido #42 se canceló.', pedidoId: 42 });
  }, history);
  await page.getByText('Tu pedido #42 se canceló.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await page.getByRole('textbox', { name: 'Mensaje para el asistente' }).fill(command);
  await page.getByRole('button', { name: 'Enviar mensaje', exact: true }).click();
  await prepare('discard-42');
  await page.getByRole('button', { name: 'Conservar pedido', exact: true }).click();
  await page.evaluate(history => {
    const http = window.clientQA.http;
    const url = history + '/chat-42/confirmaciones/discard-42';
    http.expectNone(request => request.url === url && request.method === 'POST');
    http.expectOne({ method: 'DELETE', url }).flush(null, { status: 204, statusText: 'No Content' });
    http.verify();
  }, history);
  await page.getByText('Descartaste la solicitud. Tu pedido sigue sin cancelarse.', { exact: true }).waitFor();
  await page.close();
  console.log('OK confirmación dictada y descarte usan operaciones distintas');
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    if (process.argv.includes('--cancelacion-voz')) {
      await testVoiceCancellation(browser, `http://127.0.0.1:${server.address().port}`);
      return;
    }
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByRole('button', { name: 'Abrir asistente', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Mensaje para el asistente' });
    const send = page.getByRole('button', { name: 'Enviar mensaje', exact: true });
    const select = async name => {
      await page.getByRole('button', { name: 'Cambiar restaurante', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Restaurante inactivo', exact: true }).count(), 0);
      await page.getByRole('button', { name, exact: true }).click();
    };
    await input.fill('Mi ultimo pedido');
    await input.press('Enter');
    const account = await page.evaluate(() => {
      const req = window.clientQA.http.expectOne('/api/ia/cliente/chat');
      req.flush({ estado: 'ANSWER', mensaje: 'Tu pedido propio' });
      return req.request.body.restauranteId;
    });
    assert.equal(account, null);
    await page.getByText('Tu pedido propio', { exact: true }).waitFor();
    assert.equal(await page.getByRole('link', { name: /^Ver pedido/ }).count(), 0);
    await input.fill('Opciones veganas');
    await send.click();
    await page.evaluate(() => window.clientQA.http.expectOne('/api/ia/cliente/chat').flush({
      estado: 'CLARIFICATION_REQUIRED', mensaje: 'Selecciona un restaurante para consultar la carta.'
    }));
    await page.getByRole('button', { name: 'Restaurante uno', exact: true }).click();
    await page.evaluate(() => {
      const req = window.clientQA.http.expectOne('/api/ia/cliente/chat');
      if (req.request.body.restauranteId !== 1 || req.request.body.mensaje !== 'Opciones veganas') throw new Error('No retoma consulta');
      req.flush({ estado: 'ANSWER', mensaje: 'Consulta retomada' });
    });
    await input.fill('  Opciones veganas  ');
    await send.click();
    assert(await send.isDisabled());
    const request = await page.evaluate(() => {
      const req = window.clientQA.http.expectOne('/api/ia/cliente/chat');
      const details = { method: req.request.method, body: req.request.body, auth: req.request.headers.get('Authorization') };
      req.flush({ estado: 'ANSWER', mensaje: 'Opciones del restaurante uno', datos: null, pedidoId: 42 });
      return details;
    });
    assert.deepEqual(request, { method: 'POST', body: { mensaje: 'Opciones veganas', restauranteId: 1 }, auth: 'Bearer qa-token' });
    await page.getByText('Opciones del restaurante uno', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.clientQA.chat().messages().at(-1).asistente.pedidoId), 42);
    const orderLink = page.getByRole('link', { name: 'Ver pedido 42', exact: true });
    assert.equal(await orderLink.getAttribute('href'), '/cliente/pedido?pedidoId=42');
    await page.setViewportSize({ width: 390, height: 844 });
    await orderLink.click();
    await page.waitForURL('**/cliente/pedido?pedidoId=42');
    await page.locator('rp-chat-panel').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Abrir asistente', exact: true }).click();
    console.log('OK cuenta sin restaurante, seleccion contextual, POST autenticado y pedidoId conservado');
    for (const estado of ['CLARIFICATION_REQUIRED', 'NO_DATA']) {
      await input.fill('Consulta ' + estado);
      await send.click();
      await page.evaluate(estado => window.clientQA.http.expectOne('/api/ia/cliente/chat').flush({ estado, mensaje: 'Respuesta ' + estado }), estado);
      await page.getByText('Respuesta ' + estado, { exact: true }).waitFor();
    }
    for (const status of [400, 401, 403, 429, 502, 503, 500]) {
      await input.fill('Consulta ' + status);
      await send.click();
      await page.evaluate(status => window.clientQA.http.expectOne('/api/ia/cliente/chat').flush({ message: 'PRIVATE SERVER DETAIL' }, { status, statusText: 'Test error' }), status);
      await page.getByRole('alert').waitFor();
      assert.equal(await input.inputValue(), '');
      assert(!(await page.getByRole('alert').innerText()).includes('PRIVATE'));
    }
    console.log('OK estados de respuesta y errores HTTP mantienen el campo vacio');
    for (const body of [null, {}, { estado: 'UNKNOWN', mensaje: 'Incorrecto' }, { estado: 'ANSWER', mensaje: '' }, { estado: 'ANSWER', mensaje: 'Incorrecto', pedidoId: -1 }, { estado: 'ANSWER', mensaje: 'Incorrecto', datos: { inesperado: true } }]) {
      await input.fill('Validar contrato');
      await send.click();
      await page.evaluate(body => window.clientQA.http.expectOne('/api/ia/cliente/chat').flush(body), body);
      await page.getByText('El asistente devolvió una respuesta no válida. Inténtalo de nuevo.', { exact: true }).waitFor();
      assert.equal(await input.inputValue(), '');
    }
    await input.fill('Consulta pendiente');
    await send.click();
    await page.evaluate(() => { window.pendingQA = window.clientQA.http.expectOne('/api/ia/cliente/chat'); });
    await page.evaluate(() => window.clientQA.chat().restaurant.setValue(2));
    assert(await page.evaluate(() => window.pendingQA.cancelled));
    assert((await page.evaluate(() => window.clientQA.chat().messages().length)) > 0);
    await input.fill('');
    await input.fill('Carta del segundo restaurante');
    await send.click();
    assert.equal(await page.evaluate(() => {
      const req = window.clientQA.http.expectOne('/api/ia/cliente/chat');
      req.flush({ estado: 'ANSWER', mensaje: 'Carta del segundo local' });
      return req.request.body.restauranteId;
    }), 2);
    console.log('OK respuestas inválidas y cancelación al cambiar de restaurante');
    await page.evaluate(() => window.clientQA.session.set({ subject: 'qa2', role: 'CLIENTE', accessToken: 'qa-refreshed', expiresAt: Date.now() + 3600000 }));
    await page.getByRole('button', { name: 'Abrir asistente', exact: true }).click();
    await select('Restaurante uno');
    await input.fill('Nueva sesión');
    await send.click();
    assert.equal(await page.evaluate(() => {
      window.pendingQA = window.clientQA.http.expectOne('/api/ia/cliente/chat');
      return window.pendingQA.request.headers.get('Authorization');
    }), 'Bearer qa-refreshed');
    await page.evaluate(() => window.clientQA.session.set(null));
    await page.locator('rp-chat-panel').waitFor({ state: 'detached' });
    assert(await page.evaluate(() => window.pendingQA.cancelled));
    const invalid = await page.evaluate(() => {
      const qa = window.clientQA;
      let rejected = 0;
      const send = (mensaje, restauranteId) => qa.service.send({ mensaje, restauranteId }).subscribe({ error: () => rejected++ });
      send('Sin sesión', 1);
      qa.session.set({ subject: 'qa', role: 'CLIENTE', accessToken: 'qa', expiresAt: Date.now() - 1 });
      send('Expirada', 1);
      qa.session.set({ subject: 'qa', role: 'DUENO', accessToken: 'qa', expiresAt: Date.now() + 60000 });
      send('Otro rol', 1);
      qa.session.set({ subject: 'qa', role: 'CLIENTE', accessToken: 'qa', expiresAt: Date.now() + 60000 });
      send('  ', 1); send('a'.repeat(2001), 1); send('Consulta', 0); send('Consulta', 1.5);
      qa.http.verify();
      return rejected;
    });
    assert.equal(invalid, 7);
    assert.deepEqual(errors, []);
    console.log('OK token actualizado, cierre de sesión y solicitudes inválidas sin HTTP');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
