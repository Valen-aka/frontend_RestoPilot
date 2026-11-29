export interface ChatReply {
  estado: 'ANSWER' | 'CLARIFICATION_REQUIRED' | 'NO_DATA';
  mensaje: string;
  platos?: {
    id: number;
    nombre: string;
    categoria: string | null;
    precio: number | null;
    disponible: boolean | null;
    destino: boolean | null;
    motivo: string | null;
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
