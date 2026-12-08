# Orbital Watch — Reglas de negocio y especificación funcional

**Versión:** 1.0.0 · **Estado:** vigente · **Ámbito:** examen / proyecto académico
**Fuente de verdad:** este documento. Si el código y este documento discrepan, el documento gana y el código se corrige.

---

## 1. Contexto del cliente

> «Allá arriba hay miles de objetos moviéndose a velocidades brutales; un error de cálculo o una tormenta solar puede tumbar comunicaciones enteras.»
>
> **Reto:** crear un servicio web en vivo que se conecte a datos satelitales reales, rastree trayectorias en tiempo real y emita alertas si hay riesgo o paso sobre una zona específica.

## 2. Objetivo del producto

Dar a un operador no especialista **conciencia situacional orbital** en una sola pantalla: qué hay arriba, dónde está ahora, cuándo pasa sobre una zona de interés, qué riesgo existe (aproximaciones y clima espacial) y cómo recibir un aviso confiable aunque la pestaña esté cerrada.

## 3. Alcance

### Dentro del alcance

- Catálogo curado de objetos en órbita a partir de elementos orbitales públicos (OMM).
- Propagación SGP4 en el navegador a partir de la época actual.
- Globo 3D con posición, órbita, traza terrestre, huella visible y zona de interés.
- Planificador de pasadas sobre una zona (lat/lon, radio, elevación mínima).
- Panel de riesgo: índice Kp, escalas NOAA R/S/G, avisos SWPC y conjunciones SOCRATES.
- Notificador de alertas por Telegram, operativo con la pestaña cerrada.
- Escenario ilustrativo de fragmentación («Kessler»).
- Interfaz bilingüe ES/EN, tema oscuro tipo centro de control.

### Fuera del alcance (explícito)

- Evasión de colisiones, maniobras, CDM operacionales o certificación de vuelo.
- Predicción real de fragmentación o de reentrada.
- Cuentas de usuario, autenticación, pagos o multiusuario.
- Histórico completo del catálogo (solo una foto vigente + caché).
- Integración con operadores (Starlink, OneWeb, etc.) más allá de sus elementos públicos.

## 4. Actores

| Actor | Descripción | Interacción |
|---|---|---|
| Operador | Persona que usa la demo | Explora, elige zona, programa alertas, conecta Telegram |
| Navegador | Cliente SPA | Propaga órbitas, calcula pasadas, dibuja el globo |
| Worker | Backend en Cloudflare | Sirve catálogo cacheado, SOCRATES, clima espacial y alertas |
| Cron | Tarea programada del Worker | Entrega alertas y mantiene cachés calientes |
| CelesTrak | Proveedor de elementos y SOCRATES | Datos públicos, sin API key |
| NOAA SWPC | Proveedor de clima espacial | Datos públicos, sin API key |

## 5. Glosario

- **OMM**: Orbit Mean-Elements Message. Formato moderno de elementos orbitales; reemplaza al TLE de ancho fijo y soporta números de catálogo de 6 dígitos.
- **SGP4**: modelo analítico de propagación usado con elementos OMM/TLE.
- **Pasada**: intervalo en que un satélite está por encima de la elevación mínima vista desde la zona.
- **Elevación**: ángulo del satélite sobre el horizonte local (0° horizonte, 90° cenit).
- **Huella**: región de la Tierra desde la que el satélite es visible.
- **Conjunción**: aproximación entre dos objetos; **TCA** es el instante de máxima aproximación.
- **Kp**: índice geomagnético planetario (0–9).
- **Escalas NOAA**: R (apagón de radio), S (radiación solar), G (tormenta geomagnética), niveles 0–5.
- **Zona**: geocerca circular `lat/lon + radio` con elevación mínima.
- **Planner/notifier split**: el navegador planifica y el servidor notifica.

## 6. Fuentes de datos y contratos

| Fuente | Uso | Endpoint | Cadencia upstream | Caché nuestra | Licencia / nota |
|---|---|---|---|---|---|
| CelesTrak GP | Elementos OMM del catálogo | `celestrak.org/NORAD/elements/gp.php?GROUP=…&FORMAT=csv` | cada 2 h | KV 14 días, refresco cada 6 h | Datos del USSF; atribución obligatoria; no redistribuir en bloque |
| CelesTrak SOCRATES Plus | Cribado de conjunciones < 5 km / 7 días | `celestrak.org/socrates/table-socrates.php?CATNR=…` | ~14 h | KV 12 h | Cribado público, no operacional |
| NOAA SWPC | Kp, escalas R/S/G, avisos | `services.swpc.noaa.gov/products/…` | 1–5 min | KV 5 min | Dominio público |
| NASA Blue Marble | Textura del globo | asset local | — | empaquetada | Dominio público |
| WhereTheISS.at | Validación manual de posiciones ISS | `api.wheretheiss.at/v1/satellites/25544` | — | — | Solo pruebas |
| SpaceX API | **No se usa** | — | — | — | No oficial e inestable (HTTP 522 comprobado) |

