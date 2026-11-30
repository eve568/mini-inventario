# Día 9 — Publica tu app y diagnostica un despliegue fallido

## Objetivo

Empaquetar Mini Inventario en un contenedor, publicarlo en Render con una URL real y usar el MCP de Render para leer una falla como en producción.

- Rama: `dia-09-docker`
- PR: [#16](https://github.com/eve568/mini-inventario/pull/16)
- URL pública: https://mini-inventario-elol.onrender.com

> **Estado final (30-nov): los cinco pasos están completos.** La nota siguiente es la original, de antes de tener acceso a Render.
>
> **Cómo leer este documento.** El contenedor se construyó, se ejecutó y se verificó en el CI de GitHub Actions: esta sesión en la nube no tiene demonio de Docker. Crear el servicio en Render, conectar su MCP y provocar la falla en `main` requieren tu cuenta y tu aprobación, porque `AGENTS.md` pide aprobación explícita antes de desplegar. Esos pasos están marcados con ⏳ y traen las instrucciones exactas. No se inventaron capturas ni logs.

## Paso 1 — Contenedor

**Prompt:**

```text
Crea un Dockerfile para Mini Inventario y un .dockerignore que excluya .env,
node_modules, tests y entregas. La app debe escuchar en 0.0.0.0 y en
process.env.PORT. No copies secretos a la imagen. Explícame cada instrucción.
```

### El Dockerfile, instrucción por instrucción

| Instrucción | Para qué sirve |
|---|---|
| `FROM node:22-slim` | Usa Node 22 (el que exige el proyecto) sobre Debian slim, más ligera que la imagen completa. |
| `ENV NODE_ENV=production` | Modo producción para Express y npm. |
| `WORKDIR /app` | Carpeta de trabajo dentro del contenedor. |
| `COPY package.json package-lock.json ./` | Copia primero los manifiestos, para que Docker reutilice la capa de dependencias si solo cambia el código. |
| `RUN npm ci --omit=dev && npm cache clean --force` | Instala exactamente lo del lock, sin Playwright ni otras dependencias de desarrollo. |
| `COPY server.js ./` y `COPY public ./public` | Copia solo lo que la app necesita para correr. |
| `USER node` | No corre como root. |
| `EXPOSE 3000` | Documenta el puerto por defecto. Render inyecta `PORT=10000`. |
| `HEALTHCHECK … /health` | Docker marca el contenedor como sano solo si `/health` responde 200. |
| `CMD ["node", "server.js"]` | Arranca el servidor. |

`server.js` escucha ahora en `0.0.0.0` (variable `HOST`) y en `process.env.PORT`. Hay una prueba unitaria nueva en `test/server.test.js` que comprueba `host = 0.0.0.0` y `PORT=10000`.

### `.dockerignore`

Excluye `.env`, `.env.*` y `**/.env`, además de `node_modules`, `.venv`, `tests`, `test`, `entregas`, reportes de Playwright, `.git`, `.github`, configuración de agentes, `mcp-inventario`, `docs`, `supabase` y los `*.md`.

### Verificación (job «Contenedor Docker» del CI)

1. `docker build -t mini-inventario .`
2. Comprueba que en la imagen **no** existen `/app/.env`, `/app/tests`, `/app/test`, `/app/entregas` ni el paquete de Playwright.
3. `docker run -e PORT=10000 -p 10000:10000 …` con una URL y una llave **falsas**.
4. `curl /health` devuelve `{"status":"ok"}` y `/` devuelve la página de Mini Inventario.

```text
Contenedor Docker: success
Pruebas automatizadas: success
Servidor MCP (Python): success
```

En tu máquina, con Docker Desktop:

```sh
docker build -t mini-inventario .
docker run --env-file .env -e PORT=3000 -p 3000:3000 mini-inventario
# Abre http://localhost:3000 e inicia sesión
```

⏳ Captura local: `entregas/dia-09/01-docker-local.png`

## Paso 2 — Servicio en Render ✅

1. Integra primero los PR en orden: #13 → #14 → #15 → #16, cuando el CI de cada uno esté en verde.
2. En Render, ve a **New → Web Service** y conecta `eve568/mini-inventario` (la app de Render ya está instalada en el repositorio).
3. Configura:
   - **Language:** Docker
   - **Branch:** `main`
   - **Instance type:** Free
4. En **Environment**, agrega `SUPABASE_URL` y `SUPABASE_KEY`. Usa la llave publicable (`sb_publishable_…`), nunca `service_role`.
5. Deja **Auto-Deploy: On Commit**.
6. Opcional: en **Health Check Path**, escribe `/health`.
7. Abre la URL pública, inicia sesión y guarda la captura `entregas/dia-09/02-render-login.png`.

✅ **Hecho (30-nov).** Servicio `mini-inventario-elol` en Render, desplegado desde `main` (`2210bbd`). Se inició sesión y se ven los productos del usuario:

![Mini Inventario en Render con sesión iniciada](./02-render-login.png)

No se subió la captura de la pantalla de inicio de sesión, porque muestra el correo personal y el repositorio es público.

En Supabase, agrega la URL de Render en **Authentication → URL Configuration** si usas enlaces de confirmación por correo.

## Paso 3 — MCP de Render ✅

```sh
# Opción 1: plugin oficial, con OAuth y las skills de Render
/plugin install render@claude-plugins-official
/reload-plugins

# Opción 2: llave de API, creada en Account Settings → API Keys
claude mcp add --transport http render https://mcp.render.com/mcp --header "Authorization: Bearer $RENDER_API_KEY"

# Codex:
codex mcp add render --url https://mcp.render.com/mcp --bearer-token-env-var RENDER_API_KEY
codex mcp list
```

✅ **Hecho (30-nov).** Así quedó la conexión:

1. **Primer intento, con llave de API de solo lectura:** el MCP quedó registrado con `claude mcp add … --header "Authorization: Bearer …"`, pero respondía `unauthorized` al listar *workspaces*.
   - **Causa:** el primer registro se hizo con `$env:RENDER_API_KEY` vacía, y después `claude mcp add` decía «already exists» sin reemplazarlo.
   - Además, la llave salió completa en una captura y se pegó dentro del chat del agente. El agente lo detectó y recomendó revocarla.
2. **Solución:** usar el plugin o conector oficial de Render con **OAuth** (inicio de sesión con la cuenta, sin llave).
   - El registro local viejo se desactivó con `/mcp → Disable in this project` y `claude mcp remove render -s local`.
   - El conector se cargó al reiniciar Claude Code.
3. **Prompt:** «Usa el MCP de Render para listar mis servicios y dime el estado del último despliegue de mini-inventario-elol. No cambies variables ni lances despliegues.»
   - El modo automático estaba apagado y cada herramienta se aprobó a mano (`list_workspaces`, `list_services`, `list_deploys`).

| Dato | Resultado |
|---|---|
| Workspace | My Workspace |
| Servicio | `mini-inventario` (`mini-inventario-elol`): Docker, Free, Oregon, rama `main`, auto-deploy por commit, health check `/health` |
| Último despliegue | `dep-dc6i00p7lnhs73f7tqe0`: **live**. Commit `2210bbd` (merge del PR #18), 07:04:35 → 07:05:01 UTC (26 s) |
| Cambios hechos por el agente | Ninguno |

![Servicios listados con el MCP de Render](./03-mcp-render-servicios.png)

![Último despliegue según el MCP de Render](./03-mcp-render-ultimo-deploy.png)

Reglas:

- **No** cambies variables de entorno desde el MCP; se cambian en el panel.
- Aprueba manualmente cada despliegue.
- Rechaza cualquier llamada a `update_environment_variables` o similar.

## Paso 4 — Provocar y diagnosticar la falla ✅

Esto modifica `main` y lanza un despliegue, así que requiere tu aprobación explícita.

```sh
git switch main && git pull
git switch -c dia-09-falla
# Agrega al Dockerfile, antes de CMD:
#   RUN npm run no-existe
git commit -am "chore: provocar despliegue fallido (Día 9)"
git push -u origin dia-09-falla
# Abre el PR y haz merge. El job «Contenedor Docker» también fallará: es lo esperado.
```

**Prompt de diagnóstico:**

```text
Usa el MCP de Render para listar el último despliegue de mi servicio y leer sus
logs. Explícame la causa exacta de la falla y qué línea la provocó. No cambies
variables ni lances despliegues sin preguntarme.
```

**Resultado esperado** (para comparar con el real):

- En el log de compilación: `npm error Missing script: "no-existe"`.
- Después: `error: failed to solve: process "/bin/sh -c npm run no-existe" did not complete successfully: exit code: 1`.
- La línea responsable es `RUN npm run no-existe` del Dockerfile.

✅ **Hecho (30-nov).**

- [PR #20](https://github.com/eve568/mini-inventario/pull/20) agregó `RUN npm run no-existe` (línea 33 del Dockerfile). Se integró con aprobación explícita.
- Antes de integrar, el check «Contenedor Docker» del PR ya estaba en **failure** y las demás pruebas en verde.
- Render lanzó el despliegue `dep-dc6pbngae00c73bg96dg` (build `bld-dc6pbngae00c73bg96e0`) por el commit nuevo `edb75ae`. Terminó en **build_failed** de 15:27:26 a 15:27:34 UTC.
- El despliegue anterior (`2210bbd`) siguió en **live**, así que la app no se cayó.

**Diagnóstico del agente** (MCP de Render: `list_deploys` + `list_logs`, aprobados a mano):

1. Los pasos 1 a 6 del Dockerfile terminan bien, desde la caché.
2. El paso 7/7 ejecuta `RUN npm run no-existe`.
3. npm responde `npm error Missing script: "no-existe"`.
4. Docker falla con `ERROR: process "/bin/sh -c npm run no-existe" did not complete successfully: exit code: 1`.
5. Render marca el despliegue como `build_failed`.

Línea culpable: **33** del `Dockerfile`. Arreglo propuesto: borrar las líneas 32 y 33. El agente no cambió variables ni lanzó despliegues.

![Despliegue fallido según el MCP de Render](./04-mcp-render-deploy-fallido.png)

![Diagnóstico con logs del MCP de Render](./05-mcp-render-diagnostico.png)

Coincide con el resultado esperado escrito antes de provocar la falla.

El job «Contenedor Docker» del CI detecta la misma falla antes de llegar a Render, en `docker build`. Ese es el argumento para no hacer merge con el CI en rojo.

| Evidencia | Resultado |
|---|---|
| Herramientas del MCP usadas (`list_services`, `list_deploys`, `list_logs`) | ⏳ |
| Causa explicada por el agente | ⏳ |
| Captura del despliegue fallido: `03-render-deploy-fallido.png` | ⏳ |
| Si el MCP no conecta: error de conexión y logs del panel | ⏳ |

## Paso 5 — Reparar y verificar ✅

Quita la línea, haz merge, espera el despliegue en verde y pide:

```text
Abre https://TU-SERVICIO.onrender.com con playwright-cli, inicia sesión con
TEST_EMAIL y TEST_PASSWORD del entorno y toma una captura.
```

La primera petición puede tardar cerca de un minuto, porque el servicio Free se duerme tras 15 minutos sin tráfico. Guarda `04-render-reparado.png`.

✅ **Hecho (30-nov).**

- [PR #21](https://github.com/eve568/mini-inventario/pull/21) quitó las líneas 32 y 33 del Dockerfile. Tenía el CI en verde (Pruebas, MCP y Contenedor Docker) y se integró con aprobación.
- Render desplegó `dep-dc6potbm8hqs73c5jbh0` por el commit nuevo `19e42f1`. Quedó en **live** de 15:55:33 a 15:55:58 UTC (25 s).
- Historial de despliegues: `2210bbd` live → `edb75ae` **build_failed** → `19e42f1` **live**.
- Se abrió la URL pública, se inició sesión y se ven los productos:

![App reparada en Render con sesión iniciada](./06-render-reparado.png)

**Verificación con agente** (Claude Code + MCP de Render + `playwright-cli`):

- El agente confirmó con el MCP que `19e42f1` está en **live** y que el despliegue anterior (`2210bbd`) quedó `deactivated`.
- `playwright-cli` no estaba instalado, así que el agente usó `npx @playwright/cli` sin instalarlo globalmente.
- Abrió la URL pública: título «Mini Inventario», pantalla de inicio de sesión y un único error de consola, `/favicon.ico` 404, que no afecta el funcionamiento.
- No inició sesión, porque `TEST_EMAIL` y `TEST_PASSWORD` no estaban en el entorno. La captura con sesión iniciada es la de arriba, tomada a mano.

![Captura tomada por playwright-cli](./07-playwright-cli-render.png)

![Respuesta del agente](./07-playwright-cli-agente.png)

**Observación:** el agente ejecutó `npx @playwright/cli`, que descarga y ejecuta un paquete. Conviene revisar ese tipo de comando antes de aprobarlo. El 404 de `/favicon.ico` queda como mejora menor pendiente.

## Bitácora

| Evidencia | Detalle |
|---|---|
| Prompts clave | El del Dockerfile, el de diagnóstico y el de verificación con `playwright-cli`. |
| Error o mala decisión de la IA | La primera versión del job de CI buscaba la carpeta `/app/node_modules/@playwright` y marcó la imagen como insegura. Al añadir un diagnóstico al mensaje de error, la anotación mostró que la carpeta estaba **vacía** (`npm ls` → `(empty)`): npm deja el directorio del *scope* al omitir dependencias de desarrollo. Era un falso positivo; se corrigió para buscar el paquete `@playwright/test`. |
| Comando aprobado o rechazado | **Aprobados:** `list_workspaces`, `list_services`, `list_deploys` y `list_logs` del MCP de Render, todos de lectura y aprobados a mano con el *auto mode* apagado; también la integración de los PR #20 (falla) y #21 (reparación), con aprobación explícita en el chat. **Rechazado o evitado:** registrar el MCP con `-s project`, porque guardaría la llave en `.mcp.json`, que se sube al repositorio. La llave de API se cambió por OAuth tras quedar expuesta en una captura. |
| Cómo se comprobó | El CI («Contenedor Docker» en rojo con la falla y en verde con la reparación), los estados de despliegue leídos con el MCP de Render (`build_failed` → `live`) y la URL pública con sesión iniciada. |
