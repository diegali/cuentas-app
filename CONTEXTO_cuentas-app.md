# Contexto: App "Mis Cuentas" (cuentas-app)

## Qué es
PWA que reemplaza una planilla Excel de economía personal mensual.
Repo: github.com/diegali/cuentas-app (GitHub Pages, rama main, carpeta raíz)

## Stack
- HTML/CSS/JS vanilla, sin frameworks ni npm, todos los `<script>` son `type="module"`
- Firebase Auth (email/contraseña) + Firestore
- Imports de Firebase SIEMPRE con URL completa de gstatic (nunca estilo npm "firebase/app")

## Estado: los módulos están completos y en producción
- `index.html` → login
- `app.html` → shell con 4 tabs, orden: **Panel** (tab activo por defecto, `data-tab="extra"` en el código aunque el botón dice "Panel"), Total, Tarjetas, Imp. y Servicios
- `css/styles.css` → tema fintech con modo claro (predeterminado) y oscuro, acento teal/verde agua y estilos responsive. Variables en `:root` cubren superficies, inputs, fechas, foco y sombras
- `js/firebase-config.js`, `js/auth.js`, `js/app.js` → login, logout, navegación de tabs
- `js/impserv.js` → Impuestos y Servicios
- `js/tarjetas.js` → Tarjetas
- `js/extra.js` + `js/vencimientos.js` + `js/deudalau.js` → submódulos de Panel/Extra (Saldos por cuenta, Ahorro, Disponible diario, Vencimientos del mes, Debe Lau)
- `js/total.js` → resumen anual con selector de año
- `js/utils.js` → funciones compartidas, avisos, confirmaciones modales y wrappers de escritura con estado de guardado
- `js/pwa.js`, `manifest.webmanifest`, `sw.js`, `assets/icons/` → instalación y soporte PWA

## Funciones compartidas en `js/utils.js`
Se usa para eliminar duplicación entre módulos y centralizar operaciones comunes. Exporta:
- `formatearMonto(valor)` — formato común de pesos
- `TARJETAS` — array `["VISA HIPOTECARIO", "VISA FRANCES", "CORDOBESA", "MC MERCADO PAGO", "NARANJA X"]`, centraliza nombres que antes estaban declarados en varios módulos
- `obtenerHoyISO()` — obtiene la fecha actual como `YYYY-MM-DD`
- `observarCambioDeDia(callback)` — detecta el cambio de fecha local al llegar medianoche o al volver a la pestaña; devuelve una función para cancelar la observación
- `clasificarFecha(fechaISO, hoyISO)` — devuelve `"fecha-pasada"`, `"fecha-hoy"` o `""`; comparación estricta `<`, usada en impserv.js y vencimientos.js
- `armarIdPeriodo(tarjeta, mes, anio)` — arma el id `tarjeta_mes_anio` reemplazando espacios por `_`
- `formatearUSD()`, `parsearMonto()` y `mostrarAviso()` — formato, lectura de montos y modal de aviso compartidos
- `confirmarAccion(opciones)` — abre el modal común de confirmación y devuelve una promesa con el resultado
- `guardarLoteFirestore(db, operaciones)` — guarda una serie de escrituras en una única operación atómica de Firestore
- Wrappers de `addDoc`, `deleteDoc`, `setDoc` y `updateDoc` — muestran el estado de las escrituras en Firestore; detalle en “Estados de guardado”

**OJO — no todo se unificó:** `tarjetas.js` tiene su propia lógica de fecha en `actualizarEstadoPeriodo()` con comparación `<=` (no `<`), a propósito distinto de `clasificarFecha()` — no compartir esa función ahí. `deudalau.js` tiene su propio `idPeriodoLau()` (`mes_anio`, sin tarjeta) — es un formato distinto, no duplicación, no tocar.

## Reglas generales y decisiones previas

**Vencimientos en vivo:** `vencimientos.js` escucha `impuestosServicios`, cada doc de `tarjetasPeriodos` y la colección `tarjetas` filtrada por mes/año. El listener de `tarjetas` se agregó porque los gastos individuales viven en esa colección y, sin él, el panel quedaba desactualizado hasta hacer F5.

**Patrón para recordar:** cualquier dato derivado que dependa de otra colección necesita su propio `onSnapshot`; una lectura puntual (`getDocs`/`getDoc`) sin listener no se entera de cambios sin F5.

