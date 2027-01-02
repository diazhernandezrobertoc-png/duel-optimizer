# DUEL OPTIMIZER: informe de datos (31/12/2026)

## Cobertura
| Dato | Resultado |
|---|---|
| Cartas TCG (sin fichas) | 14.108 |
| Nombre español verificado en la base oficial | 9 |
| Nombre español de fuente secundaria | 14.034 |
| Nombre español pendiente (incluye 9 diferencias entre fuentes) | 65 |
| Cartas con impresión en español | 14.002 |
| Cartas con cardmarketMetacardId | 13.998 |
| Productos de Cardmarket distintos | 28.942 |
| Impresiones ES con producto | 26.458 de 39.760 (67 %) |
| Relaciones textuales directas | 2.879 |
| Banlist TCG 19/10/2026 | 0 discrepancias |
| Imágenes almacenadas | 0 |

YGJSON 0.6.0 (23/12/2026), huellas SHA-256 comprobadas. Detalle: data/informe-cobertura.json.

## Fuentes y condiciones
- yaml-yugi: textos de cartas (c) Studio Dice/Shueisha, TV Tokyo, Konami. Su código es AGPL-3.0 (aquí no se usa). No he visto una licencia que autorice redistribuir los textos.
- yaml-yugi-limit-regulation: regulaciones e historial (76 listas); misma separación código/datos.
- Konami (yugioh-card.com): lista vigente, transcrita en data/oficial/. La fecha sale de la propia página de la lista. No confirma por escrito su alcance europeo; la web europea de Konami no mostraba fecha.
- YGJSON: según su README, herramientas MIT y datos CC BY 4.0; ids de Cardmarket por correspondencia 1:1. Integrado con tu permiso. Exige atribución (está en Ajustes). Sus datos provienen a su vez de Konami, Yugipedia, YGOPRODeck, TCGCSV y Cardmarket, cada uno con sus condiciones.
- YGOPRODeck: pide descargar y realojar las imágenes, sin enlazarlas. El arte sigue siendo de Konami.
- Cardmarket: no admite solicitudes nuevas de API. Sin scraping y sin precios.
- Cloudflare R2: gratis hasta 10 GB-mes, 1M escrituras y 10M lecturas al mes; salida gratis.

## Pendiente
1. 33 % de las impresiones ES sin producto. El formato del enlace directo ?idProduct= no se ha podido comprobar.
2. Imágenes: publicar worker/ y el bucket R2. Las ilustraciones alternativas ya tienen ID (YGJSON) y se muestran cuando hay proxy.
3. Edición (1ª, ilimitada, limitada): solo consta donde hay producto identificado.
4. Nombres de arquetipo en español.
5. Combos: no hay rutas verificadas, por eso no existe esa categoría.
6. Actualización automática: .github/workflows/catalogo.yml sin probar; necesita tu GitHub y Cloudflare.
7. check-banlist.mjs sin probar contra la web. Una lista nueva se transcribe a data/oficial/banlist-tcg.json antes de importar.
8. Sinergias y genéricas son amplias (cientos por carta) y de confianza media o baja.
9. Supabase: esquema y carga probados en PostgreSQL local; no hay proyecto real conectado.

## Legal
No soy abogado. Antes de publicar en abierto, ten en cuenta que textos e imágenes son propiedad de Konami y otros.

## Fase 3 (31/12/2026): estado
PUBLICADA en https://duel-optimizer.fitlab-web.workers.dev (31/12/2026). La columna «Sin probar en producción» sigue vigente, salvo la descarga y guardado de imágenes en D1, comprobada con Mago Oscuro.

