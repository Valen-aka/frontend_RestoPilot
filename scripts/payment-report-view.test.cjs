const {test}=require('node:test'),assert=require('node:assert/strict'),esbuild=require('esbuild'),vm=require('node:vm');
const compiled=esbuild.buildSync({entryPoints:['src/app/core/models/payment-report-view.ts'],bundle:true,platform:'node',format:'cjs',write:false});
const context={module:{exports:{}},exports:{}};vm.runInNewContext(compiled.outputFiles[0].text,context);
const {paymentReportRows:rows,paymentReportSpeech:speech}=context.module.exports;
test('transferencia visible con cero sin alterar cantidades existentes',()=>{
 const counts=Object.freeze({YAPE:20,PLIN:20,TARJETA:19,EFECTIVO:21});const result=rows(counts);
 assert.equal(result.length,5);assert.equal(result[4].label,'TRANSFERENCIA BANCARIA');assert.equal(result[4].value,0);
 assert.equal(result.reduce((n,r)=>n+r.value,0),80);assert.equal(Object.keys(counts).length,4);
});
test('conserva el número real de transferencias y los métodos nuevos',()=>{
 const result=rows({TRANSFERENCIA:3,OTRO:2});assert.equal(result[4].value,3);assert.equal(result[5].key,'OTRO');assert.equal(result[5].value,2);
});
test('sin métodos devuelve cinco categorías con cero',()=>{assert.equal(rows({}).length,5);assert(rows({}).every(r=>r.value===0));});
test('lectura expresa cantidades como pagos y no importes',()=>{
 assert.match(speech({TRANSFERENCIA:3}),/TRANSFERENCIA BANCARIA: 3 pagos confirmados/);
 assert.match(speech({YAPE:2}),/TRANSFERENCIA BANCARIA: 0 pagos confirmados/);
 assert(!speech({TRANSFERENCIA:3}).includes('S/'));
});