**Reglas de convivencia con CelesTrak**

- BR-SRC-01: nunca solicitar el mismo grupo más de una vez cada 2 h. El cron lo hace cada 6 h.
- BR-SRC-02: preferir `FORMAT=csv` (la política de CelesTrak lo exige por tamaño).
- BR-SRC-03: un `403` de CelesTrak **no** invalida el catálogo: se conservan los elementos anteriores del grupo (carry-forward).
- BR-SRC-04: si un grupo falla y no hay datos previos, se omite; nunca se inventan elementos.
- BR-SRC-05: la atribución de CelesTrak viaja dentro del catálogo servido y en la UI.

## 7. Reglas de negocio

### BR-01 · Catálogo curado
Se toman siete grupos, con muestreo uniforme determinista cuando el grupo excede el límite:

| Grupo | Límite | Tipo |
|---|---|---|
| `stations` | 40 | tripulada |
| `visual` | 110 | carga útil |
| `weather` | 80 | meteorología |
| `gps-ops` | 40 | navegación |
| `science` | 50 | ciencia |
| `geo` | 90 | geoestacionaria |
| `cosmos-2251-debris` | 120 | escombro |

*Criterio:* el catálogo servido tiene entre 350 y 600 objetos y nunca duplica un `NORAD_CAT_ID`.

### BR-02 · Deduplicación
Un objeto aparece una sola vez. Gana el primer grupo en el orden de la tabla anterior (p. ej. una estación no se recuenta como `visual`).

### BR-03 · Frescura
- El catálogo se considera **obsoleto** si `generatedAt` tiene más de **12 h**.
- El cron comprueba cada hora (`17 * * * *`) y refresca cuando el catálogo supera las **6 h** de antigüedad.
- La UI muestra «Datos en caché» cuando el catálogo servido está obsoleto o viene del seed empaquetado.

### BR-04 · Propagación en el cliente
El servidor **no** calcula posiciones para el render. Entrega elementos orbitales; el navegador propaga con SGP4 en un Web Worker a ~5 Hz. Razón: 481 objetos × 30 KB de elementos sustituyen a cientos de MB/día de posiciones y respetan el límite de 10 ms de CPU por petición.

### BR-05 · Predicción de pasadas
- Ventana: **12 h** desde «ahora» (o desde el instante simulado).
- Paso de muestreo: **90 s**, con refinamiento de ascenso/descenso por bisección (~1 s) y culminación por búsqueda ternaria.
- Elevación mínima: la definida en la zona (0–80°).
- Se excluyen escombros (`kind = debris`) y **etapas gastadas** (nombres con `R/B`, `DEB`, `AKM`, `PKM`, `ROCKET`, `STAGE`, `MOTOR`, `FAIRING`, `ADAPTER`, `SHROUD`, `UPPER`).
- Se descartan objetos con período > 800 min (no aplica el concepto de pasada).
- Se descartan objetos cuya latitud máxima alcanzable no llega a la zona.
- Máximo devuelto: **90 pasadas**, ordenadas por hora de culminación.

*Criterio:* para la zona por defecto (Potosí, 50 km, 10°) aparecen pasadas en las próximas 12 h y todas tienen `rise < peak < set`.

### BR-06 · «Visible» vs «sobre la zona»
Son dos conceptos distintos y se muestran por separado:
- **Visible**: el satélite está sobre la elevación mínima (puede verse desde la zona).
- **Sobre la zona**: el punto subsatelital cae dentro del radio de la zona en la culminación.

### BR-07 · Validación de zona
`lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`, `radiusKm ∈ [5, 2000]`, `minElevation ∈ [0, 80]`, nombre de 1–48 caracteres. Una zona inválida se rechaza con `400`.

