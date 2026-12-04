// Browser integration against the Angular HTTP test backend. Uses synthetic data and voice.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve('artifacts/admin-chat-app/browser');
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.resolve(root, url.pathname === '/operacion/asistente' ? 'index.html' : '.' + url.pathname);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

const period = { fechaInicio: '2026-11-01', fechaFin: '2026-11-30', moneda: null };
const reports = [
  { suggestion: /platos se vendieron/, data: { tipo: 'PLATOS', platosMasVendidos: ['Lomo saltado (8 unidades)'] },
    target: page => page.getByRole('table', { name: 'Platos más vendidos' }).getByRole('cell', { name: '8 uds.' }) },
  { suggestion: /fueron los pagos/, data: { tipo: 'PAGOS', moneda: 'PEN', estadoPagos: {
    montoTotal: 120, pedidosPagados: 4, pagosPendientes: 2, metodosPagoUtilizados: { TARJETA: 4 },
  } }, target: page => page.getByRole('table', { name: 'Métodos de pago', exact: true }).getByRole('cell', { name: 'TARJETA' }) },
  { suggestion: /volumen de atención/, data: { tipo: 'ATENCIONES', pedidosAtendidos: 14, reservasCompletadas: 12, volumenAtenciones: 26 },
    target: page => page.getByText('26', { exact: true }) },
  { suggestion: /horas de mayor demanda/, data: { tipo: 'DEMANDA', horariosMayorDemanda: { '12:00 - 13:00': 3, '13:00 - 14:00': 7 } },
    target: page => page.getByRole('region', { name: 'Gráfico de horarios de mayor demanda' }).getByText('13:00 - 14:00', { exact: true }) },
];

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.setDefaultTimeout(8500);
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-25T17:00:00Z'));
    await page.addInitScript(() => {
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      window.SpeechRecognition = class {
        start() { window.reportRecognition = this; this.onstart?.(); }
        stop() { this.onend(); }
        abort() {}
      };
      Object.defineProperty(window, 'speechSynthesis', { value: {
        speak(phrase) { window.reportSpeech = phrase.text; phrase.onstart?.(); },
        getVoices() { return [{ name: 'Voz QA', lang: 'es-PE', localService: true }]; },
        addEventListener() {}, removeEventListener() {}, resume() {}, cancel() {},
      } });
    });
    const url = `http://127.0.0.1:${server.address().port}/operacion/asistente`;
    const loadWorkspace = async () => {
      await page.getByRole('heading', { name: 'Una pregunta. Una mejor perspectiva.' }).waitFor();
      await page.evaluate(() => window.adminChatHttp.expectOne('/restopilot-api/restaurantes/21').flush({
        id: 21, nombre: 'Local activo QA', direccion: '', activo: true, abierto: true,
        aceptaDelivery: true, tieneAtencionFisica: true, horaApertura: null, horaCierre: null
      }));
    };
    const history = records => page.evaluate(records => window.adminChatHttp
      .expectOne('/api/ia/conversaciones?restauranteId=21').flush(records), records);
    await page.goto(url);
    await loadWorkspace();
    await page.getByRole('status').filter({ hasText: 'Local activo QA' }).waitFor();
    assert.equal(await page.locator('rp-chat-panel').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Abrir asistente' }).count(), 0);
    const input = page.getByRole('textbox', { name: 'Mensaje para el asistente' });
    const send = page.getByRole('button', { name: 'Enviar mensaje' });

    const newChat = page.getByRole('button', { name: /Nuevo chat/ });
    const november = { fechaInicio: '2026-11-01', fechaFin: '2026-11-15' };
    const december = { fechaInicio: '2026-12-01', fechaFin: '2026-12-10' };
    const first = '¿Cuál fue el volumen de atención del 1 al 15 de noviembre de 2026?';
    const same = 'Ahora muéstrame los platos más vendidos para el mismo rango';
    const newRange = 'Ahora muéstrame los pagos del 1 al 10 de diciembre de 2026';
    const idText = '11111111-1111-4111-8111-111111111111';
    const idVoice = '22222222-2222-4222-8222-222222222222';
    const idNew = '33333333-3333-4333-8333-333333333333';
    const transcript = async text => {
      await page.getByRole('button', { name: 'Voz', exact: true }).click();
      await page.getByRole('button', { name: 'Iniciar conversación' }).click();
      await page.getByText('Te escucho', { exact: true }).waitFor();
      await page.evaluate(text => {
        const recognition = window.reportRecognition;
        recognition.onresult({ results: [Object.assign([{ transcript: text }], { isFinal: true })] });
        recognition.onend();
      }, text);
    };
    const write = async text => { await input.fill(text); await send.click(); };
    const reply = (id, data, message, estado = 'ANSWER') => ({
      conversacionId: id, respuesta: { estado, mensaje: message, datos: data }, restauranteId: 21,
    });
    const complete = async (text, requestId, result, status = 200) => {
      const actual = await page.evaluate(({ result, status }) => {
        const matched = window.adminChatHttp.expectOne({ method: 'POST', url: '/api/ia/conversaciones/mensajes' });
        matched.flush(result, status === 200 ? undefined : { status, statusText: 'Error de prueba' });
        return { body: matched.request.body, token: matched.request.headers.get('Authorization') };
      }, { result, status });
      assert.deepEqual(actual, {
        body: { mensaje: text, restauranteId: 21, ...(requestId ? { conversacionId: requestId } : {}) },
        token: 'Bearer test-not-a-credential',
      });
    };
    const periodText = (from, to) => page.getByText(`Período consultado: ${from} a ${to}`, { exact: true });
    const firstReply = reply(idText, { ...reports[2].data, ...november }, 'Rango consultado: 2026-11-01 a 2026-11-15.');
    const dishesReply = reply(idText, { ...reports[0].data, ...november }, 'Platos del mismo rango.');

    // A. Sending works before the history list finishes loading.
    await write(first);
    await complete(first, null, firstReply);
    await history([]);
    await page.getByText(firstReply.respuesta.mensaje, { exact: true }).waitFor();
    await write(same);
    await complete(same, idText, dishesReply);
    await reports[0].target(page).waitFor();
    assert.equal(await periodText('1 de noviembre de 2026', '15 de noviembre de 2026').count(), 2);
    console.log('OK A: dos mensajes escritos comparten el identificador y muestran el rango');

    // B. A new chat starts with the voice path and continues in text.
    await newChat.click();
    await transcript(first);
    await complete(first, null, { ...firstReply, conversacionId: idVoice });
    await page.getByRole('button', { name: 'Volver al chat' }).click();
    await page.getByText(first, { exact: true }).waitFor();
    await write(same);
    await complete(same, idVoice, { ...dishesReply, conversacionId: idVoice });
    await reports[0].target(page).waitFor();
    assert.equal(await periodText('1 de noviembre de 2026', '15 de noviembre de 2026').count(), 2);
    console.log('OK B: dictado y texto comparten el hilo y el identificador');

    // C. The server's explicit replacement is displayed without recalculating the range.
    await page.setViewportSize({ width: 390, height: 844 });
    await write(newRange);
    const paymentReply = reply(idVoice, { ...reports[1].data, ...december }, 'Pagos del rango nuevo.');
    await complete(newRange, idVoice, paymentReply);
    await reports[1].target(page).waitFor();
    await periodText('1 de diciembre de 2026', '10 de diciembre de 2026').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log('OK C: nuevo rango explícito en el mismo chat');

    await page.reload();
    await loadWorkspace();
    const summary = { id: idVoice, titulo: 'Consulta por voz', actualizadoEn: '2026-11-25T17:00:00Z' };
    await history([summary]);
    await page.evaluate(({ summary, reply }) => window.adminChatHttp
      .expectOne('/api/ia/conversaciones/' + summary.id + '?restauranteId=21')
      .flush({ resumen: summary, restauranteId: 21, mensajes: [{ usuario: null, asistente: reply }] }),
      { summary, reply: paymentReply.respuesta });
    await page.getByText(paymentReply.respuesta.mensaje, { exact: true }).waitFor();
    await write(same);
    const conflict = { codigo: 'CONVERSACION', mensaje: 'El identificador de conversación no coincide entre el cuerpo y la consulta.' };
    await complete(same, idVoice, conflict, 400);
    await complete(same, idVoice, conflict, 400);
    await page.getByRole('alert').filter({ hasText: conflict.mensaje }).waitFor();
    await page.evaluate(() => window.adminChatHttp.verify());
    await send.click();
    await complete(same, idVoice, { codigo: 'CONVERSACION', mensaje: 'Conversación inexistente.' }, 404);
    await page.getByRole('alert').filter({ hasText: 'Conversación inexistente.' }).waitFor();
    console.log('OK recarga, reintento único ante discrepancia y limpieza de id inválido');

    // D. No identifier may be sent with the first question of a new chat.
    await newChat.click();
    await write(same);
    await complete(same, null, reply(idNew, null, 'Indica las fechas exactas.', 'CLARIFICATION_REQUIRED'));
    await page.getByText('Necesito una aclaración', { exact: true }).waitFor();
    await page.getByText('Indica las fechas exactas.', { exact: true }).waitFor();
    const dates = 'Del 1 al 15 de noviembre de 2026';
    await write(dates);
    await complete(dates, idNew, { ...dishesReply, conversacionId: idNew });
    await reports[0].target(page).waitFor();
    console.log('OK D: chat nuevo pide fechas y permite responder en la misma conversación');

    const report = reports[3];
    await newChat.click();
    const suggestion = page.getByRole('button', { name: report.suggestion });
    const question = (await suggestion.innerText()).trim();
    await suggestion.click();
    assert.equal(await input.inputValue(), question);
    await send.click();
    await complete(question, null, reply(idNew, { ...period, ...report.data }, 'Demanda calculada.'));
    await report.target(page).waitFor();
    await page.getByRole('button', { name: 'Escuchar respuesta' }).click();
    await page.waitForFunction(() => typeof window.reportSpeech === 'string');
    assert.match(await page.evaluate(() => window.reportSpeech), /Demanda calculada/);
    await write('Un mes sin actividad');
    await complete('Un mes sin actividad', idNew, reply(idNew, null, 'No hay registros.', 'NO_DATA'));
    await page.getByText('Sin información suficiente', { exact: true }).waitFor();

    const unavailable = 'El historial de conversaciones no está configurado.';
    await write(same);
    await complete(same, idNew, { codigo: 'CONVERSACION', mensaje: unavailable }, 503);
    await page.getByRole('alert').filter({ hasText: unavailable }).waitFor();
    assert.equal(await input.inputValue(), same);
    await send.click();
    await complete(same, idNew, { codigo: 'CONVERSACION', mensaje: 'Conversación de otro restaurante.' }, 403);
    await page.getByRole('alert').filter({ hasText: 'Conversación de otro restaurante.' }).waitFor();
    await send.click();
    await complete(same, null, reply(idText, null, 'Indica las fechas exactas.', 'CLARIFICATION_REQUIRED'));
    await page.getByText('Necesito una aclaración', { exact: true }).waitFor();
    await page.evaluate(() => window.adminChatHttp.verify());
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
