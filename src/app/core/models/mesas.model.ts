import {MesaResponse} from './catalogo-api.model';
import {positiveId} from './pedido-api.model';
export interface MesaRequest {readonly numero:number;readonly capacidad:number;readonly coordenadaX:number;readonly coordenadaY:number;}
export class MesaContractError extends Error {constructor(){super('No se pudo verificar la respuesta de mesas.');}}
export const mesaInteger=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=2147483647;
export const mesaRequestValid=(r:MesaRequest):boolean=>mesaInteger(r.numero)&&mesaInteger(r.capacidad)&&typeof r.coordenadaX==='number'&&Number.isFinite(r.coordenadaX)&&typeof r.coordenadaY==='number'&&Number.isFinite(r.coordenadaY);
export function readMesa(value:unknown,restaurantId:number,id?:number):MesaResponse {
 const p=value as MesaResponse;
 if(!p||!positiveId(p.id)||(id!==undefined&&p.id!==id)||p.restauranteId!==restaurantId||typeof p.restauranteNombre!=='string'||!mesaInteger(p.numero)||!mesaInteger(p.capacidad)||typeof p.activo!=='boolean'||
   [p.coordenadaX,p.coordenadaY].some(v=>v!==null&&(typeof v!=='number'||!Number.isFinite(v))))throw new MesaContractError();
 return Object.freeze({...p});
}
export function readMesas(value:unknown,restaurantId:number):readonly MesaResponse[] {
 if(!Array.isArray(value))throw new MesaContractError();const rows=value.map(v=>readMesa(v,restaurantId));
 if(new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(r=>r.numero)).size!==rows.length)throw new MesaContractError();
 return Object.freeze(rows);
}
export interface MesaPoint {readonly key:string;readonly x:number;readonly y:number;readonly mesas:readonly MesaResponse[];}
/** Posición relativa; no impone unidades ni modifica las coordenadas del servidor. */
export function projectMesas(rows:readonly MesaResponse[]):readonly MesaPoint[] {
 const located=rows.filter(r=>r.coordenadaX!==null&&r.coordenadaY!==null),groups=new Map<string,MesaResponse[]>();
 for(const r of located){const key=r.coordenadaX+'|'+r.coordenadaY;groups.set(key,[...(groups.get(key)??[]),r]);}
 const xs=located.map(r=>r.coordenadaX!),ys=located.map(r=>r.coordenadaY!);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const position=(v:number,min:number,max:number)=>{if(max===min)return 50;const scale=Math.max(Math.abs(min),Math.abs(max),Number.MIN_VALUE),low=min/scale,span=max/scale-low;return span>0?16+68*((v/scale-low)/span):50;};
 return Array.from(groups,([key,mesas])=>({key,x:position(mesas[0].coordenadaX!,minX,maxX),y:position(mesas[0].coordenadaY!,minY,maxY),mesas}));
}

export const SALON_GRID_COLS=3;
export const SALON_COL_XS=[60,240,420] as const;
export const SALON_ROW_START_Y=60;
export const SALON_ROW_STEP_Y=160;
const COORD_TOLERANCE=5;

export interface SalonSlotCoord {
  readonly row:number;
  readonly col:number;
  readonly x:number;
  readonly y:number;
  readonly label:string;
}

export interface SalonGridCell extends SalonSlotCoord {
  readonly key:string;
  readonly mesa:MesaResponse|null;
  readonly offGrid:boolean;
}

export interface ClientSalonGridCell<T> extends SalonSlotCoord {
  readonly key:string;
  readonly item:T|null;
  readonly offGrid:boolean;
}

export function salonSlotCoord(row:number,col:number):SalonSlotCoord {
  return {
    row,
    col,
    x:SALON_COL_XS[col],
    y:SALON_ROW_START_Y+row*SALON_ROW_STEP_Y,
    label:`Fila ${row+1} · Columna ${col+1}`
  };
}

export function matchSalonGridCoord(x:number|null,y:number|null,maxRow=30):SalonSlotCoord|null {
  if(x===null||y===null||!Number.isFinite(x)||!Number.isFinite(y))return null;
  const col=SALON_COL_XS.findIndex(cx=>Math.abs(x-cx)<=COORD_TOLERANCE);
  if(col<0)return null;
  const rawRow=(y-SALON_ROW_START_Y)/SALON_ROW_STEP_Y;
  const row=Math.round(rawRow);
  if(row<0||row>maxRow||Math.abs(y-(SALON_ROW_START_Y+row*SALON_ROW_STEP_Y))>COORD_TOLERANCE)return null;
  return salonSlotCoord(row,col);
}

export function sameSalonCoord(ax:number|null,ay:number|null,bx:number|null,by:number|null):boolean {
  if(ax===null||ay===null||bx===null||by===null)return false;
  return Math.abs(ax-bx)<=0.5&&Math.abs(ay-by)<=0.5;
}

