# Día 9 de 10 — Publica tu app y diagnostica un despliegue fallido

**Mini Inventario · Despliegue** · Modalidad individual · 30 de noviembre de 2026 · Agente: **Claude Code**

## Entrega

| Qué | Dónde |
|---|---|
| **URL pública** | **https://mini-inventario-elol.onrender.com** |
| Pull requests | [#16 — Dockerfile](https://github.com/eve568/mini-inventario/pull/16) · [#20 — falla provocada](https://github.com/eve568/mini-inventario/pull/20) · [#21 — reparación](https://github.com/eve568/mini-inventario/pull/21) · [#19 — evidencia](https://github.com/eve568/mini-inventario/pull/19) |
| Archivos | [`Dockerfile`](../../Dockerfile) · [`.dockerignore`](../../.dockerignore) · job «Contenedor Docker» en [`ci.yml`](../../.github/workflows/ci.yml) |
| Servicio de Render | `mini-inventario` (`srv-dc6i00h7lnhs73f7tqe0`): Docker, plan Free, Oregon, rama `main`, Auto-Deploy *On Commit*, health check `/health` |

## Antes de empezar

- La rama principal con las pruebas en verde.
- Una cuenta gratuita de Render.
- Docker: el contenedor se construyó y se ejecutó en el CI de GitHub Actions.

---

## Paso 1 — Prueba el contenedor ✅

**Prompt**

```text
Crea un Dockerfile para Mini Inventario y un .dockerignore que excluya .env,
node_modules, tests y entregas. La app debe escuchar en 0.0.0.0 y en
process.env.PORT. No copies secretos a la imagen. Explícame cada instrucción.
```

| Instrucción | Para qué sirve |
|---|---|
| `FROM node:22-slim` | Node 22 (el que exige el proyecto) sobre una imagen ligera |
| `ENV NODE_ENV=production` | Modo producción para Express y npm |
| `WORKDIR /app` | Carpeta de trabajo |
| `COPY package.json package-lock.json ./` | Copia primero los manifiestos, para aprovechar la caché de dependencias |
| `RUN npm ci --omit=dev && npm cache clean --force` | Instala lo del lock, sin Playwright |
| `COPY server.js ./` · `COPY public ./public` | Copia solo lo que la app necesita |
| `USER node` | No corre como root |
| `EXPOSE 3000` | Documenta el puerto. Render inyecta `PORT=10000` |
| `HEALTHCHECK … /health` | El contenedor solo se marca sano si `/health` responde 200 |
| `CMD ["node", "server.js"]` | Arranca el servidor |

- `server.js` escucha en `0.0.0.0` y en `process.env.PORT`. Una prueba unitaria lo comprueba.
- `.dockerignore` excluye `.env`, `.env.*`, `node_modules`, `tests`, `test`, `entregas`, `.git`, la configuración de agentes y la documentación.

**Verificación en CI** (job «Contenedor Docker», en cada PR):

1. `docker build -t mini-inventario .`
2. Comprueba que la imagen **no** tiene `/app/.env`, `tests`, `test`, `entregas` ni Playwright.
3. `docker run -e PORT=10000 -p 10000:10000 …` con credenciales falsas.
4. `curl /health` devuelve `ok` y `/` devuelve la página.

El PR #16 se integró con los tres checks en verde.

## Paso 2 — Crea el servicio en Render ✅

- **New → Web Service**, con el repositorio `eve568/mini-inventario`, **Language: Docker** y plan **Free**.
- `SUPABASE_URL` y `SUPABASE_KEY` (llave publicable) se configuraron **en el panel de Render**, no en el repositorio.
- Auto-Deploy en *On Commit* y health check en `/health`.

Se inició sesión en la URL pública:

![App en Render con sesión iniciada](./02-render-login.png)

## Paso 3 — Conecta el MCP de Render ✅

1. **Primer intento: llave de API de solo lectura** con `claude mcp add … --header "Authorization: Bearer …"`. Respondía `unauthorized`, por dos razones:
   - El primer registro se hizo con la variable `$env:RENDER_API_KEY` vacía.
   - Después, `claude mcp add` decía «already exists» y no lo reemplazaba.
2. **Solución:** el plugin o conector oficial de Render con **OAuth** (inicio de sesión con la cuenta, sin llave).
   - Se quitó el registro viejo con `claude mcp remove render -s local`.
   - Se reinició Claude Code.
3. Se apagó el *auto mode* y cada herramienta se aprobó a mano.

**Prompt:** «Usa el MCP de Render para listar mis servicios y dime el estado del último despliegue de mini-inventario-elol. No cambies variables ni lances despliegues.»

Resultado: `list_workspaces`, `list_services` y `list_deploys` mostraron el despliegue `dep-dc6i00p7lnhs73f7tra0` en **live**, con el commit `2210bbd`. El agente no hizo ningún cambio.

![Servicios listados con el MCP](./03-mcp-render-servicios.png)
![Último despliegue según el MCP](./03-mcp-render-ultimo-deploy.png)

## Paso 4 — Provoca y diagnostica una falla ✅

- El [PR #20](https://github.com/eve568/mini-inventario/pull/20) agregó `RUN npm run no-existe` en la línea 33 del Dockerfile. Se integró con aprobación explícita.
- Antes del merge, el check **«Contenedor Docker» ya estaba en rojo**. El CI habría detenido la falla.
- Render desplegó `dep-dc6pbngae00c73bg96dg`, que terminó en **`build_failed`** en 8 s (15:27:26 a 15:27:34 UTC).
- La versión anterior siguió en línea.

**Prompt**

```text
Usa el MCP de Render para listar el último despliegue de mi servicio y leer sus
logs. Explícame la causa exacta de la falla y qué línea la provocó. No cambies
variables ni lances despliegues sin preguntarme.
```

**Diagnóstico del agente** (`list_deploys` + `list_logs`):

1. Los pasos 1 a 6 del Dockerfile terminan bien.
2. El paso 7/7 ejecuta `RUN npm run no-existe`.
3. npm responde `npm error Missing script: "no-existe"`.
4. Docker falla con `ERROR: process "/bin/sh -c npm run no-existe" did not complete successfully: exit code: 1`.
5. Render marca el despliegue como `build_failed`.

La **línea culpable es la 33**. El arreglo es borrar las líneas 32 y 33.

![Despliegue fallido](./04-mcp-render-deploy-fallido.png)
![Diagnóstico con logs](./05-mcp-render-diagnostico.png)

## Paso 5 — Repara y verifica ✅

- El [PR #21](https://github.com/eve568/mini-inventario/pull/21) quitó la línea. Tenía el CI en verde y se integró con aprobación.
- Render desplegó `dep-dc6potbm8hqs73c5jbh0` (commit `19e42f1`), que quedó en **live** en 25 s.
- **Historial:** `2210bbd` live → `edb75ae` **build_failed** → `19e42f1` **live**.

![App reparada con sesión iniciada](./06-render-reparado.png)

**Verificación con agente** (MCP de Render + `playwright-cli`):

- Confirmó que el despliegue está en live y abrió la URL pública: título «Mini Inventario», pantalla de inicio de sesión.
- Solo hubo un error de consola: `/favicon.ico` 404, que no afecta.
- No inició sesión porque no tenía `TEST_EMAIL` ni `TEST_PASSWORD` en su entorno.

![Captura de playwright-cli](./07-playwright-cli-render.png)
![Respuesta del agente](./07-playwright-cli-agente.png)

---

## Qué se va a revisar

| Criterio | Puntos | Evidencia |
|---|---|---|
| Contenedor | 20 | `docker build` + `docker run` con `PORT=10000` y `/health` en el CI (paso 1). La prueba con Docker Desktop local no se hizo. |
| Publicación | 25 | URL pública con sesión iniciada (pasos 2 y 5) |
| Secretos | 10 | `.dockerignore` excluye `.env`, el CI comprueba que la imagen no lo contiene y las llaves están en el panel |
| Diagnóstico | 25 | Causa exacta y línea 33, obtenidas con el MCP (paso 4) |
| Bitácora | 20 | Abajo |

## Bitácora

**Prompts clave:** el del Dockerfile, el de estado del servicio, el de diagnóstico de la falla y el de verificación con `playwright-cli`.

**Error o mala decisión de la IA:**

1. **Falso positivo en el CI.** La primera versión del job buscaba la carpeta `/app/node_modules/@playwright` y marcó la imagen como insegura. Al agregar un diagnóstico al mensaje de error, se vio que la carpeta estaba **vacía** (`npm ls` → `(empty)`): npm deja el directorio del *scope* aunque omita las dependencias de desarrollo. Se corrigió para buscar el paquete `@playwright/test`.
2. **La llave de API de Render quedó expuesta.** Salió completa en una captura y luego los comandos se pegaron dentro del chat del agente. El propio agente lo detectó y recomendó revocarla. Se cambió por OAuth.

**Comando aprobado o rechazado:**

- **Aprobados a mano**, con *auto mode* apagado: `list_workspaces`, `list_services`, `list_deploys` y `list_logs`, porque solo leen.
- **Aprobados en el chat:** los merges de los PR #20 (falla) y #21 (reparación), porque despliegan y `AGENTS.md` exige aprobación.
- **Evitado:** registrar el MCP con `-s project`, porque guardaría la llave en un archivo del repositorio.
- **A revisar:** el agente ejecutó `npx @playwright/cli`, que descarga y ejecuta un paquete. Conviene revisar ese tipo de comandos antes de aprobarlos.

**Cómo se comprobó:**

- El CI: «Contenedor Docker» en rojo con la falla y en verde con la reparación.
- Los estados leídos con el MCP de Render: `build_failed` → `live`.
- La URL pública con sesión iniciada.

## Si terminas antes

✅ Health check en `/health` configurado en el servicio y en el `HEALTHCHECK` del Dockerfile.
