# AXSTIN SHORTCUT

Aplicación Node.js/Express + Playwright/Chromium para resolver códigos AFTVnews y enlaces públicos compatibles, descargar archivos permitidos a almacenamiento persistente y emitir enlaces temporales de 12 minutos.

## Características

- Navegación headless con Chromium mediante Playwright para páginas públicas con contenido dinámico.\n- Códigos numéricos y URL AFTVnews; enlaces directos públicos de dominios incluidos en `ALLOWED_DOMAINS`.
- Redirecciones manuales con validación de host, DNS e IP pública en cada salto.
- MediaFire público mediante su página pública y el enlace de descarga que exponga. Si exige CAPTCHA, inicio de sesión o una acción humana, se detiene.
- Comprobación de MIME y firma del contenido cuando el formato es reconocido.
- Volumen persistente, metadatos JSON atómicos, enlaces aleatorios y token propietario por archivo.
- Expiración de 720 segundos, limpieza al iniciar y cada 15 segundos.
- Eliminación manual autenticada mediante `Authorization: Bearer <ownerToken>`.
- Interfaz responsive sin datos simulados.

## Ejecutar localmente

Requiere Node.js 20 o superior.

```bash
cp .env.example .env
npm install
npm start
```

Abre `http://localhost:3000`. Para permitir un host de destino adicional, agrégalo a `ALLOWED_DOMAINS` como nombre de host separado por comas. Solo habilita dominios en los que confíes.

## Railway

1. Crea un proyecto y despliega este repositorio usando el `Dockerfile`.
2. Añade un Volume y móntalo en `/data`.
3. Configura `STORAGE_PATH=/data/downloads`.
4. Configura `BASE_URL` con el dominio HTTPS público del servicio.
5. Ajusta `MAX_FILE_SIZE_MB`, `MAX_STORAGE_SIZE_MB` y `ALLOWED_DOMAINS`.
6. Verifica `/api/health`.

El almacenamiento debe estar en el volumen montado, no en el filesystem efímero del contenedor.

## API

- `/tv` — página para la TV con los favoritos
- `GET|PUT /api/lists/:code` — lista de favoritos (8 dígitos; escribir requiere la credencial del teléfono)

- `GET /d/:short` — link corto de 6 dígitos para descargar desde la TV
- `GET /api/qr/:id` — QR del link corto

- `POST /api/resolve` `{ "input": "5634064" }`
- `GET /api/status/:id`
- `GET /api/info/:id`
- `GET /api/download/:id`
- `DELETE /api/files/:id` con `Authorization: Bearer <ownerToken>`
- `GET /api/health`

La respuesta inicial incluye `id` y `ownerToken`; el frontend conserva el token en `sessionStorage` para poder borrar el archivo desde la sesión actual. El token no se devuelve en `GET /info` ni en `GET /status`.

## Límites y seguridad

- No se ejecuta ningún archivo descargado.
- Las URL pegadas deben estar dentro de `ALLOWED_DOMAINS`. El destino de un código AFTVnews puede ser cualquier sitio HTTPS público; la IP se vuelve a validar al conectar.
- Se bloquean IP privadas, loopback, link-local, multicast y reservadas tras resolver DNS. Las redirecciones se vuelven a validar.
- Se aplican límites de tasa, tamaño, tiempo, almacenamiento y saltos de redirección.
- No se eluden CAPTCHA, autenticación, paywalls ni otras protecciones.
- Un formato desconocido se admite como descarga binaria genérica si el servidor declara una respuesta de archivo y el contenido no parece HTML. Las firmas conocidas se contrastan con el MIME/extensión.
- La inspección antimalware no se incluye porque Railway no ofrece un motor antivirus integrado. Para producción de mayor riesgo, conectar un scanner aislado antes de publicar descargas.
- Para endurecimiento máximo contra DNS rebinding en redes hostiles, ejecutar el servicio en una red de salida restringida además de las validaciones de aplicación.

## Pruebas

```bash
npm test
```

Las pruebas cubren validación, identificadores, detección básica, expiración, propiedad y reglas de IP. Las pruebas de integración con AFTVnews/MediaFire requieren conectividad externa y enlaces públicos disponibles; no se ejecutan contra servicios de terceros durante `npm test`.

## Nota sobre compatibilidad

Los destinos externos cambian sus páginas y políticas. La aplicación no garantiza que todo enlace AFTVnews o MediaFire sea descargable. Cuando el destino requiere intervención humana o bloquea automatización, se informa el error sin intentar eludirlo.


## Navegador Chromium

El navegador se ejecuta en modo headless, con un contexto nuevo por tarea, sin persistir cookies ni perfiles. Cada solicitud de red del navegador se valida contra `ALLOWED_DOMAINS` y se bloquean destinos no autorizados. La concurrencia por defecto es 1 para reducir picos de memoria en Railway. El servicio mantiene un estado del navegador en `/api/health` y puede seguir ofreciendo resolución HTTP si Chromium no arranca; en ese caso la navegación dinámica queda degradada.

Variables adicionales:
- `BROWSER_CONCURRENCY=1`
- `BROWSER_TIMEOUT_MS=18000`
- `CHROMIUM_PATH=` (opcional, solo si proporcionas un binario compatible)

La imagen Docker instala Chromium y sus bibliotecas del sistema. El primer build es más pesado y puede tardar más por la descarga del navegador.

\n## Protección de carga y memoria\n\nLa resolución completa se limita por defecto a un trabajo activo (`MAX_ACTIVE_JOBS=1`) y ocho en cola (`MAX_JOB_QUEUE=8`). Chromium admite una página activa por defecto y hasta diez solicitudes en espera (`BROWSER_CONCURRENCY=1`, `BROWSER_QUEUE_MAX=10`). Las colas tienen límite/timeout y devuelven HTTP 503 al saturarse. Ajusta estos valores solo después de observar el uso real de RAM/CPU de tu plan Railway. Esto reduce el riesgo de OOM, pero no garantiza disponibilidad absoluta.\n