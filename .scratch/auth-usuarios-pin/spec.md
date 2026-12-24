# Spec: Refactorización de Usuarios y Autenticación por PIN sin Contraseñas

Status: ready-for-agent

## Problem Statement

El sistema actual de usuarios y autenticación de TicketFlow introduce fricción operativa, complejidad innecesaria y brechas de seguridad:
1. Mantiene dos mecanismos de acceso distintos (contraseña tradicional para `ADMIN` y PIN de 6 o 4 dígitos según el rol), duplicando formularios, endpoints y soporte sin ofrecer un flujo repetible y uniforme.
2. El servidor carece de sesiones y middleware de autenticación: la sesión vive únicamente en `localStorage` del navegador y los endpoints de negocio confían ciegamente en el identificador de `Usuario` enviado en cada petición (con valores de respaldo arbitrarios en el cliente), lo que permite suplantar autorías o roles en red local o acceso remoto.
3. El panel principal de la aplicación se monta y dispara consultas de negocio detrás de la pantalla de bloqueo antes de autenticar al operador.
4. No existe una pantalla de gestión de `Usuario`s en la aplicación web, por lo que crear operadores, cambiar PINs o desactivar personal requiere intervenir manualmente la base de datos.

## Solution

Simplificar el módulo de `Usuario`s y autenticación a un único flujo práctico, repetible y seguro de extremo a extremo, sin contraseñas y sin sobreingeniería:

1. **Acceso uniforme por selector visual de `Usuario` + PIN de 4 dígitos:**
   - Todos los `Usuario`s (`ADMIN`, `TECNICO`, `MOSTRADOR`) se autentican exactamente igual: eligen su tarjeta en la pantalla de bloqueo e ingresan un PIN numérico obligatorio de 4 dígitos exactos con envío automático al cuarto dígito (vía teclado físico o pad táctil).
   - Se eliminan por completo las contraseñas en base de datos, contratos, API y pantalla de acceso.
   - Los PINs se almacenan siempre hasheados con Argon2 y nunca aparecen en texto plano en respuestas ni registros.
   - Un límite de intentos progresivo por `Usuario` protege el PIN de 4 dígitos: tras 5 intentos fallidos se bloquea 5 minutos; si tras expirar ese bloqueo vuelve a fallar, se bloquea 15 minutos por cada fallo adicional; un acceso exitoso reinicia el contador.
2. **Sesión ligera con cookie `HttpOnly` firmada y verificación inmediata en SQLite:**
   - Al iniciar sesión correctamente, el servidor emite una cookie `HttpOnly` firmada con HMAC-SHA256 con `SameSite=Lax`, `Path=/`, expiración de 8 horas (un turno operativo) y atributo `Secure` habilitado únicamente cuando la petición entra por HTTPS / túnel remoto (y desactivado en HTTP de red local).
   - La clave de firma se toma de la variable de entorno `AUTH_SECRET` o, en su ausencia, se genera y persiste automáticamente una sola vez dentro del directorio de datos persistente del sistema para sobrevivir reinicios sin configuración manual.
   - Un middleware central (`requireAuth`) valida firma y expiración de la cookie y consulta la fila del `Usuario` por llave primaria en SQLite para verificar que siga activo y obtener su rol vigente de forma inmediata, sin necesidad de tabla de sesiones ni Redis.
   - Un segundo middleware (`requireAdmin`) restringe la administración de `Usuario`s únicamente al rol `ADMIN`.
3. **Límites claros de acceso y autoría confiable:**
   - Solo permanecen públicos el chequeo de salud, las consultas de WhatsApp para el `Cliente`, el listado mínimo de operadores activos para la pantalla de bloqueo (`id`, `nombre`, `rol`), y los endpoints de inicio de sesión, cierre de sesión y consulta de sesión actual.
   - Todos los módulos operativos (Taller, Punto de Venta, Corte de Caja, Inventario, Clientes, subida de adjuntos y servicio de archivos subidos) requieren sesión autenticada.
   - El servidor obtiene el autor (`usuarioId`) directamente de la sesión autenticada en Ventas, Cortes de Caja, Bitácoras y Pagos de Tickets, eliminando ese campo de los payloads del cliente y removiendo los respaldos fijos en la interfaz; únicamente la asignación opcional de técnico en un `Ticket` sigue eligiéndose en el formulario.