| Función | Probado en local | Sin probar en producción |
|---|---|---|
| Constructor, YDK, mazos persistentes | Sí, móvil emulado | iPhone y Android reales |
| Cartas relacionadas | Sí, catálogo real | |
| Analizador (7 puntuaciones) y simulador | Sí, contrastado con simulación | |
| Colección y lista de compra | Sí | Enlace directo de producto |
| Combos: búsquedas detectadas y anotados a mano | Sí | No hay combos verificados |
| Meta: registro manual con fuente | Solo validación de la interfaz | Sin datos ni fuente automática |
| Cuentas y sincronización | Sí, Worker real sobre SQLite | D1 |
| Imágenes guardadas en D1 | Caché probada con datos simulados | Descarga desde YGOPRODeck |
| Optimizador | Cálculo y validación sí; IA con un doble | Workers AI real |
| PWA sin conexión | Sí, Chromium | Instalación en iPhone y Android |

Creado en Cloudflare: base D1 duel-optimizer-db (con sus tablas). fitlab sin cambios. Worker duel-optimizer creado; sirve los archivos del commit 8629966 de GitHub (un cambio en la app requiere actualizar SRC_BASE).
La dirección es duel-optimizer.fitlab-web.workers.dev: el subdominio es de la cuenta y cambiarlo afectaría a fitlab.
No hay recuperación de contraseña ni actualización automática del catálogo.

## Actualización 01-01-2027: consejos según el meta y nuevo diseño