### BR-08 · Programación de alertas
- El navegador envía como máximo **60** pasadas por sincronización.
- Solo eventos entre `ahora − 5 min` y `ahora + 7 días`.
- La clave de deduplicación es `(kind, sat_id, watch_id, at)` con `at` redondeado al minuto; reenviar la misma programación no duplica alertas.
- Cada navegador tiene un `watch id` aleatorio persistido en `localStorage`; nunca se usa un id global compartido.
- Al cambiar la zona (o elegir un atajo de ciudad), se reemplaza la programación pendiente de ese `watch`: se eliminan las alertas de pasada aún no enviadas de la zona anterior y se insertan las nuevas en un solo batch de D1.

### BR-09 · Notificador
- Cron cada **15 min** (`*/15 * * * *`).
- Ventana de entrega: eventos con `at ∈ [ahora − 2 min, ahora + 15 min]` y `sent_at IS NULL`.
- Un fallo de Telegram deja `sent_at` nulo (reintento en la siguiente pasada dentro de la ventana).
- Sin chat vinculado, la alerta **no** se marca como enviada; si el operador vincula Telegram antes del evento, se entrega.
- `TELEGRAM_NOTIFICATIONS_ENABLED=false` detiene el envío automático del cron para todo el despliegue; el feed local sigue registrando alertas y los envíos manuales de prueba siguen disponibles.
- «Pausar alertas» en Ajustes elimina el `watch` y sus alertas pendientes de ese navegador y detiene la programación; al reactivar la programación se vuelve a sincronizar.

### BR-10 · Telegram
- Solo se puede escribir a chats que hayan iniciado el bot (`/start`).
- `chat_id` debe cumplir `^-?\d{5,20}$`.
- El token del bot es un secreto de Worker (`TELEGRAM_BOT_TOKEN`), nunca viaja al cliente.
- El botón «Detectar chat» usa `getUpdates` y muestra los chats recientes.

### BR-11 · Riesgo por clima espacial
- Kp actual y máximo de 24 h desde la serie SWPC.
- Escala G derivada de Kp: 5→G1, 6→G2, 7→G3, 8→G4, 9→G5.
- Severidad compuesta: `max(R,S,G) ≥ 3` crítica; `≥ 1` advertencia; `0` nominal.
- Se genera **una** alerta de clima espacial por combinación fecha + bloque de 3 h + niveles R/S/G.
- Los avisos SWPC mostrados son los de las últimas **48 h** (máx. 16).

### BR-12 · Conjunciones (SOCRATES)
- Se consultan por objeto seleccionado.
- Umbral del proveedor: **5 km** en los próximos **7 días**.
- Orden: TCA ascendente.
- Severidad de fila: `range ≤ 0.5 km` o `prob ≥ 0.01` → crítica; `range ≤ 2 km` o `prob ≥ 0.001` → advertencia; resto informativa.
- Pares **atracados o co-locados** (rango ≤ 2 km y probabilidad ≥ 0,5) se clasifican como informativos y se etiquetan como «atraque»: no son riesgo de colisión.
- Solo se muestran conjunciones con TCA **futura**; las pasadas se descartan.
- Se muestra siempre la fecha de corte del proveedor (puede tener ~14 h).
- **No** se presentan como aviso operacional.

### BR-13 · Escenario Kessler
- 600 fragmentos, semilla determinista `20261206`.
- Propagación con movimiento relativo linealizado (Clohessy–Wiltshire) y decaimiento temporal 60×.
- La banda de altitud y el número de objetos afectados se calculan en vivo.
- Etiquetado como **DEMO** y con descargo visible.

### BR-14 · Límites de servicio
- Máximo **200** zonas (`watches`) en D1.
- Máximo 100 filas devueltas por `/api/alerts`.
- Máximo 25 zonas evaluadas por pasada de cron (las más antiguas).

### BR-15 · Idioma
- ES por defecto; EN disponible.
- La preferencia se guarda en `localStorage` (`ow:locale`).
- El contenido generado por el servidor (avisos SWPC, nombres de satélites) puede permanecer en su idioma original.

### BR-16 · Privacidad
- Sin cuentas ni cookies de seguimiento.
- Solo se almacena: zona, idioma, chat de Telegram, preferencias de globo (textura y pausa) y programación de alertas.
- «Restablecer datos locales» borra todas las claves `ow:*` y elimina el `watch` del servidor junto con sus alertas pendientes.

### BR-17 · Descargo de responsabilidad
La aplicación es educativa. Las órbitas dependen de la edad de los elementos; la precisión se degrada con el tiempo. No debe usarse para navegación, operaciones espaciales ni decisiones de seguridad.