4. **Experiencia de bloqueo limpia y gestión de `Usuario`s en web:**
   - La aplicación web determina la sesión activa consultando al servidor al arrancar (sin usar `localStorage`). Mientras no exista sesión confirmada, renderiza únicamente la pantalla de bloqueo sin montar el dashboard ni disparar consultas de negocio.
   - Cerrar sesión o pulsar "Cambiar operador" limpia la cookie en el servidor, vacía la caché de consultas del cliente y regresa a la pantalla de bloqueo; cualquier respuesta `401` inesperada dispara el mismo comportamiento automáticamente.
   - El `ADMIN` dispone de una vista dedicada de **Usuarios** accesible desde la navegación lateral (y protegida contra acceso directo por otros roles) para listar `Usuario`s activos e inactivos, crear operadores con PIN de 4 dígitos, editar nombre y rol, restablecer PIN y activar o desactivar operadores, sin borrado físico y con protección para impedir desactivar o degradar al último `ADMIN` activo.

## User Stories

1. Como `Usuario` en mostrador o taller, quiero ver una lista de operadores activos al abrir la aplicación, para seleccionar mi nombre sin tener que recordar códigos ni nombres de usuario.
2. Como `Usuario` de cualquier rol (`ADMIN`, `TECNICO` o `MOSTRADOR`), quiero ingresar con un PIN numérico de 4 dígitos que se envíe automáticamente al cuarto dígito, para entrar o cambiar de operador en segundos y de la misma manera que todos.
3. Como `Usuario` usando escritorio, quiero poder digitar mi PIN directamente con el teclado numérico físico o con el teclado táctil en pantalla, para operar sin fricción según el dispositivo.
4. Como `Usuario`, quiero que no existan contraseñas ni pestañas alternas de inicio de sesión, para entender la pantalla de acceso a la primera sin confusiones.
5. Como `Usuario` que recarga la página durante su turno de 8 horas, quiero que mi sesión siga activa mediante la cookie del servidor, para no tener que reingresar mi PIN en cada recarga.
6. Como `Usuario` trabajando en la red local por HTTP, quiero que la cookie de sesión funcione correctamente sin exigir HTTPS, para operar en mostrador sin bloqueos del navegador.
7. Como `Usuario` o `ADMIN` accediendo remotamente a través de Cloudflare Tunnel (HTTPS), quiero que la cookie de sesión incluya automáticamente el atributo `Secure`, para proteger la sesión en tránsito.
8. Como `Usuario` que termina su atención en una estación compartida, quiero hacer clic en "Cambiar operador" para limpiar mi cookie de sesión, limpiar los datos en caché y volver de inmediato a la pantalla de bloqueo, para que el siguiente compañero entre con su propio `Usuario`.
9. Como `Usuario` cuya sesión expiró tras 8 horas o fue invalidada, quiero ser redirigido automáticamente a la pantalla de bloqueo al recibir un error de no autorizado, para volver a identificarme sin ver estados rotos.
10. Como dueño del taller, quiero que la aplicación nunca muestre ni cargue información de Taller, Ventas, Inventario o Corte de Caja detrás de la pantalla de bloqueo mientras no haya sesión válida, para evitar fugas visuales y errores de autorización.
11. Como dueño del taller, quiero que tras 5 intentos fallidos de PIN un `Usuario` quede bloqueado 5 minutos y que si vuelve a fallar al terminar ese bloqueo quede bloqueado 15 minutos, para frenar intentos de fuerza bruta contra PINs de 4 dígitos.
12. Como `Usuario` que ingresa correctamente su PIN tras un error previo, quiero que el contador de intentos fallidos se reinicie a cero, para no acumular penalizaciones por un tropiezo antiguo.
13. Como `Usuario` que registra una `Venta`, abre un `Corte de Caja`, agrega una nota en `Bitácora` o registra un pago de `Ticket`, quiero que el sistema atribuya automáticamente la operación a mi sesión autenticada sin depender del navegador, para garantizar auditoría confiable.
14. Como operador de mostrador que recibe un equipo en el taller, quiero seguir pudiendo elegir opcionalmente qué técnico queda asignado al `Ticket` mientras el sistema registra automáticamente que yo creé la recepción y su nota inicial, para separar quien atiende mostrador de quien repara el equipo.
15. Como dueño del taller, quiero que todos los módulos operativos y los archivos multimedia subidos exijan sesión válida, mientras las consultas de estado de `Ticket` por WhatsApp para el `Cliente` y el chequeo de salud siguen funcionando sin iniciar sesión, para proteger los datos internos sin romper la atención al cliente.
16. Como `ADMIN`, quiero ver una sección de **Usuarios** en la barra lateral que no aparezca para `TECNICO` ni `MOSTRADOR`, para administrar al personal desde un solo lugar sin saturar la interfaz operativa.
17. Como `ADMIN`, quiero ver la lista completa de `Usuario`s (activos e inactivos) con su rol y estado actual sin que jamás se exponga ningún PIN ni hash, para controlar quién tiene acceso al taller.
18. Como `ADMIN`, quiero crear un nuevo `Usuario` indicando su nombre, rol (`ADMIN`, `TECNICO` o `MOSTRADOR`) y un PIN inicial de 4 dígitos, para dar de alta personal nuevo sin tocar la base de datos.
19. Como `ADMIN`, quiero editar el nombre y el rol de un `Usuario` existente, para corregir datos o promover/ajustar responsabilidades.
20. Como `ADMIN`, quiero restablecer el PIN de 4 dígitos de cualquier `Usuario` cuando lo olvide o por rotación, sin afectar su historial operativo.
21. Como `ADMIN`, quiero desactivar o reactivar un `Usuario` en lugar de borrarlo físicamente, para conservar intacta la auditoría histórica de `Ventas`, `Cortes de Caja`, `Tickets` y `Bitácoras`.
22. Como `ADMIN`, quiero que al desactivar a un `Usuario` o quitarle privilegios de `ADMIN` mientras tiene una sesión abierta el cambio surta efecto inmediato en su siguiente petición, para cortar accesos al instante sin esperar 8 horas.
23. Como `ADMIN`, quiero que el sistema me impida desactivar o cambiar de rol al último `ADMIN` activo, para evitar dejar al taller encerrado sin administrador.
24. Como operador no administrador (`TECNICO` o `MOSTRADOR`), quiero seguir accediendo libremente a Taller, Punto de Venta, Inventario y Corte de Caja sin bloqueos burocráticos, y ser redirigido al Taller si intento abrir directamente la ruta de administración de Usuarios.
25. Como desarrollador o instalador en un entorno limpio con base de datos vacía, quiero que el seed inicial cree los usuarios de ejemplo ya en el nuevo formato sin contraseña y con PIN de 4 dígitos, para arrancar y probar el sistema de inmediato sin wizard de configuración.