**CSS y temas:** `--input-bg` y `--hoy` ya están definidas en `:root`. El tema claro usa blanco, grises claros y acento teal; el modo oscuro tiene sus propias superficies y acento verde agua. Los importes usan números tabulares para alinear sus cifras.

## Módulo "Impuestos y Servicios" (tab-impserv)
- Selector de mes/año, botón "Copiar mes anterior" (con confirmación), accesos rápidos editables (`users/{uid}/config/accesosRapidos`)
- Alta: nombre (MAYÚSCULAS), monto, fecha de vencimiento, monto Lau (opcional)
- El formulario de alta y el de creación de accesos rápidos están dentro de `<details>` plegados por defecto. Los botones de acceso rápido ya existentes siguen visibles.
- Listado: checkbox pagado, monto editable (foco selecciona todo, blur formatea y guarda, Enter quita foco), fecha editable, campo Lau (solo visible si `montoLau > 0`, se carga solo al crear el ítem), borrar
- Resaltado: fila roja si venció y no está pagado (`fecha-pasada`), celeste si vence hoy (`fecha-hoy`). En móvil, cada item ocupa dos filas: check/nombre truncado/fecha/borrar arriba; monto y Lau en columnas etiquetadas abajo
- Firestore: `users/{uid}/impuestosServicios` → `{nombre, monto, montoLau, vencimiento, mes(0-11), anio, pagado}`

## Módulo "Tarjetas" (tab-tarjetas)
- Selector de tarjeta como `<select>` nativo con opciones de `TARJETAS` (centralizado en utils.js); al cambiar la selección se vuelven a cargar gastos y período. También hay selector de mes/año
- Período por tarjeta en `users/{uid}/tarjetasPeriodos/{armarIdPeriodo()}`: `fechaCierre`, `fechaVencimiento` (autoguardado), checkbox `pagado` (resalta `.periodo-fechas` y muestra "PAGADO"). En la interfaz, Cierre, Vencimiento y Pagado ocupan tres columnas con rótulos encima; el check y "PAGADO" quedan juntos en una fila
- Ítems fijos calculados y guardados en el doc de tarjetasPeriodos (NO son docs de la colección `tarjetas`):
  - CORDOBESA: sello (auto 1.5%, override manual campo `sello`), comisión (`comision`), IVA (`iva`)
- MC MERCADO PAGO: solo sello (mismo criterio), sin comisión ni IVA
- Alta de gasto: descripción, monto, cuota actual/total (opcional, genera un doc por cuota restante), monto Lau, débito automático (genera 24 meses, constante `MESES_DEBITO_AUTOMATICO`)
- El formulario de alta de gastos está dentro de un `<details>` plegado por defecto; conserva el mismo `id` y los mismos eventos de `tarjetas.js`
- Totales en vivo: "Total del mes" (resta montoLau + suma fijos), "Te debe Lau" (suma montoLau), "Total general" (bruto)
- Firestore: `users/{uid}/tarjetas` → `{tarjeta, descripcion, monto, montoLau, cuotaActual, cuotaTotal, mes, anio, debitoAutomatico}`. Query `where tarjeta/mes/anio + orderBy descripcion` → requiere índice compuesto (ya creado)

## Módulo "Panel/Extra" (tab-extra)
Sin selector de mes propio en ninguno de los submódulos (se sacó a propósito): `mesActual`/`anioActual` fijos en el mes de hoy. Un solo encabezado de mes arriba de todo el tab.

**Saldos por cuenta** (`extra.js`): alta nombre/saldo/tipo (banco/billetera/efectivo), agrupadas en filas por tipo (Billetera→Banco→Efectivo), logo opcional por cuenta (campo texto con nombre de archivo, imagen subida a mano a `assets/logos/`, sin picker). Las cuentas se pueden reordenar arrastrando el control de agarre dentro de su grupo; el orden se guarda como `orden` en Firestore. Colección `users/{uid}/cuentas` → `{nombre, saldo, tipo, logo?, orden?}`. Total en variable global `totalCuentasActual`.

**Guardar** (`extra.js`): dinero reservado para el mes siguiente, en una lista simple nombre+monto editable. El botón de alta dice "Agregar para el mes siguiente". Firestore: `users/{uid}/ahorros` → `{nombre, monto}`. Total en `totalAhorroActual`.