## 8. Requisitos funcionales

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| FR-01 | Ver catálogo con búsqueda y filtros | Buscar «ISS» devuelve ISS (ZARYA) y resalta la fila |
| FR-02 | Globo 3D en vivo | Los puntos se mueven; el HUD muestra hora UTC, hora local con desfase y FPS; la textura diurna/nocturna se cambia desde el globo o Ajustes |
| FR-03 | Selección de objeto | Clic en el globo o en la lista abre la telemetría |
| FR-04 | Órbita y traza | Al seleccionar se dibujan órbita, traza terrestre y huella |
| FR-05 | Telemetría | Altitud, velocidad, período, inclinación, excentricidad, edad TLE |
| FR-06 | Zona editable | Lat/lon/radio/elevación, atajos de ciudad y «elegir en el globo» |
| FR-07 | Planificador | Lista de pasadas con hora, elevación, azimut y duración |
| FR-08 | Salto temporal | Clic en una pasada lleva el reloj a su culminación |
| FR-09 | Línea de tiempo | Rango −1 h…+12 h; «volver a vivo» |
| FR-10 | Clima espacial | Kp, escalas R/S/G, serie de 7 días y avisos |
| FR-11 | Conjunciones | Tabla SOCRATES del objeto seleccionado |
| FR-12 | Alertas | Feed con programadas, enviadas y expiradas |
| FR-13 | Telegram | Detectar chat, guardar ID, enviar prueba y pausar alertas |
| FR-14 | Kessler | Iniciar, pausar, salir; banda y objetos afectados |
| FR-15 | Bilingüe | Cambiar ES/EN sin recargar y sin claves sin traducir |
| FR-16 | Móvil | Globo + panel inferior usables a 390 px de ancho |

## 9. Requisitos no funcionales

| ID | Requisito | Presupuesto |
|---|---|---|
| NFR-01 | Peticiones al Worker | < 100 000/día (free tier) |
| NFR-02 | CPU por invocación | < 10 ms (free tier) |
| NFR-03 | Cron | ≤ 5 triggers; usamos 2 |
| NFR-04 | KV | ≤ 100 000 lecturas/día; ≤ 1 000 escrituras/día |
| NFR-05 | D1 | ≤ 5 M filas leídas/día; ≤ 100 000 escritas/día; ≤ 50 consultas por invocación (free tier) |
| NFR-06 | Primera carga útil | shell < 150 KB gzip; globo diferido |
| NFR-07 | Interacción | 60 fps con GPU; degradación elegante sin WebGL |
| NFR-08 | Accesibilidad | foco visible, roles ARIA en diálogos/switch, contraste AA en texto principal |
| NFR-09 | Seguridad | CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; token de admin solo por header/secreto |
| NFR-10 | Observabilidad | `wrangler tail` y `[observability]`; `/api/health` con estado de D1 y catálogo |

## 10. Modelo de datos

### D1 · `watches`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | TEXT PK | 4–64 chars `[A-Za-z0-9_-]`, aleatorio por navegador |
| `name` | TEXT | 1–48 chars |
| `lat`, `lon` | REAL | BR-07 |
| `radius_km` | REAL | 5–2000 |
| `min_elevation` | REAL | 0–80 |
| `chat_id` | TEXT NULL | regex Telegram |
| `created_at` | TEXT | ISO-8601 |

### D1 · `alerts`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | TEXT PK | `${watch}:${sat}:${minuto}` o `sw:…` |
| `kind` | TEXT | `pass` \| `conjunction` \| `spaceweather` |
| `severity` | TEXT | `info` \| `warning` \| `critical` |
| `title`, `body` | TEXT | texto para UI/Telegram |
| `sat_id`, `sat_name` | INTEGER/TEXT | nullable |
| `watch_id`, `watch_name` | TEXT | nullable |
| `at` | TEXT | instante del evento |
| `created_at` | TEXT | alta |
| `sent_at` | TEXT NULL | entrega confirmada |

Índice único: `(kind, COALESCE(sat_id,-1), COALESCE(watch_id,'-'), COALESCE(at,'-'))`.

### KV

| Clave | Contenido | TTL |
|---|---|---|
| `catalog:v3` | Catálogo completo | 14 días |
| `soc:{catnr}` | Reporte SOCRATES | 12 h |
| `swpc:v2` | Clima espacial normalizado | 5 min |

## 11. Contrato de API

