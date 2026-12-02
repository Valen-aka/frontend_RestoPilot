interface FranjaBloqueo {
  inicio: string;
  fin: string;
  mesa: number | null;
  zona?: string | null;
}

interface PeriodoComparado {
  inicio: string;
  fin: string;
  ventas: number;
  pedidos: number;
  reservas: number | null;
  ticket: number | null;
  franjas: Record<string, number>;
  canales: Record<string, number>;
  platos: Record<string, number>;
  registros: { id: number; tipo: string; fecha: string; estado: string }[];
}

export interface ChatReply {
  estado: 'ANSWER' | 'CLARIFICATION_REQUIRED' | 'NO_DATA';
  mensaje: string;
  restaurantes?: { id: number; nombre: string; motivo?: string | null; hayMas?: boolean }[] | null;
  avisos?: { tipo: string; minutos: number; venceEn: string; activa: boolean; casos: number[] }[] | null;
  bloqueos?: {
    fecha: string;
    bloqueados: FranjaBloqueo[];
    cambio: FranjaBloqueo[];
    reservasExistentes: string[];
  } | null;
  comparacion?: {
    actual: PeriodoComparado;
    anterior: PeriodoComparado;
    canal: string | null;
    almuerzo: boolean;
  } | null;
  carrito?: {
    restauranteId: number;
    lineas: { platoId: number; nombre: string; cantidad: number; precio: number }[];
    subtotal: number;
    pedidoAnteriorId?: number | null;
    cambios?: string[];
    puedeCombinar?: boolean;
    delivery?: { distritos: string[]; direccion: string | null; distrito: string | null;
      envio: number | null; total: number | null } | null;
  } | null;
  platos?: {
    id: number;
    nombre: string;
    categoria: string | null;
    precio: number | null;
    disponible: boolean | null;
    destino: boolean | null;
    motivo: string | null;
    restauranteId?: number | null;
    ingredientes?: string | null;
    alergenos?: string | null;
  }[] | null;
  turno?: { fecha: string; consultadoEn: string } | null;
  pagos?: {
    pedidos: { pedidoId: number; monto: number; estado: string; metodo: string | null;
      registradoEn: string | null; modalidad: string }[];
    pendiente: number | null;
    cobrado: number | null;
    cobradoPorMedio: Record<string, number> | null;
    fecha: string | null;
    modalidad: string | null;
  } | null;
  horarios?: { fecha: string; hora: string }[] | null;
  reservas?: {
    id: number;
    restaurante: string;
    fecha: string;
    hora: string;
    personas: number;
    estado: string;
    seleccionada: boolean;
    cliente?: string | null;
    llegada?: string | null;
    puedeLlegar?: boolean;
    puedeCompletar?: boolean;
    cancelable: boolean;
  }[] | null;
  pedidos?: {
    id: number;
    restaurante: string | null;
    estado: string | null;
    total: number | null;
    minutosEspera?: number | null;
    destino?: string | null;
    resultado?: string | null;
    productos: { nombre: string; cantidad: number }[];
    cancelable: boolean;
  }[] | null;
  pedidoId?: number | null;
  datos?: {
    tipo?: string | null;
    fechaInicio: string;
    fechaFin: string;
    unidad?: string | null;
    moneda: string | null;
    platosMasVendidos?: string[] | null;
    estadoPagos?: {
      montoTotal: number;
      pedidosPagados: number;
      pagosPendientes: number;
      metodosPagoUtilizados: Record<string, number>;
    } | null;
    horariosMayorDemanda?: Record<string, number> | null;
    pedidosAtendidos?: number | null;
    reservasCompletadas?: number | null;
    volumenAtenciones?: number | null;
  } | null;
}

export type ChatMessage = { usuario: string } | { asistente: ChatReply };