**Disponible diario** (`extra.js`): input fecha próximo cobro (`users/{uid}/config/diaCobro`). Fórmula: `(totalCuentasActual - totalAhorroActual - totalVencimientos + totalLau) / diasRestantes`. `totalVencimientos` viene de `calcularTotalVencimientosMes()` (vencimientos.js), `totalLau` de `calcularTotalLauPendiente()` (deudalau.js). Se recalcula ante cambios en cuentas, ahorro, fecha de cobro, Debe Lau y las fuentes de vencimientos.

**Vencimientos del mes** (`vencimientos.js`): combina ítems no pagados de impuestosServicios (monto BRUTO, sin restar Lau) + vencimientos de tarjetas no pagadas (monto bruto + sello/comisión/IVA si aplica), ordenado por fecha. Mismo resaltado rojo/celeste que impserv. Tiempo real completo. Exporta `calcularTotalVencimientosMes(uid, mes, anio)` — versión sin DOM para reusar en Disponible diario, debe usar monto BRUTO (`total += item.monto`), nunca restar montoLau ahí.

**Debe Lau** (`deudalau.js`): junta ítems con `montoLau > 0` de impuestosServicios + tarjetas. Un solo checkbox "pagado" por mes (no por ítem), en `users/{uid}/lauPeriodos/{mes}_{anio}`. Al pagar, la lista se atenúa y tacha. Exporta `calcularTotalLauPendiente(uid, mes, anio)`.

## Módulo "Total" (tab-total)
`js/total.js`. Grilla de 12 tarjetas (4x3) con selector de año que ofrece desde cinco años antes hasta cinco años después del actual. Las opciones se generan dinámicamente en JavaScript. Al cambiar de año, cancela las suscripciones anteriores, reinicia los totales y escucha tarjetas, impuestos/servicios e ingresos del año elegido con `onSnapshot` (`where anio ==`, sin filtrar mes). Cada tarjeta muestra Ingreso (editable, guardado en `users/{uid}/ingresos/{mes}_{anio}`), Tarjetas, Imp./Servicios y Diferencia (verde/rojo). Los montos son NETOS (restando montoLau), a propósito distinto de Vencimientos, que usa bruto. Solo el mes actual del año actual se resalta con borde dorado.

## Reglas de Firestore
Solo el dueño lee/escribe sus propios datos, patrón `users/{userId}/{document=**}`. Ya configuradas.

## Bugs y gotchas conocidos
- Import de Firebase: URL completa gstatic, nunca estilo npm
- Índice compuesto: falta cuando se combina `where` + `orderBy` en campos distintos (Firebase da el link para crearlo); solo `where` con igualdades no lo necesita
- Callbacks de `onSnapshot` con `await` adentro deben ser `async (snapshot) => {...}`
- Inputs de fecha necesitan `background` claro + `color-scheme: dark`
- En escritorio, el botón de borrar usa fondo oscuro y borde blanco sobre filas rojas (`fecha-pasada`); en móvil el tacho es transparente y blanco para conservar contraste sin un bloque grande
- Nombres de tarjetas: centralizados en `TARJETAS` (utils.js); si se agrega/renombra una tarjeta, tocarlo solo ahí
- Cálculos que existen en dos versiones (ej. render en pantalla + función exportada para reusar) pueden desincronizarse si se cambia la fórmula en una sola — revisar ambas
- `${variable}` escrito directo en un `.html` es texto literal, no se evalúa — solución: `<span>` vacío + `textContent` desde JS
- IDs duplicados en el HTML rompen en silencio (el segundo elemento queda sin listener)
- Ante "no se actualiza sin F5" verificar primero si es falta de listener (`onSnapshot`) o versión vieja de JS cacheada (probar Ctrl+Shift+R antes de asumir bug de lógica)

## Cambios funcionales y visuales registrados

**Tipografía:** se cambió de `'Segoe UI'` a `'Inter'` (Google Fonts, pesos 400-800), cargada en `index.html` y `app.html`. `font-family` en `css/styles.css` es `'Inter', 'Segoe UI', sans-serif`.