| Método | Ruta | Entrada | Salida | Caché |
|---|---|---|---|---|
| GET | `/api/health` | — | estado, versión, D1, catálogo | no-store |
| GET | `/api/config` | — | nombre, Telegram, fuentes, límites | 300 s |
| GET | `/api/catalog` | — | `{catalog, servedAt, stale}` | 300 s + edge |
| GET | `/api/spaceweather` | — | `{weather}` | 120 s + edge |
| GET | `/api/conjunctions` | `catnr` | `{report}` | 600 s + edge |
| GET | `/api/alerts` | `limit` | `{alerts[]}` | no-store |
| POST | `/api/watch` | `{watch, passes[]}` | `{watch, scheduled, evaluated}` | no-store |
| DELETE | `/api/watch/:id` | — | `{ok}` | no-store |
| POST | `/api/telegram/detect` | — | `{configured, chats[]}` | no-store |
| POST | `/api/telegram/test` | `{chatId}` | `{ok}` | no-store |
| POST | `/api/admin/refresh` | header `x-admin-token` | `{catalog, weather}` | no-store |

Errores: `{ error, detail? }` con códigos 400/401/404/405/429/500/502/503.

## 12. Umbrales de alerta

| Evento | Condición | Severidad |
|---|---|---|
| Pasada | culminación en ventana de 15 min | info |
| Tormenta geomagnética | G ≥ 1 | warning (G ≥ 3 critical) |
| Apagón de radio | R ≥ 1 | warning (R ≥ 3 critical) |
| Tormenta de radiación | S ≥ 1 | warning (S ≥ 3 critical) |
| Conjunción | rango ≤ 2 km o prob ≥ 0.001 | warning |
| Conjunción | rango ≤ 0.5 km o prob ≥ 0.01 | critical |

## 13. Aceptación de la demo

1. `pnpm dev` abre la app; el globo muestra ≥ 350 objetos moviéndose.
2. Buscar «ISS», seleccionarla; la telemetría muestra ~420 km y ~7.66 km/s.
3. La órbita, la traza y la huella se dibujan.
4. En Pasadas, la zona Potosí produce una lista ordenada por culminación; los atajos de ciudad cambian la zona sin escribir coordenadas.
5. Clic en una pasada: el reloj salta y el globo enfoca al satélite.
6. En Riesgo, Kp y escalas se muestran; ISS tiene al menos una conjunción SOCRATES.
7. Con Telegram configurado, «Enviar prueba» llega al móvil.
8. Una pasada programada llega a Telegram ≤ 15 min antes, con la pestaña cerrada.
9. «Simular colisión» genera 600 fragmentos y una banda de altitud.
10. Cambiar a EN actualiza toda la UI sin recargar.

## 14. Decisiones de arquitectura

| ID | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| ADR-01 | Vue 3 + Vite SPA | Nuxt SSR | SSR no aporta a un dashboard 100 % dinámico y consume el CPU de 10 ms |
| ADR-02 | Planner en el navegador / notifier en el servidor | Calcular pasadas en el cron | 481 objetos × 12 h excede 10 ms de CPU; el navegador sí puede |
| ADR-03 | Nube de puntos GPU propia | Capa `points` de globe.gl | `pointAltitude` dibuja barras radiales para GEO/HEO |
| ADR-04 | OMM (`json2satrec`) | TLE de ancho fijo | El TLE no soporta catálogo de 6 dígitos (agotado en jul-2026) |
| ADR-05 | SOCRATES para conjunciones | Cribado propio | Datos reales del USSF frente a una aproximación casera |
| ADR-06 | i18n propia de ~60 líneas | vue-i18n | Menos dependencias, claves tipadas, sin compilador de mensajes |
| ADR-07 | Dos Web Workers | Uno solo | Una exploración de 1–2 s no debe congelar el render |
| ADR-08 | D1 + KV | Solo D1 o solo KV | D1 para integridad/dedupe; KV para blobs con TTL |

## 15. Limitaciones conocidas

- La precisión depende de la edad de los elementos: típicamente 1–3 km/día en LEO.
- SOCRATES es un cribado público con retraso de hasta ~14 h.
- No se modelan maniobras, arrastre variable, actitud ni incertidumbre covariante.
- El escenario Kessler es una visualización, no una simulación de fragmentación.
- El catálogo es una muestra; no representa los ~40 000 objetos catalogados.
- La entrega de alertas depende de que el navegador haya programado la zona al menos una vez (el servidor no planifica pasadas por sí solo).