- La pestaña «Consejos» ya no usa un modelo de IA: sugiere a partir de 8 listas reales del Top 8 de la YCS Bolonia (05-12-2026, https://ygoprodeck.com/tournament/ycs-bologna-5409) y, si el mazo no coincide con ninguna, a partir del texto y arquetipo de las cartas. No propone quitar cartas con interacción o función.
- El meta son 8 listas de un solo torneo y no se actualiza solo.
- Rediseño visual y corrección del texto de péndulo de 374 cartas.

## Duelo de práctica (01-01-2027)

- «Analizar → Jugar»: primero (5) o segundo (6), mano al azar y jugada paso a paso.
- Jugadas resumidas de ygolab.net y nickllages.github.io/angelechy-guide para Angelechy, Mago Oscuro, Maliss, Elfnote, Artmage, Radiant Typhoon y Ojos Azules. No se han comprobado en un simulador de reglas.
- Solo Angelechy tiene jugada publicada yendo segundo. Otros mazos no tienen guía.

## Cuentas, inicio y administración (01-01-2027)

- Registro con correo; cada cuenta queda pendiente hasta que se aprueba. Acceso con fechas, caducidad, suspensión y bloqueo, todo comprobado en el servidor.
- Propietario: se crea una sola vez con un código (en el servidor solo está su huella, OWNER_CODE_HASH).
- Claude IA: solo propietario; necesita el secreto ANTHROPIC_API_KEY en el Worker duel-optimizer.
- Comunidad: sin construir. El código de la app es público (repositorio); los datos y las funciones del servidor no.

## Comunidad (v5)

- Código: `server/community.js` (permisos, mensajes, moderación y señal en tiempo real `Hub`), `server/community.sql`, `src/app/community/`.
- Tiempo real: Durable Object `Hub` (plan gratuito). Solo reparte avisos; los datos se piden con permisos. Si falla, consulta cada 6 s.
- Archivos: en D1, 1,5 MB por archivo, 30 al día y 40 MB por persona, 300 MB en total. R2 no se usa (exige método de pago).
- Pruebas: `tsx --test tests/*.test.ts` y `NODE_PATH=$(npm root -g) tsx tests/e2e-community.ts`.
- Pendiente: notificaciones del teléfono (push), llamadas de voz/vídeo y torneos gestionados.

## Reparaciones tras la auditoría (01-01-2027)

- Copias: las cartas «siempre tratadas como» otra comparten el máximo.
- Recuperación: código de un solo uso creado en el perfil (`/api/recovery`, `/api/recover`).
- Nube: guardado automático y fusión entre dispositivos (`src/app/sync.ts`, `src/core/merge.ts`).
- Imágenes: base D1 propia `duel-optimizer-img` (binding IMG, `server/images.sql`).
- Seguridad: CSP, HSTS y demás cabeceras; registro de errores del Worker; cierre de conexiones al suspender.
- Pruebas: 46 automáticas y dos recorridos de navegador.

## Registro libre (01-01-2027)

- Los usuarios normales entran al registrarse, sin caducidad. El propietario puede suspender, bloquear, poner fechas o cerrar el registro.
- Turnstile en el registro (TURNSTILE_SITEKEY y secreto TURNSTILE_SECRET). Límite de 5 altas por conexión y 300 en total al día.
- Pendiente: política de privacidad, condiciones y borrado de cuenta.

## Portada, identidad oficial y novedades (01-01-2027)

Implementado: portada pública con siete áreas bloqueadas, ventana de acceso, panel de inicio, novedades públicas con gestión completa, páginas legales, iconos y pantallas de arranque.
- Recursos: brand/ (originales) y scripts/marca.py (genera public/; solo recorta y reduce).
- Archivos: Landing.tsx, News.tsx, Pages.tsx, sections.tsx (nuevos); Auth, App, Home, Admin, session; server/worker.js; public/*.
- Base de datos: server/migracion-novedades.sql (añade columnas a news) y tabla media en la base de imágenes.
- En preparación, sin pantalla propia: DUEL ARENA, Reglas y Jueces, Torneos.
- AI Optimizer funciona con reglas y listas del meta, no con un modelo de IA.
- Pendiente del propietario: titular y contacto público (Administración > Ajustes) y revisión legal de los textos.
- Pendiente: borrado de cuenta desde la app y verificación de correo.

## DUEL ARENA (01-01-2027)

LP, daño, recuperación, mitad, deshacer, turnos y fases (nombres del reglamento oficial v9), dado, moneda, temporizador, contadores y duelos guardados en la nube. La partida en curso se guarda en el dispositivo.

## DUEL ARENA: rediseño (1-1-2027)
- Pantalla completa propia (tapa cabecera y barra inferior), en vertical o girada a lo ancho con el botón «Girar»; en apaisado real se adapta sola.
- Los LP se marcan con un teclado grande siempre visible (0, 00, 000, borrar, ½, deshacer, − y +) sobre el jugador seleccionado, con vista previa del resultado.
- Probado en navegador de escritorio simulando de 320×568 a 1440×900 sin desplazamiento ni botones fuera. Sin probar en un iPhone real.
- Límite: en iPhone no se pueden ocultar desde la web la barra de estado ni las de Safari; instalada en la pantalla de inicio, Safari no muestra barras.

## Cartas relacionadas, jugadas calculadas y flecha de volver (1-1-2027)
- `src/core/effects.ts` lee el texto oficial inglés (condición, coste, acción, filtro y restricciones). Lo que no entiende entero se marca y no se usa para jugar.
- `src/core/relations.ts` relaciona por lo que una carta hace a otra (buscar, invocar, recuperar, material, apoyo…) y agrupa por familias. Corrige «Fusion Destiny», que se descartaba por contener «except».
- `src/core/play.ts` busca la mejor secuencia con la mano repartida, sin internet. No simula al rival, los efectos de Péndulo ni los no entendidos. En la prueba automática (15 mazos, 225 manos) pone monstruos en el campo en el 64 % de las manos.
- Flecha de volver arriba a la izquierda en todas las páginas y ventanas, recordando la posición anterior.

## Cuentas y permisos (1-1-2027)
- Solo el propietario puede poner contraseñas temporales; la persona recibe un aviso. Cambiar la contraseña corta el chat en vivo de los demás dispositivos.
- Modalidades verificadas (juez, tienda, creador, organizador), varias por cuenta. Las concede solo el propietario; no dan permisos todavía: son una insignia.
- Borrado de la propia cuenta con contraseña, en un solo lote. El registro guarda valor anterior y motivo.
- Migración aditiva: `server/migracion-modalidades.sql`. Falta: verificación de correo (necesita un servicio de envío).

## Mercado (1-1-2027)
- **Catálogo comercial** aparte del Creador de Mazos: 85.449 impresiones con identificador propio (`scripts/impresiones.mjs` → `public/data/p-*.json`), fuente, fecha, estado y confianza. 119 figuran sin confirmar y ninguna tiene ilustración documentada por la fuente. El propietario puede añadir, corregir, verificar, fusionar o descartar (tabla `m_prints`).
- **Colección** en registros individuales y privada. La antigua se pasa con un botón y se conserva copia (`coleccion_antigua`).
- **Anuncios, compras y ofertas** en `server/market.js`: precio siempre del servidor, reserva al aceptar en un solo lote, doble confirmación, caducidades (3 días sin respuesta, 14 días acordada), bloqueos y suspensiones. Mensajes por la conversación privada de la comunidad.
- **Administración**: resumen, denuncias, anuncios, vendedores, operaciones y catálogo, con motivo y registro. No muestra colecciones ni chats.
- **Probado**: 16 pruebas de servidor con visitante, usuario, vendedor, juez, tienda con dos modalidades, administrador y propietario; 400 acciones al azar sin descuadres; venta completa en la interfaz móvil simulada. Sin probar: iPhone real y uso con muchas personas.
- **No hace**: pagos, envíos, fotos de la copia, valoraciones, precios de referencia, filtro por acabado (no hay dato), ni idiomas distintos de español e inglés salvo que se añadan a mano.
- Regenerar tras actualizar el catálogo: `node scripts/impresiones.mjs`. Instalar tablas: `server/market.sql`.

## Carrito y tiendas (1-1-2027)
- **Carrito** (`m_cart`): hasta 100 artículos de varios vendedores. Un pedido por vendedor (máx. 30 artículos), creado en un solo lote: o entran todos o ninguno. Avisa si cambió el precio o faltan unidades. No reserva: se reserva al aceptar. El pedido se acepta, rechaza, cancela o confirma entero, o artículo a artículo.
- **Tiendas** (`server/shop.js`, `server/tiendas.sql`): solicitud desde la cuenta normal → pendiente → aprobar, pedir información o rechazar → panel. Solo decide el propietario; se comprueba en el servidor en cada petición y queda en el registro. Suspender oculta los anuncios y cancela las solicitudes sin responder.
- **Inventario propio**: `m_collection` con clave `id#t`, separado de la colección privada. Los movimientos los anotan disparadores de la base de datos. «Comprobar inventario» compara unidades y reservas.
- **Productos sellados y accesorios** con foto (solo tiendas), **escaparate**, visitas (una por persona y día, sin guardar quién) y anuncios de eventos (hace falta también la modalidad de organizador).
- **Importación** CSV y .xlsx (`src/core/importar.ts`): se lee en el dispositivo, se revisa y el servidor valida cada fila. 1.000 filas por archivo, 2.000 por tienda y día y 3.000 por día entre todas, porque el límite gratuito de escritura de Cloudflare se comparte con el resto de la cuenta. No importa productos sellados ni se conecta con programas de tienda.
- **Comisiones**: preparadas por tipo de vendedor (`s_plans`, `m_orders.channel`, `fee`) al 0 %; la base de datos impide activarlas. No hay código de cobro.
- **Probado**: 23 pruebas nuevas y un recorrido completo en móvil simulado (`tests/e2e-tiendas.cjs`). Sin probar: iPhone real, archivos reales de tiendas y muchas personas a la vez.

## Datos del juego automáticos (1-1-2027)
- GitHub ejecuta dos veces al día `.github/workflows/datos.yml`: descarga la lista oficial de Konami Europa, yaml-yugi y YGJSON, genera catálogo e impresiones, los valida (`scripts/validar.mjs`) y los publica en la rama `datos`. Si algo no cuadra no publica y deja el motivo.
- Cloudflare comprueba cada hora (`server/datos.js`) la lista oficial directamente y la rama `datos`. Adopta la versión completa, guarda 12 para volver atrás y avisa si falla un día entero. Una lista con fecha futura espera a su día.
- El Constructor marca prohibidas, limitadas y semilimitadas, dice qué lista usa y avisa de los mazos que dejan de ser legales.

## Reglas y Jueces, Torneos y Publicaciones (1-1-2027)
- **Jueces** (`server/jueces.js`, `src/core/rules.ts`): 58 resúmenes propios con la página del documento oficial; consulta estructurada y anónima; la lleva el primer juez; petición de información; segunda opinión interna; veredicto, explicación y fundamentos; plazos configurables. El servidor no envía al juez ningún dato de quien pregunta.
- **Torneos** (`server/torneos.js`, `server/emparejar.js`): suizo, suizo con eliminatoria y eliminatoria; rondas y desempates según la política de Konami Europa 2.5; lista de espera; doble confirmación de resultados. La app no cobra.
- **Publicaciones** (`server/muro.js`): textos, imágenes y mazos; me gusta, favoritos, comentarios con respuestas, republicaciones, denuncias y retirada con motivo.
- **Tiempo real** (`src/app/live.ts`): una conexión por dispositivo. El aviso solo dice qué tema cambió; los datos se piden con los permisos de cada uno.

## Fase final (1-1-2027)
- Seguridad: `tests/seguridad.test.ts` saca las rutas del código y comprueba todas sin sesión. Sesiones de administración de 7 días y contraseña de nuevo cada 30 minutos para hacer cambios. Límite de fallos por cuenta.
- Copias: una al día en la base de imágenes, 14 días, comprobada al hacerla. Restaurar: crear una base nueva, cargar `server/*.sql` y el resultado de `node scripts/restaurar.mjs copia.json`. Los archivos subidos se listan, pero su contenido solo está en la recuperación de 7 días de Cloudflare.
- Objetivos: perder como mucho 24 horas con la copia propia, o minutos con Cloudflare; volver a funcionar en unas 2 horas.
- Fallos: se agrupan sin datos personales en Administración > Estado.

## Retos diarios, nivel y logros (1-1-2027)
- **Adivina la carta** (`server/retos.js`, `src/app/Games.tsx`): un monstruo al día, igual para todos, sorteado entre 967 cartas con 12 impresiones o más (`scripts/retos.mjs`). Ocho intentos. La solución no sale del servidor hasta terminar.
- **Duelo de reglas**: tres preguntas al día de `server/preguntas.js`, cada una ligada a su regla del Centro de Reglas.
- **Experiencia**: cada motivo cuenta una vez y con tope. 22 logros. No se pierde nada por no entrar ni se puede comprar. Cada persona puede ocultarse de la clasificación.
- El día cambia a las 00:00 UTC. Pendiente, según lo acordado: temporadas con cada lista de prohibidas, reputación y reto semanal.

## Entrada a comunidades, ser juez y retos más fáciles (1-1-2027)
- **Comunidades**: nuevo acceso «Con solicitud» (`server/solicitudes.sql`, tabla `c_requests`). Aparecen en la lista; quien puede invitar acepta o rechaza. Tras un rechazo se espera 7 días. Las que ya existían no cambian de visibilidad solas.
- **Ser juez / organizador**: la solicitud está también en Reglas y Jueces y en Torneos.
- **Adivina la carta**: lista de cartas posibles que se descarta sola, 3 pistas por partida (5 de experiencia menos cada una) y práctica sin límite. Reglas comunes a servidor y pantalla en `src/core/pistas.js`. En 1.500 partidas simuladas eligiendo al azar entre las posibles, la media es de unos 4 intentos sin pistas y ninguna pasó de 8.
- **Versión nueva**: si la app está abierta cuando hay una actualización, sale un botón para cargarla.

## Avisos y desplegables (2-1-2027)
- Los avisos de Inicio y de la comunidad se borran con la ✕, deslizando a un lado o todos a la vez (con confirmación). `src/app/Notes.tsx`; el servidor solo borra los de la propia cuenta y «todas» no toca los que lleguen después.
- Notificaciones, Últimos mazos, Actividad reciente, Comunidad y Novedades son desplegables. Empiezan cerrados y cada móvil recuerda los que se dejan abiertos.