**Disponible diario destacado:** el bloque se movió al principio del tab Panel/Extra (antes de "Saldos por cuenta"), envuelto en `<section class="bloque-disponible-destacado">` con un degradado teal, contraste alto y el número de "Disponible por día" agrandado. Es el dato que el usuario más consulta a diario.

**Actualización en vivo de Disponible diario:** se agregaron listeners `onSnapshot` sobre `impuestosServicios` (mes/año), `tarjetas` (mes/año) y cada doc de `tarjetasPeriodos` (uno por tarjeta), todos disparando `calcularDisponibleDiario()`. También se eliminó un listener duplicado de `lauPeriodos` en `iniciarModulo()`.

**Bloqueo de período pagado en Tarjetas:** al tildar "pagado", se bloquean el alta de gastos y la edición/borrado de ítems. `periodoPagadoActual` se actualiza desde `escucharFechasPeriodo()`, `guardarGasto()` se protege con una guardia y se bloquean los controles de `#form-tarjeta` y `#lista-tarjeta` salvo el checkbox de débito automático.

**Ahorros (metas):** módulo separado de "Guardar". Las metas compartidas con Lau pueden ser en pesos o dólares y se guardan en `users/{uid}/metasAhorro` → `{nombre, moneda: "ARS"|"USD", montoPropio, montoLau}`. Muestra aportes por separado, total por meta y los subtotales en pesos y dólares en líneas distintas. En móvil, cada meta pone nombre y borrar arriba, con los importes "Vos", "Lau" y "Total" en una sola línea; hasta 360 px reduce a 9 px la tipografía de los montos para que entren completos. `formatearUSD()` muestra el prefijo `USD`. Las metas no se suman a Disponible diario.

**Selector de tarjetas:** el selector visual de botones fue reemplazado por un dropdown nativo accesible. El campo muestra la etiqueta "Tarjeta", la selección actual y una flecha; conserva la carga de gastos y fechas al elegir otra opción. El listado de opciones del sistema lo presenta el navegador o el dispositivo.

**Formularios plegables:** en Tarjetas, Impuestos y Servicios, los formularios para agregar quedan cerrados hasta tocar su rótulo "Agregar…". También se pliega el formulario para crear accesos rápidos, pero los accesos existentes siguen visibles. Se mantienen los IDs de los formularios y la lógica de JavaScript; CSS oculta explícitamente el contenido cuando el `<details>` está cerrado.

**Período de Tarjetas:** los controles de cierre, vencimiento y pagado quedan separados de la navegación mensual y alineados en tres columnas, cada uno con su rótulo arriba. El checkbox y el estado "PAGADO" aparecen juntos y centrados en el mismo control.

**Exportar "Debe Lau" por WhatsApp:** botón `#ld-enviar-whatsapp` en `deudalau.js`. Se arma una tarjeta HTML fuera de pantalla en `app.html` y se convierte en PNG con html2canvas. En móviles usa `navigator.share({ files })`; en PC copia la imagen al portapapeles para pegarla en WhatsApp Web, con descarga PNG como alternativa. `ultimoCombinado` mantiene el arreglo compartido entre el render y la imagen, con orden alfabético en español.

**Avisos y confirmaciones modales:** `#modal-aviso` muestra mensajes informativos mediante `mostrarAviso(texto)`. `#modal-confirmacion` y `confirmarAccion(opciones)` muestran confirmaciones con botones claros, control de foco y estilo móvil. Las eliminaciones de cuentas, ahorros, metas, consumos de tarjetas e impuestos/servicios usan este modal; también confirma la copia del mes anterior. Tocar fuera o pulsar Escape no lo cierra: solo se cierra con Cancelar o con el botón de acción. Siguen existiendo algunos `alert()` nativos para validaciones de cuotas y las instrucciones de instalación PWA.

**Instalación como aplicación:** se agregó `manifest.webmanifest`, iconos PWA y etiquetas de instalación/tema en `index.html` y `app.html`. `js/pwa.js` registra el service worker al cargar la página y controla el botón “Instalar”. Usa el aviso nativo del navegador cuando está disponible, oculta el botón si la app ya está instalada y muestra instrucciones para iOS u otros navegadores cuando la instalación debe iniciarse desde el menú. `sw.js` contiene la lógica de caché. Diego administra la versión de caché y no hay que cambiarla.

