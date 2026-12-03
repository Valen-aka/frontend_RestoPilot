const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {expect}=require((process.env.PLAYWRIGHT_MODULE||'playwright')+'/test');
const root=path.resolve('artifacts/payment-report-app/browser');
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(root,pathname==='/operacion/reportes/pagos'?'index.html':'.'+pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end();
 res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  fs.mkdirSync('artifacts/payment-report',{recursive:true});
  for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
   await page.goto(`http://127.0.0.1:${server.address().port}/operacion/reportes/pagos?fechaInicio=2026-12-01&fechaFin=2026-12-03`);
   await page.waitForFunction(()=>!!window.paymentQA);
   await page.evaluate(()=>window.paymentQA.resolve());
   const report=page.getByRole('table',{name:'Pagos confirmados por método',exact:true});
   await expect(report.getByRole('row').filter({hasText:'TRANSFERENCIA BANCARIA'})).toContainText('3');
   await expect(report.getByRole('row')).toHaveCount(6);
   await expect(page.locator('rp-reportes-view').getByRole('textbox',{name:/c[oó]digo|referencia/i})).toHaveCount(0);
   const chart=await page.locator('rp-reporte-chart').evaluate(el=>{const c=window.ng.getComponent(el);return {data:c.data(),options:c.options()};});
   assert.equal(chart.data.labels.length,5);assert.deepEqual(chart.data.datasets[0].data,[20,20,19,21,3]);assert.equal(chart.options.scales.x.ticks.autoSkip,false);
   await page.locator('.payments-card').screenshot({path:`artifacts/payment-report/report-${width}.png`});
   const input=page.getByRole('textbox',{name:'Mensaje para el asistente'});
   await input.fill('Muéstrame los pagos por transferencia bancaria del período');
   await page.getByRole('button',{name:'Enviar mensaje',exact:true}).click();
   const chat=page.getByRole('table',{name:'Métodos de pago',exact:true});
   await expect(chat.getByRole('row').filter({hasText:'TRANSFERENCIA BANCARIA'})).toContainText('3');
   await expect(chat.getByRole('row')).toHaveCount(6);
   await page.locator('rp-chat-panel').screenshot({path:`artifacts/payment-report/chat-${width}.png`});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await page.evaluate(()=>{delete window.paymentQA.counts.TRANSFERENCIA;window.paymentQA.reply('Sin transferencias');});
   await expect(chat.getByRole('row').filter({hasText:'TRANSFERENCIA BANCARIA'})).toContainText('0');
   await page.getByRole('button',{name:'Consultar período',exact:true}).click();
   await page.evaluate(()=>window.paymentQA.resolve());
   await expect(report.getByRole('row').filter({hasText:'TRANSFERENCIA BANCARIA'})).toContainText('0');
   assert.deepEqual(errors,[]);
   console.log(`OK ${width}px: gráfica, tabla, asistente, cero y sin búsqueda por referencia`);
   await page.close();
  }
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