/** Asigna elementos por su coordenada canónica o en su posición ordenada fija sin recorrer mesas posteriores. */
function assignSalonSlots<T>(
  items:readonly T[],
  getNumero:(item:T)=>number,
  getX:(item:T)=>number|null,
  getY:(item:T)=>number|null
):{occupied:Map<string,{item:T;offGrid:boolean}>;maxRow:number} {
  const sorted=[...items].sort((a,b)=>getNumero(a)-getNumero(b));
  const occupied=new Map<string,{item:T;offGrid:boolean}>();
  const overflow:{item:T;preferredLinear:number}[]=[];

  for(let i=0;i<sorted.length;i++){
    const item=sorted[i];
    const matched=matchSalonGridCoord(getX(item),getY(item));
    if(matched){
      const key=`${matched.row}:${matched.col}`;
      if(!occupied.has(key)){
        occupied.set(key,{item,offGrid:false});
        continue;
      }
    }
    overflow.push({item,preferredLinear:i});
  }

  for(const {item,preferredLinear} of overflow){
    let linear=preferredLinear;
    while(true){
      const r=Math.floor(linear/SALON_GRID_COLS);
      const c=linear%SALON_GRID_COLS;
      const key=`${r}:${c}`;
      if(!occupied.has(key)){
        occupied.set(key,{item,offGrid:true});
        break;
      }
      linear++;
    }
  }

  let maxRow=-1;
  for(const k of occupied.keys()){
    const r=Number(k.split(':')[0]);
    if(r>maxRow)maxRow=r;
  }
  return {occupied,maxRow};
}

/**
 * Construye una cuadrícula ordenada de 3 columnas alineada con el diseño del salón cliente.
 * Coloca mesas coincidentes en su celda canónica y reubica visualmente las heredadas/superpuestas
 * en espacios libres para evitar solapamientos. Siempre incluye al menos una fila libre adicional.
 */
export function buildSalonGrid(
  rows:readonly MesaResponse[],
  options?:{editingMesaId?:number|null;targetX?:number|null;targetY?:number|null}
):readonly SalonGridCell[] {
  const {occupied,maxRow:baseMaxRow}=assignSalonSlots(
    rows,
    r=>r.numero,
    r=>r.coordenadaX,
    r=>r.coordenadaY
  );

  const editingId=options?.editingMesaId??null;
  const targetSlot=matchSalonGridCoord(options?.targetX??null,options?.targetY??null);
  let editingOrigKey:string|null=null;
  let editingMesa:MesaResponse|null=null;

  if(editingId!==null){
    for(const [k,v] of occupied){
      if(v.item.id===editingId){editingOrigKey=k;editingMesa=v.item;break;}
    }
  }

  const movedEditing=Boolean(
    editingMesa&&
    targetSlot&&
    !sameSalonCoord(editingMesa.coordenadaX,editingMesa.coordenadaY,options?.targetX??null,options?.targetY??null)&&
    editingOrigKey!==`${targetSlot.row}:${targetSlot.col}`
  );

  let maxRow=baseMaxRow;
  if(targetSlot&&targetSlot.row>maxRow)maxRow=targetSlot.row;

  const totalRows=Math.max(2,maxRow+2);
  const cells:SalonGridCell[]=[];
  for(let r=0;r<totalRows;r++){
    for(let c=0;c<SALON_GRID_COLS;c++){
      const coord=salonSlotCoord(r,c);
      const key=`${r}:${c}`;
      let entry=occupied.get(key)??null;
      if(movedEditing&&key===editingOrigKey){
        entry=null;
      }
      cells.push({
        ...coord,
        key,
        mesa:entry?.item??null,
        offGrid:entry?.offGrid??false
      });
    }
  }
  return cells;
}

/**
 * Construye la cuadrícula del cliente respetando las coordenadas y espacios vacíos
 * configurados por el dueño, sin agregar filas libres extras al final.
 */
export function buildClientSalonGrid<T>(
  items:readonly T[],
  getNumero:(item:T)=>number,
  getX:(item:T)=>number|null,
  getY:(item:T)=>number|null
):readonly ClientSalonGridCell<T>[] {
  if(!items.length)return [];
  const {occupied,maxRow}=assignSalonSlots(items,getNumero,getX,getY);
  const totalRows=maxRow+1;
  const cells:ClientSalonGridCell<T>[]=[];
  for(let r=0;r<totalRows;r++){
    for(let c=0;c<SALON_GRID_COLS;c++){
      const coord=salonSlotCoord(r,c);
      const key=`${r}:${c}`;
      const entry=occupied.get(key)??null;
      cells.push({
        ...coord,
        key,
        item:entry?.item??null,
        offGrid:entry?.offGrid??false
      });
    }
  }
  return cells;
}