**Adaptación al Nubia Focus 5G:** `css/styles.css` contiene reglas responsive para anchos de hasta 480 px y ajustes más compactos hasta 420 px. Se adaptaron encabezado, pestañas, formularios, controles táctiles, selectores de mes, fechas, filas de datos, cuentas y grilla anual. En Saldos por cuenta, el nombre ocupa una fila y el saldo/acciones otra. En Tarjetas, los items son compactos y el nombre largo termina en puntos suspensivos. En Impuestos/Servicios, el item usa dos filas: check, nombre, fecha y borrar arriba; Monto y Lau en columnas abajo. Debe Lau usa botones "Mes sig." y "Enviar" en una línea, con nombres truncados. Los tachos mantienen áreas táctiles amplias y los estilos consideran `env(safe-area-inset-bottom)`.

**Selector de año en Total:** se reemplazó el rótulo del año fijo por un `<select>` generado desde `js/total.js`. Las opciones se crean en un rango de cinco años antes y después del actual. Esto corrigió el problema de que el selector aparecía sin opciones. Al cambiar de año se detienen los listeners anteriores, se reinician los datos y se vuelven a suscribir las tres fuentes. Si se cambia el año antes de que termine la autenticación, después se carga la selección vigente.

**Estados de guardado de Firestore:** se agregó en `app.html` el indicador accesible `#estado-guardado` y sus estilos en `css/styles.css`. `utils.js` envuelve `addDoc`, `deleteDoc`, `setDoc` y `updateDoc`; los módulos que escriben datos usan esos wrappers. El indicador muestra “Guardando…”, “Guardado” o un error, agrupa escrituras simultáneas y se oculta después de un tiempo. Los errores se registran en consola y se vuelven a lanzar para que el flujo existente pueda manejarlos.

**Reordenamiento táctil de cuentas:** cada tarjeta de cuenta tiene un control de agarre. El movimiento se maneja con Pointer Events y se puede usar con mouse o pantalla táctil. El orden solo se cambia dentro del grupo Banco, Billetera o Efectivo. Al soltar, se guarda un campo numérico `orden` en lote; el estado visual de arrastre debe limpiarse al soltar o cuando el navegador cancela el gesto.

**Validación reciente:** se comprobaron la sintaxis de `tarjetas.js` y `styles.css`, IDs HTML únicos, la lista de opciones y el cambio de tarjeta con llamadas a los listeners de datos y período. Se verificó que las altas comiencen plegadas y se abran al tocar su rótulo. Cierre, Vencimiento y Pagado se probaron alineados a 320, 360, 390, 420, 480 y 1280 px; también se comprobó que "PAGADO" quede junto al checkbox. `git diff --check` pasó para `app.html` y `css/styles.css`. En estas correcciones no se modificaron archivos JavaScript ni `sw.js`. No se hizo una prueba conectada a Firebase ni en un teléfono físico.

## Rendimiento de Disponible diario
Se revisó como posible refactor y se concluyó que no es urgente porque la app funciona bien. El cálculo puede repetir lecturas de Firestore al actualizarse sus fuentes. Si aparece lentitud, medir primero y considerar reutilizar en memoria los datos recibidos por snapshots. No se modificó este comportamiento.

## Preferencias de trabajo del usuario
- Modo principiante: indicar directamente qué cambiar, con explicación mínima y un cambio a la vez
- Entregar solo los archivos modificados; no hace falta generar un ZIP
- Diego cambia la versión de caché en `sw.js`; no modificarla
- Fragmento a cambiar, no el archivo completo (salvo archivo nuevo)
- Trabaja en español
- Ya tiene experiencia con este stack (Firebase + vanilla JS + GitHub Pages) en otros proyectos propios (JOOLI CateringDesk, Redeterminaciones 800/16)

## Próximos pasos posibles
- Terminar limpieza CSS: variables `--input-bg` y `--hoy` (pospuesto a la próxima sesión de estética)
- Evaluar si conviene unificar `parsearMonto` en los módulos que todavía mantienen una copia local
- Medir el rendimiento de “Disponible diario” antes de implementar cambios para reducir lecturas repetidas
- Evaluar si “Metas de ahorro” necesita orden alfabético u otro criterio de orden
- Cambios estéticos generales (pendientes, sin urgencia)
