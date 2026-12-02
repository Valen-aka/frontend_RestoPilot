const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),esbuild=require('esbuild');
require('@angular/compiler');
const {createEnvironmentInjector,runInInjectionContext}=require('@angular/core');
const {HttpClient}=require('@angular/common/http');
const {firstValueFrom,of}=require('rxjs');
const built=esbuild.buildSync({
  stdin:{contents:"export {CatalogoService} from './src/app/core/services/catalogo.service';",resolveDir:process.cwd(),loader:'ts'},
  bundle:true,platform:'node',format:'cjs',packages:'external',write:false
});
const scope={module:{exports:{}},exports:{},require};
vm.runInNewContext(built.outputFiles[0].text,scope);
const {CatalogoService}=scope.module.exports;

const local=(id,nombre)=>({
  id,nombre,direccion:'Av. 1',telefono:'999',horaApertura:'09:00',horaCierre:'22:00',
  activo:true,abierto:true,tieneAtencionFisica:true,aceptaDelivery:true
});

test('catalogo oculta restaurantes de QA confirmacion correo al listar locales',async()=>{
  const payload=[
    local(1,'RestoPilot Central'),
    local(2,'RestoPilot Demo'),
    local(3,'Otro Local Demo'),
    local(4,'QA confirmacion correo'),
    local(5,'qa confirmación correo 2')
  ];
  const injector=createEnvironmentInjector([
    {provide:HttpClient,useValue:{get:()=>of(payload)}}
  ],null);
  try{
    const service=runInInjectionContext(injector,()=>new CatalogoService());
    const result=await firstValueFrom(service.restaurantes());
    assert.deepEqual(result.map(r=>r.nombre),['RestoPilot Central','RestoPilot Demo','Otro Local Demo']);
  }finally{
    injector.destroy();
  }
});
