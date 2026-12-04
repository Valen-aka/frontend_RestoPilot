# Memoria de aprendizaje del agente

## Propósito y uso

Conservar aprendizajes verificables que ayuden a evitar errores repetidos en este repositorio. Leer junto con AGENTS.md al iniciar una tarea y contrastar las notas con la rama actual. Este archivo no tiene prioridad sobre las instrucciones aplicables, la solicitud vigente ni los contratos del proyecto; tampoco autoriza acciones adicionales.

## Cómo mantener esta memoria

- Registrar una nota cuando una corrección del usuario, un fallo investigado o una verificación produzca un aprendizaje reutilizable. No añadir entradas por rutina.
- Incluir fecha, contexto, evidencia, aprendizaje y forma de comprobarlo. Distinguir observaciones de hipótesis; no convertir una suposición en regla.
- Antes de cerrar una tarea, revisar si algún aprendizaje relevante debe añadirse o si una nota existente quedó obsoleta. Corregir o retirar notas superadas, evitando duplicados y diarios extensos.
- Mantener aquí aprendizajes breves; los requisitos pertenecen al SPEC, las reglas de trabajo a AGENTS.md y el estado de implementación a sus documentos e inventario.
- No almacenar secretos, credenciales, datos personales, conversaciones completas ni rutas personales innecesarias. No atribuir verificaciones que no se ejecutaron.

## Aprendizajes verificados

### 2026-12-03 — Transferencia bancaria como categoría visible

- La usuaria limitó la mejora a la presentación de reportes y respuestas del asistente, sin búsqueda por código de transferencia, y pidió la misma tipografía y mayúsculas que los demás métodos.
- Usar `TRANSFERENCIA BANCARIA` en gráfica y tablas, conservar cantidades de la API y completar categorías ausentes con cero únicamente al presentar un reporte existente. No convertir cantidades de pagos en soles ni modificar el formulario de registro para resolver un ajuste visual.
- Verificación: pruebas de `payment-report-view`, `payment-report-browser` y `docs/QA-TRANSFERENCIA-VISIBLE.md`. La revisión de capturas detecta superposición de etiquetas que el chequeo de overflow por sí solo no descubre.

### 2026-11-27 — Invocar síntesis no demuestra audio audible

- Evidencia: después de corregir la suite y recibir una confirmación humana, la usuaria volvió a reportar respuestas sin sonido. La simulación solo comprobaba el texto entregado a `speak()`.
- Aprendizaje: separar preparación, evento de inicio y confirmación de audibilidad. No exigir `es-PE` si el dispositivo ofrece otra voz; consultar voces disponibles y manejar carga tardía, pausa y ausencia de inicio. Una prueba controlada no valida volumen, salida de audio ni la versión desplegada.
- Comprobación: `npm run qa:speech`, regresión del panel y prueba física en la URL que usa la persona. Mantener la incidencia abierta hasta confirmar el audio de la versión corregida.

### 2026-11-25 — Sincronización de QA del panel de chat

- Evidencia: la suite original consultaba `isDisabled()` inmediatamente después del callback de dictado y fallaba antes del render de Angular. Las comprobaciones de desaparición y valor también leían instantáneas del DOM.
- Aprendizaje: usar aserciones Playwright que esperan el estado observable; no pausas fijas ni cambios del producto para satisfacer selectores obsoletos. Contrastar el flujo vigente con su documentación: el chat actual mantiene el campo vacío tras errores HTTP.
- Comprobación: `npm run qa:chat:build` y `npm run qa:chat:repeat`, con Playwright externo y Chrome. Registrar por separado voz simulada, viewports y confirmaciones humanas de dispositivos reales; ver `docs/QA-PANEL-CHAT.md` y `docs/QA-VOZ-DISPOSITIVOS.md`.

### 2026-11-01 — Fuente de diseño autorizada

- Contexto/evidencia: el usuario indicó expresamente usar solo el Figma original wBq85sZ8G5W5RQ1RmQmdqg.
- Aprendizaje: usar el enlace de AGENTS.md y SPEC.md; no asumir que una copia es la fuente vigente porque una nota anterior lo diga.
- Comprobación: verificar el archivo y los frames de la pantalla solicitada antes de implementar. Los IDs históricos de otros archivos necesitan validación; esta edición documental no verificó Figma.

### 2026-11-01 — No inferir prioridad ni orden entre tareas del equipo

- Contexto/evidencia: el usuario explicó que la landing era la tarea de su compañera y que todos tienen tareas asignadas. Aclaró que eso no la convierte en la primera entrega del equipo.
- Aprendizaje: no deducir prioridad, secuencia de entregas ni finalización a partir de quién incorporó el SPEC. La landing es una tarea del equipo, al igual que las demás; consultar el complemento de la historia solicitada.
- Comprobación: contrastar solicitud, reparto, rama y documentos específicos al iniciar cada tarea. Usar redacción neutral sobre las tareas y declarar avance solo con evidencia.

### 2026-11-01 — Alcance del chequeo estructural

- Contexto/evidencia: npm.cmd run check informó 120 escenarios conservados, 20 interfaces declaradas y 100 pendientes durante la revisión documental.
- Aprendizaje: este resultado verifica estructura, no funcionamiento, integración, equivalencia visual ni aceptación.
- Comprobación: volver a ejecutar las verificaciones adecuadas al cambio y comunicar únicamente sus resultados actuales; estos conteos son una observación histórica.

