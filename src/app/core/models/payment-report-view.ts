export interface PaymentReportRow { readonly key: string; readonly label: string; readonly value: number; }
const methods = ['PLIN', 'YAPE', 'TARJETA', 'EFECTIVO', 'TRANSFERENCIA'] as const;

/** Presentation only: zero fills absent categories without changing the API or totals. */
export function paymentReportRows(counts: Readonly<Record<string, number>>): readonly PaymentReportRow[] {
  const keys = [...methods, ...Object.keys(counts).filter(key => !methods.includes(key as typeof methods[number]))];
  return keys.map(key => ({ key, label: key === 'TRANSFERENCIA' ? 'TRANSFERENCIA BANCARIA' : key, value: counts[key] ?? 0 }));
}

export function paymentReportSpeech(counts: Readonly<Record<string, number>>): string {
  return paymentReportRows(counts).map(row => `${row.label}: ${row.value} pagos confirmados`).join('. ') + '.';
}