## Implementation Decisions

- **Esquema de persistencia y seed:**
  - La entidad `Usuario` elimina la columna `password` y convierte `pin` en obligatorio (`NOT NULL`), siempre almacenado como hash Argon2.
  - Se genera la migración correspondiente de Drizzle y se actualiza el seed inicial para crear al `ADMIN` con PIN de 4 dígitos (`1234`), al `TECNICO` (`2222`) y a `MOSTRADOR` (`3333`), sin contraseñas.
- **Contratos compartidos (`@ticketflow/shared`):**
  - Se elimina todo schema y tipo relacionado con contraseñas (`loginPasswordSchema`, payloads de contraseña y banderas `hasPassword`/`hasPin`).
  - El PIN se valida en todos los schemas de entrada (login, creación y actualización opcional) como cadena numérica exacta de 4 dígitos (`^\d{4}$`).
  - Se introduce el tipo mínimo de operador público (`{ id, nombre, rol }`) para la pantalla de bloqueo, separado del tipo completo de `Usuario` de administración (`{ id, nombre, rol, activo, createdAt }`).
  - Se elimina `usuarioId` de los schemas de creación/mutación en Punto de Venta, Corte de Caja y Taller (manteniendo únicamente `tecnicoId` opcional en la creación de `Ticket`).
