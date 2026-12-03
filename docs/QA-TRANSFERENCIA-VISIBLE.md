# Transferencia visible en reportes

Alcance acordado el 03/12/2026: mostrar **TRANSFERENCIA BANCARIA** junto a PLIN, YAPE, TARJETA y EFECTIVO en la gráfica y tabla de reportes y en el reporte presentado por el asistente, en escritorio y móvil. Usa la misma tipografía y estilo de celda que los demás métodos. La lectura del reporte incluye la cantidad de pagos confirmados por método.

La presentación utiliza el mapa `metodosPagoUtilizados` de la API. Si falta una categoría se muestra cero; no se modifican importes, totales ni los datos originales. Los métodos adicionales enviados por el servidor se conservan. Cuando no existe un reporte, se mantienen los estados de carga, error o ausencia de datos del contenedor.

No existe un filtro por código de transferencia en la vista de reportes revisada: se mantienen únicamente período y tipo de reporte. No se añade ese buscador. El código de referencia del registro de pagos pertenece a otro flujo y no se modifica.

## Verificación

Resultado del 03/12/2026: 13 pruebas de presentación/contratos correctas, recorrido de navegador correcto en los tres tamaños, capturas de escritorio/móvil inspeccionadas y compilación de producción sin advertencias. En 320 px las etiquetas no se superponen y la tabla permite leer ambos encabezados y el método completo.

```powershell
node --test scripts/payment-report-view.test.cjs scripts/us20-reportes.test.cjs
node node_modules/@angular/cli/bin/ng.js build --configuration development --browser scripts/fixtures/payment-report.ts --ts-config scripts/fixtures/tsconfig.payment-report.json --output-path artifacts/payment-report-app
node scripts/payment-report-browser.cjs
npm run verify
```

Playwright se obtiene del entorno externo de QA mediante `PLAYWRIGHT_MODULE`. `BROWSER_EXECUTABLE` permite elegir Chrome/Chromium. La prueba inicia su servidor y usa HTTP controlado con la vista real de reportes y el panel reutilizable; no usa credenciales ni pagos reales. Comprueba cinco categorías, valores sin alterar, transferencia con cantidad positiva y cero, ausencia de buscador por referencia y ausencia de errores/desbordamiento a 1440, 390 y 320 px. Capturas locales en `artifacts/payment-report/`.

Esta rama es una mejora de presentación. No aplica migraciones, no cambia el backend ni publica la aplicación. Los cambios locales preexistentes de `feature/transferencia-bancaria` para registrar transferencias se conservaron en sus repositorios originales y no se incluyeron aquí. La prueba del panel verifica la presentación de una respuesta de reporte, no la clasificación de una pregunta por Gemini ni audio físico.
