const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),esbuild=require('esbuild');
const out=esbuild.buildSync({entryPoints:['src/app/core/models/mesas.model.ts'],bundle:true,platform:'node',format:'cjs',write:false}),sandbox={module:{exports:{}},exports:{},require};vm.runInNewContext(out.outputFiles[0].text,sandbox);const {readMesa,readMesas,mesaRequestValid,projectMesas,buildSalonGrid,buildClientSalonGrid,matchSalonGridCoord,salonSlotCoord}=sandbox.module.exports;
const mesa=(id,patch={})=>({id,restauranteId:7,restauranteNombre:'Prueba',numero:id,capacidad:4,coordenadaX:10,coordenadaY:20,activo:true,...patch});
test('lectura propia conserva inactivas y coordenadas heredadas nulas sin mutar',()=>{const row=mesa(1,{activo:false,coordenadaX:null}),result=readMesas([row],7);assert.equal(result[0].activo,false);assert.equal(result[0].coordenadaX,null);assert(Object.isFrozen(result));assert(Object.isFrozen(result[0]));assert.notEqual(row,result[0]);});
test('rechaza identidad ajena, respuesta equivocada, coordenadas inválidas y números fuera de contrato',()=>{for(const patch of [{restauranteId:8},{id:0},{capacidad:1.5},{numero:2147483648},{coordenadaX:Infinity},{coordenadaY:undefined},{activo:'false'}])assert.throws(()=>readMesa(mesa(1,patch),7,1));assert.throws(()=>readMesa(mesa(2),7,1));});
test('listado no acepta IDs ni números repetidos, aunque estén inactivos',()=>{assert.throws(()=>readMesas([mesa(1),mesa(1)],7));assert.throws(()=>readMesas([mesa(1),mesa(2,{numero:1,activo:false})],7));});
test('solicitud acepta coordenadas finitas sin imponer porcentajes y exige enteros de Java',()=>{const base={numero:2147483647,capacidad:1,coordenadaX:-1e300,coordenadaY:0.125};assert(mesaRequestValid(base));for(const patch of [{numero:0},{capacidad:2147483648},{coordenadaX:NaN},{coordenadaY:null}])assert(!mesaRequestValid({...base,...patch}));});
test('plano agrupa posiciones coincidentes y separa mesas sin ubicación',()=>{const result=projectMesas([mesa(1),mesa(2),mesa(3,{coordenadaX:null})]);assert.equal(result.length,1);assert.equal(result[0].mesas.length,2);assert.equal(result[0].x,50);assert.equal(result[0].y,50);assert.equal(projectMesas([]).length,0);});
test('proyección es finita con valores extremos, subnormales y negativos',()=>{for(const pair of [[-Number.MAX_VALUE,Number.MAX_VALUE],[0,Number.MIN_VALUE],[-400,-200],[1,1.0000000000000002]]){const result=projectMesas(pair.map((x,i)=>mesa(i+1,{coordenadaX:x,coordenadaY:x})));for(const p of result){assert(Number.isFinite(p.x));assert(p.x>=16&&p.x<=84);assert(Number.isFinite(p.y));}assert.equal(result[0].x,16);assert.equal(result[1].x,84);}});
test('cuadrícula de salón ubica mesas canónicas y agrega fila libre adicional',()=>{
 const demo=Array.from({length:6},(_,i)=>mesa(i+1,{coordenadaX:[60,240,420][i%3],coordenadaY:Math.floor(i/3)*160+60}));
 const cells=buildSalonGrid(demo);
 assert.equal(cells.length,9);
 assert.equal(cells[0].mesa.numero,1);assert.equal(cells[0].offGrid,false);
 assert.equal(cells[5].mesa.numero,6);assert.equal(cells[5].offGrid,false);
 assert.equal(cells[6].mesa,null);assert.equal(cells[6].x,60);assert.equal(cells[6].y,380);
 assert.equal(buildSalonGrid([]).length,6);
});
test('cuadrícula evita superposiciones heredadas y libera casillero al mover mesa en edición',()=>{
 const rows=[
  mesa(1,{coordenadaX:60,coordenadaY:60}),
  mesa(2,{coordenadaX:240,coordenadaY:60}),
  mesa(7,{coordenadaX:60,coordenadaY:60}),
  mesa(8,{coordenadaX:10,coordenadaY:15})
 ];
 const cells=buildSalonGrid(rows);
 const occupied=cells.filter(c=>c.mesa!==null);
 assert.equal(occupied.length,4);
 assert.equal(new Set(occupied.map(c=>c.key)).size,4);
 const legacy7=occupied.find(c=>c.mesa.id===7);
 assert.equal(legacy7.offGrid,true);
 const moved=buildSalonGrid(rows,{editingMesaId:1,targetX:420,targetY:60});
 assert.equal(moved.find(c=>c.key==='0:0').mesa,null);
 assert.equal(moved.find(c=>c.key==='0:1').mesa.id,2);
 const slot=matchSalonGridCoord(240,220);
 assert.equal(slot.row,1);assert.equal(slot.col,1);assert.equal(slot.label,'Fila 2 · Columna 2');
 assert.equal(JSON.stringify(salonSlotCoord(1,2)),JSON.stringify({row:1,col:2,x:420,y:220,label:'Fila 2 · Columna 3'}));
});
test('cuadrícula del cliente respeta posiciones reales y espacios en blanco entre mesas',()=>{
 const clientTables=[
  {id:1,numero:'Mesa 01',x:60,y:60},
  {id:2,numero:'Mesa 02',x:420,y:60},
  {id:3,numero:'Mesa 03',x:240,y:220}
 ];
 const cells=buildClientSalonGrid(
  clientTables,
  m=>parseInt(m.numero.replace(/\D/g,''),10)||m.id,
  m=>m.x??null,
  m=>m.y??null
 );
 assert.equal(cells.length,6);
 assert.equal(cells[0].item.id,1);
 assert.equal(cells[1].item,null);
 assert.equal(cells[2].item.id,2);
 assert.equal(cells[3].item,null);
 assert.equal(cells[4].item.id,3);
 assert.equal(cells[5].item,null);
 assert.equal(buildClientSalonGrid([],m=>m.id,()=>null,()=>null).length,0);
});
test('mover mesa heredada deja su espacio anterior libre sin recorrer las mesas posteriores',()=>{
 const legacy12=Array.from({length:12},(_,i)=>mesa(i+1,{coordenadaX:10,coordenadaY:10}));
 legacy12[0]=mesa(1,{coordenadaX:420,coordenadaY:540});
 const grid=buildSalonGrid(legacy12);
 assert.equal(grid.find(c=>c.key==='0:0').mesa,null);
 assert.equal(grid.find(c=>c.key==='0:1').mesa.numero,2);
 assert.equal(grid.find(c=>c.key==='0:2').mesa.numero,3);
 assert.equal(grid.find(c=>c.key==='3:1').mesa.numero,11);
 assert.equal(grid.find(c=>c.key==='3:2').mesa.numero,1);
 assert.equal(grid.find(c=>c.key==='4:0').mesa.numero,12);
 legacy12[0]=mesa(1,{coordenadaX:60,coordenadaY:60});
 const restored=buildSalonGrid(legacy12);
 assert.equal(restored.find(c=>c.key==='0:0').mesa.numero,1);
 assert.equal(restored.find(c=>c.key==='3:2').mesa.numero,12);
});
