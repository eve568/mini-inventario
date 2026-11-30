# Día 6 — Pruebas e integración continua

## Objetivo

Automatizar las pruebas del Mini Inventario con GitHub Actions para que se ejecuten en cada Pull Request dirigido a `main`.

## Rama

`dia-06-ci`

## Flujo de CI

El workflow `.github/workflows/ci.yml`:

1. Se activa cuando se abre o actualiza un Pull Request hacia `main`.
2. Usa Ubuntu y Node.js 22.
3. Instala dependencias y Chromium.
4. Comprueba que existan los cuatro secretos requeridos.
5. Ejecuta pruebas unitarias y E2E.
6. Publica el reporte de Playwright como artefacto, incluso si las pruebas fallan.

## Configuración de secretos

En el repositorio, configurar desde **Settings → Secrets and variables → Actions → New repository secret**:

- `SUPABASE_URL`
- `SUPABASE_KEY`
- `TEST_EMAIL`
- `TEST_PASSWORD`

También se pueden agregar desde terminal con GitHub CLI, sin escribir sus valores en el chat:

```sh
gh secret set SUPABASE_URL
gh secret set SUPABASE_KEY
gh secret set TEST_EMAIL
gh secret set TEST_PASSWORD
gh secret list
```

Usar una cuenta de Supabase exclusiva para pruebas. No subir el archivo `.env` ni compartir los valores de los secretos.

## Validación local

Desde la raíz del repositorio:

```sh
npm install
npx playwright install chromium
npm test
npx playwright test
```

Las pruebas E2E necesitan `SUPABASE_URL`, `SUPABASE_KEY`, `TEST_EMAIL` y `TEST_PASSWORD` en el entorno local o en el archivo `.env` ignorado por Git.

## Evidencia y bitácora

| Evidencia | Estado |
|---|---|
| Workflow agregado | `.github/workflows/ci.yml`, se activa en PR hacia `main` y con `workflow_dispatch` |
| Secretos de GitHub | Configurados (el paso «Comprobar secretos requeridos» pasa en CI) |
| Ejecución roja | Commits `d635afb`–`9cfafb4`: el check `github-actions` terminó en `failure` sin ejecutar ningún job |
| Diagnóstico | El archivo empezaba con la línea ` ```yaml ` (cerco de Markdown pegado desde el chat). GitHub lo considera un YAML inválido y la ejecución falla antes de crear el job. |
| Corrección | Commit `4268b4d`: se quitó el cerco, se cambió `npm install` por `npm ci`, se resolvió el conflicto con `main` y se eliminaron los `.DS_Store` |
| Ejecución verde | Commit `4268b4d`: check `github-actions` = `success` |

### Revisión del 30-nov (Claude Code)

- **Error de la IA detectado:** el workflow generado venía envuelto en un bloque de código Markdown. Se detectó porque el check suite de GitHub Actions terminaba en `failure` con 0 jobs, lo que indica un workflow inválido y no una prueba fallida. Se validó localmente con `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"`.
- **Conflicto:** `main` recibió un commit directo (`70b44bd`) con otra versión de `ci.yml` y dos `.DS_Store`. Se conservó la versión de esta rama (más completa) y se agregó `.DS_Store` al `.gitignore`.
- **Dependencia:** se dejó `@playwright/test` en `^1.65.1`, igual que `package-lock.json`, para que `npm ci` sea reproducible.
- El PR #12 queda incluido en este PR (#13).

No se registran ejecuciones, capturas ni resultados que todavía no se hayan producido.

## Diagnóstico desde terminal

```sh
gh pr checks
gh run list
gh run view --log-failed
```

## Criterio de aceptación

El Día 6 se considera validado cuando los secretos estén configurados, las pruebas pasen en CI, se documente una falla intencional y su corrección, y el Pull Request sea integrado a `main`.