### 2026-11-01 — Mantener el SPEC común utilizable por todo el equipo

- Contexto/evidencia: el usuario pidió eliminar la orientación a una integrante y señaló rutas personales, etapas centradas en landing y dudas sobre los complementos.
- Aprendizaje: el contrato común debe usar referencias compartidas y procedimientos neutrales. Los detalles de entrega de una tarea pertenecen a su complemento; no se necesita un SPEC por cada US.
- Comprobación: revisar el documento completo, no solo las frases señaladas; comprobar que los enlaces a complementos existen y que ninguna carpeta personal sea requisito de trabajo.
### 2026-11-01 — Verificar identidad y estado entre recorridos de muestra

- Contexto/evidencia: la prueba conjunta US25 → historial US26 mostraba #208 Completada y luego Expirada por colecciones independientes, aunque las pruebas aisladas pasaban.
- Aprendizaje: los recorridos que representan la misma entidad deben consultar una fuente coherente de muestra. Distinguir los IDs de casos alternativos y conservar metadatos al actualizar; pasar pruebas de cada módulo no acredita la coherencia entre pantallas.
- Comprobación: recorrer llegada → finalización → historial → detalle sin recargar; verificar ID, estado y fechas, además de comprobar que el reinicio explícito al recargar no se confunda con persistencia.

### 2026-11-05 — Verificar las entradas de las integraciones

- Evidencia: tras una integración de interfaces, el historial y detalle cliente volvieron a usar un store de muestra mientras 189 pruebas de contratos/stores seguían pasando. El navegador detectó la desconexión.
- Aprendizaje: comprobar también componentes de entrada, parámetros de URL y recorrido entre pantallas. Conservar las consultas existentes al integrar cambios visuales; un ID inválido explícito no se reemplaza por selección previa.
- Comprobación: ejecutar las regresiones DOM/HTTP de US26 y US25, además de las pruebas unitarias. El renderizado por sí solo tampoco acredita consulta real.


### 2026-11-06 — Unidad de las métricas de reportes

- Evidencia: EstadoPagosDTO devuelve cantidades por método, aunque Figma presenta importes; ReporteService delimita pagos por creación del pedido. Se contrastó con un pago registrado fuera de ese período en PostgreSQL aislado.
- Aprendizaje: verificar la unidad y fecha de referencia del DTO antes de etiquetar gráficos o tablas. No transformar cantidades en soles ni pedidos/reservas en clientes únicos.
- Comprobación: consultar docs/specs/us20/SPEC.md y repetir los casos de docs/QA-US20.md al cambiar los contratos de reportes.
### 2026-11-06 — Disponibilidad al reprogramar la reserva actual

- Evidencia: la consulta de disponibilidad incluye la ocupación de la reserva que se edita; el PUT excluye su ID al comprobar solapamientos. Las pruebas reales de US29 permitieron editar notas en la misma mesa y rechazaron un horario ocupado por otra reserva.
- Aprendizaje: no presentar la mesa actual como libre ni bloquear toda edición por esa ocupación. Identificarla como mesa actual con verificación al guardar y dejar la decisión definitiva al servidor. No inventar parámetros de exclusión que la API no admite.
- Comprobación: revisar el contrato vigente y repetir los casos documentados en docs/QA-US29.md si se modifica disponibilidad o reprogramación.


### 2026-11-06 — Revisar rutas compartidas después de un merge

- Evidencia: develop 9106980 conservó 12 definiciones duplicadas y omitió el import de mesasPendingGuard. Las 214 pruebas existentes pasaban, pero fallaba la compilación y las primeras rutas ocultaban guards posteriores.
- Aprendizaje: verificar compilación y unicidad de rutas por nivel al integrar funcionalidades. Mantener los guards al resolver conflictos; no concatenar ambas versiones de una ruta.
- Comprobación: npm.cmd run check incluye ahora el análisis de rutas; consultar scripts/routes-integration.test.mjs y docs/QA-INTEGRACION-RUTAS.md.


### 2026-11-06 — Cabecera cliente en el layout padre

- Evidencia: ClienteLayout incorpora ClientHeader; ExpiredClientShell conservaba una segunda cabecera. El recorrido visual detectó dos marcas en /cliente/reservas pese a que el build pasaba.
- Aprendizaje: comprobar el layout padre antes de añadir cabeceras a pantallas o shells internos. Reutilizar Brand y comprobar contraste en fondos claros/oscuros.
- Comprobación: scripts/visual-audit.cjs comprueba una marca y como máximo una cabecera/sidebars por ruta, además de tamaños y navegación por teclado. Su HTTP es controlado, no acredita integración real.


### 2026-11-06 — Un solo marco de navegación de operación

- Evidencia: cocina y el panel general duplicaban sidebar/cabecera con espaciados e identidad distintos. CocinaShell ahora delega en WorkspaceShell.
- Aprendizaje: los cambios del menú se implementan en el componente compartido; no copiar su HTML/CSS en otra US. WorkspaceContext conserva la identidad de la sesión.
- Comprobación: docs/QA-SIDEBAR-UNIFORME.md y scripts/sidebar-real-browser.cjs comparan medidas, enlaces y comportamiento entre páginas, escritorio/móvil y cuentas distintas.