- **Sesión por cookie HMAC y clave persistente:**
  - La cookie de sesión se firma con HMAC-SHA256 usando Web Crypto / utilidades nativas de Bun (sin librerías externas), codificando un payload mínimo (`sub`: id del `Usuario`, `exp`: timestamp de expiración a 8 horas).
  - Atributos de la cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=28800`, y `Secure` condicionado dinámicamente a la petición (`X-Forwarded-Proto: https` o protocolo `https:`), quedando en `false` sobre LAN HTTP.
  - El secreto de firma se resuelve desde `AUTH_SECRET`; si no está definido, se lee o se genera una sola vez (32 bytes aleatorios) en un archivo `.auth-secret` dentro del directorio de datos persistente configurado (respetando ADR-0001).
  - La configuración CORS del servidor habilita credenciales reflejando el origen permitido cuando aplica, y el cliente HTTP del frontend envía siempre `credentials: "include"`.
- **Rate limiting progresivo:**
  - Se mantiene en memoria indexado por `usuarioId`, con soporte de reloj inyectable opcional (`now?: () => number`) para pruebas deterministas.
  - Estado por usuario: 1 a 4 fallos devuelven `401` indicando intentos restantes; el 5to fallo activa un bloqueo de 5 minutos (`429`) y marca el primer nivel alcanzado; una vez expirado ese bloqueo, cualquier nuevo fallo activa un bloqueo de 15 minutos (`429`); un inicio de sesión exitoso elimina la entrada del mapa y reinicia a cero.
- **Middlewares y superficie HTTP del servidor:**
  - `requireAuth`: verifica la cookie firmada y su expiración, consulta `Usuario` por llave primaria en SQLite verificando `activo = 1`, e inyecta `{ id, nombre, rol }` en el contexto de la petición. Ante ausencia, firma inválida, expiración o usuario inactivo responde `401`.
  - `requireAdmin`: verifica que el `Usuario` inyectado por `requireAuth` tenga rol `ADMIN`; en caso contrario responde `403`.
  - Endpoints públicos: chequeo de salud, módulo de WhatsApp, `GET /api/auth/operadores` (solo activos con `{ id, nombre, rol }`), `POST /api/auth/login`, `POST /api/auth/logout` (expira cookie con `Max-Age=0`) y `GET /api/auth/me` (devuelve `200` con `{ user: AuthUser | null }` validando firma y estado activo en SQLite, evitando ruido `401` en el arranque inicial).
  - Endpoints protegidos con `requireAuth`: Taller, Punto de Venta, Corte de Caja, Inventario, Clientes, subida de adjuntos y servicio de archivos estáticos subidos.
  - Endpoints protegidos con `requireAuth` + `requireAdmin`: `GET /api/auth/usuarios`, `POST /api/auth/usuarios` y `PATCH /api/auth/usuarios/:id`.
  - Regla de integridad en administración: al actualizar un `Usuario` (desactivar o cambiar su rol de `ADMIN` a otro), el servicio verifica que permanezca al menos otro `ADMIN` activo en la base de datos; de lo contrario rechaza la operación con error de conflicto/solicitud inválida.
  - En los servicios y rutas de Taller, Punto de Venta y Corte de Caja, `usuarioId` pasa a recibirse desde el middleware `requireAuth` en lugar del cuerpo JSON.
- **Frontend (`apps/web`):**
  - El contexto de autenticación consulta `/api/auth/me` mediante TanStack Query, elimina todo uso de `localStorage` para el usuario actual y registra un manejador global ante respuestas `401` en el cliente HTTP para limpiar sesión y caché de consultas.
  - El componente raíz muestra un estado de carga limpio mientras se resuelve `/api/auth/me`, renderiza exclusivamente la pantalla de bloqueo cuando no hay sesión activa y solo monta el layout operativo cuando la sesión está confirmada.
  - La pantalla de bloqueo consulta `/api/auth/operadores`, elimina la pestaña y formulario de contraseña, fija la longitud del PIN en 4 dígitos para todos los roles con envío automático al cuarto dígito y mantiene soporte de teclado físico y táctil.
  - Los botones de bloqueo / cambio de operador en barra lateral y cabecera ejecutan `POST /api/auth/logout`, limpian la caché de TanStack Query y devuelven a la pantalla de bloqueo.
  - Se elimina todo respaldo `currentUser?.id ?? 1 / 2 / 3` en los componentes de POS, Corte de Caja y Taller.
  - Se añade la vista de gestión de **Usuarios** accesible desde el sidebar únicamente para `ADMIN` (y con redirección a Taller si otro rol accede a la URL), siguiendo el sistema de diseño global (`DESIGN.md` y primitivas existentes de shadcn/Base UI): listado con rol y estado activo/inactivo, diálogo para crear usuario (nombre, rol, PIN de 4 dígitos), diálogo para editar datos o restablecer PIN, y acción para activar/desactivar con feedback claro de errores del servidor.

## Testing Decisions

- **¿Qué constituye una buena prueba?** Verificar exclusivamente comportamiento observable desde las fronteras públicas (respuestas HTTP, atributos de cookie, códigos de estado, persistencia observable, validación de esquemas y comportamiento del cliente HTTP) sin acoplarse a detalles internos de implementación ni requerir un navegador real o pruebas frágiles de DOM.
- **Costuras y módulos a probar:**
  1. **Costura principal — HTTP de la app completa del servidor (existente, más alta del backend):** pruebas `bun:test` contra una instancia ensamblada de la aplicación Hono con middlewares reales (`requireAuth`, `requireAdmin`, `registerErrorHandler`) y SQLite real, reenviando cookies `Set-Cookie` → `Cookie` y cabeceras `X-Forwarded-Proto`. Verifica el ciclo completo de `/api/auth/operadores`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, atributos de cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=28800`, `Secure` condicional HTTPS vs HTTP), escalación del rate limit (`5 fallos → 5 min → siguiente fallo → 15 min` y reseteo en éxito), bloqueo de rutas operativas y de archivos subidos sin sesión (`401`), acceso público a salud y WhatsApp, restricción `requireAdmin` (`403`), efecto inmediato al desactivar o cambiar rol en SQLite, protección del último `ADMIN` activo y derivación de `usuarioId` desde sesión en Punto de Venta, Corte de Caja y Taller. Asimismo, se actualizan las suites HTTP existentes de Punto de Venta e Inventario para operar autenticadas a través de esta misma costura.
  2. **Costura de contratos compartidos Zod (existente):** pruebas unitarias en `@ticketflow/shared` validando el PIN estricto de 4 dígitos, la ausencia de contratos de contraseña y la remoción de `usuarioId` en los payloads de negocio.
  3. **Costura del cliente HTTP del frontend (existente):** pruebas unitarias sobre `apiFetch` verificando el envío de `credentials: "include"` y la invocación del callback global ante respuestas `401` sin necesidad de montar componentes React.
  4. **Costura auxiliar mínima de reloj inyectable (nueva):** proveedor opcional de tiempo (`now?: () => number`, por defecto `Date.now`) para verificar de manera determinista la expiración de cookie a las 8 horas y las ventanas de bloqueo de 5 y 15 minutos sin esperas reales.
- **Arte previo en el repositorio:** las pruebas HTTP de módulos del servidor con `registerErrorHandler` (como las suites existentes de autenticación, inventario y pago mixto de POS), las pruebas de contratos de `@ticketflow/shared` y las pruebas puras de estado/cliente en `@ticketflow/web`.

## Out of Scope

- Redis, almacenamiento distribuido de sesiones o tabla de sesiones persistida en base de datos.
- Refresh tokens, OAuth/Google, autenticación de dos factores (2FA) o recuperación por correo/SMS.
- Matriz de permisos granular por módulo o restricciones de pantallas operativas entre `TECNICO` y `MOSTRADOR`.
- Flujo de onboarding o wizard de configuración inicial del primer `ADMIN` en instalaciones vacías.
- Pantalla para que operadores no administradores cambien su propio PIN.
- Borrado físico de `Usuario`s con o sin historial.

## Further Notes

- Decisión arquitectónica documentada en ADR-0005 (`PIN-only authentication with stateless HMAC cookie and SQLite PK lookup`).
- El término `Usuario` en `GLOSSARY.md` ya coincide con este diseño y no requiere cambios.
- Al completar la implementación se actualizarán `context/spec.md` y `context/CHANGELOG.md`.
