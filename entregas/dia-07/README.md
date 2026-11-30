# Día 7 de 10 — Enséñale a tu agente cómo trabaja tu proyecto

**Mini Inventario · Mejora del proceso** · Modalidad individual · 30 de noviembre de 2026 · Agente: **Claude Code**

## Entrega

| Qué | Dónde |
|---|---|
| Pull request | [#14 — Día 7: skill pruebas-inventario y subagente revisor-pr](https://github.com/eve568/mini-inventario/pull/14) (integrado) |
| Rama | `dia-07-skill` |
| Skill | [`.claude/skills/pruebas-inventario/SKILL.md`](../../.claude/skills/pruebas-inventario/SKILL.md) (copia para Codex en `.agents/skills/pruebas-inventario/SKILL.md`) |
| Subagente | [`.claude/agents/revisor-pr.md`](../../.claude/agents/revisor-pr.md) (copia para Codex en `.codex/agents/revisor-pr.toml`) |
| Resultado sin skill | [`sin-skill.spec.js.txt`](./sin-skill.spec.js.txt) |
| Resultado con skill | [`con-skill.spec.js.txt`](./con-skill.spec.js.txt), conservado como `tests/e2e/edit-product.spec.js` |

## Antes de empezar

- **Pruebas y CI funcionando.** Al revisarlo, el CI del Día 6 (PR #13) **no funcionaba**: el archivo `ci.yml` empezaba con la línea ` ```yaml `, un cerco de Markdown pegado desde un chat. GitHub lo marcaba como inválido y fallaba sin ejecutar ningún job. Se corrigió primero, y la rama `dia-07-skill` partió de ahí con el CI en verde.

---

## Paso 1 — Haz el pedido sin skill ✅

Rama `dia-07-skill`, conversación limpia (un agente nuevo, sin contexto previo) y todavía sin skill en el repositorio.

**Prompt**

```text
Escribe una prueba de Playwright para editar un producto
```

**Resultado:** el código se guardó en [`sin-skill.spec.js.txt`](./sin-skill.spec.js.txt) y el archivo generado se descartó.

## Paso 2 — Escribe la skill ✅

**Prompt**

```text
Crea una skill llamada pruebas-inventario en la ruta correcta para este agente.
Debe indicar: usar Playwright en tests/, leer credenciales del entorno, usar un
SKU único por prueba, borrar lo creado, seleccionar elementos por rol o
etiqueta, y cubrir el caso correcto y un caso de error. La descripción debe
activarse cuando se pidan pruebas de Mini Inventario.
```

**Revisión de la skill:**

- **Ruta y formato:** `.claude/skills/pruebas-inventario/SKILL.md`, con `name` y `description` en el encabezado.
- **Descripción:** usa palabras parecidas a los pedidos reales (*Playwright, e2e, prueba, edición, SKU, existencias bajas*) para que se active sola.
- **Reglas concretas:**
  - Playwright Test en `tests/e2e/*.spec.js` y `page.goto('/')`.
  - Credenciales solo desde `process.env.TEST_EMAIL` y `process.env.TEST_PASSWORD`, con `test.skip` si faltan.
  - SKU único con `randomUUID` y borrado en un bloque `finally`, solo de lo que creó la prueba.
  - Selectores por rol o etiqueta: `getByRole('article')`, `getByLabel('SKU')`, `getByRole('alert')`. Nada de `#id`, clases CSS ni `waitForTimeout`.
  - Siempre un caso correcto y un caso de error, y comprobar que el dato incorrecto no se guardó.
- **Ajuste hecho:** la skill pide reutilizar `tests/e2e/helpers.js`, pero ese archivo no existía. Se creó y se refactorizó `inventory.spec.js` para usarlo.

## Paso 3 — Repite el mismo pedido ✅

Conversación limpia y el **mismo prompt exacto**. Resultado en [`con-skill.spec.js.txt`](./con-skill.spec.js.txt).

| Aspecto | Sin skill | Con skill |
|---|---|---|
| Casos | Solo el caso correcto | Caso correcto **y** caso de error: cambiar el SKU por uno existente da «Ya existe un producto con ese SKU.» |
| ¿Comprueba que el error no se guardó? | No | Sí, recarga la página y verifica que cada producto conserva su SKU |
| Selectores | `#workspace`, `#form-title`, `#status-message`, `#form-error`, `.product-card`, `.quantity-block strong` | Solo rol o etiqueta: `article`, `status`, `alert`, `heading`, `getByLabel` |
| Helpers | Copió unas 45 líneas de helpers dentro del spec | Importó `helpers.js` y agregó ahí `editProduct` |
| Credenciales, SKU único y limpieza | Sí (lo copió del archivo existente) | Sí, y limpia los dos SKU del caso de error |
| Tamaño | 125 líneas | 56 líneas + 12 del helper |

- **Qué mejoró:** apareció el caso de error, desaparecieron los selectores frágiles y el código duplicado.
- **Qué sigue mal:** el agente no pudo ejecutar la prueba en su entorno (no tenía dependencias instaladas) y lo dijo. La validación real quedó en el CI, que pasó en verde contra Supabase. Además, `card.getByText('2', { exact: true })` es frágil si el nombre contiene un «2» aislado.
- **Cuánto se corrigió:** el resultado con skill, nada. Al de sin skill le habría hecho falta reescribir cerca del 60 %.
- **Sobre la activación:** en la sesión de la nube, la lista de skills se carga al iniciar. El segundo agente no la tenía listada; la encontró al explorar el repositorio y siguió sus reglas. En una sesión nueva de Claude Code abierta en el proyecto, la skill aparece en la lista y se activa por su descripción.

## Paso 4 — Crea un subagente revisor ✅

**Prompt**

```text
Crea un subagente llamado revisor-pr en el formato correcto para este agente.
Su trabajo es revisar git diff main en busca de secretos, cambios sin pruebas y
consultas sin protección por usuario. Debe responder con una lista de
hallazgos, archivo y gravedad. No debe modificar archivos ni ejecutar comandos
que cambien el proyecto.
```

**Formato:** `.claude/agents/revisor-pr.md` con `name`, `description` y `tools: Read, Grep, Glob, Bash`. La solo lectura se asegura en dos capas:

1. **Herramientas:** no tiene `Edit` ni `Write`. En Codex se usa `sandbox_mode = "read-only"`.
2. **Instrucciones:** una lista blanca de comandos de lectura y una lista negra explícita: `git add`, `commit`, `checkout`, `reset`, `stash`, `rm`, `mv`, `>`, `sed -i`, `npm ci`, `npx` y cualquier acceso a la red.

**Ejecución:** «Usa el subagente revisor-pr» sobre `dia-07-skill` contra `main`.

```text
git status --short   # antes   → (vacío)   HEAD ef9a89d
git status --short   # después → (vacío)   HEAD ef9a89d
```

| Gravedad | Archivo:línea | Hallazgo |
|---|---|---|
| baja | `tests/e2e/inventory.spec.js:25` | Usa `#auth-message`, contra la regla de seleccionar por rol; el elemento tiene `role="status"` |
| baja | `public/app.js:204` | El único cambio en `public/` es una línea en blanco |
| baja | `.claude/…` y `.agents/…` | Skill y subagente duplicados para dos agentes |
| baja | `tests/e2e/inventory.spec.js` | Las E2E usan Supabase real; sin credenciales se omitirían (lo mitiga el paso de CI que exige los secretos) |
| baja | `entregas/dia-07/sin-skill.spec.js.txt` | Es evidencia con selectores CSS; no se ejecuta |

Sin secretos y sin consultas desprotegidas: todas las consultas de `server.js` filtran por `user_id`.

## Paso 5 — Entrega con evidencia ✅

- **Atendido:** `inventory.spec.js:25` ahora usa `page.getByRole('status').filter({ hasText: 'No se pudo iniciar sesión' })`.
- **Atendido:** se revirtió la línea en blanco de `public/app.js`.
- **No aplica:** la duplicación de skill y subagente es intencional, porque el equipo usa Claude Code y Codex. Las dos copias se actualizan en el mismo PR.
- El PR #14 se abrió con la skill, el subagente y esta comparación. El CI quedó en verde, incluida la nueva prueba de edición contra Supabase real.

---

## Qué se va a revisar

| Criterio | Puntos | Evidencia |
|---|---|---|
| Skill | 25 | Ruta correcta, `name` y `description`, reglas concretas (paso 2) |
| Comparación | 20 | Tabla con diferencias específicas (paso 3) |
| Subagente | 20 | `.claude/agents/revisor-pr.md` sin herramientas de edición y con instrucciones de solo lectura (paso 4) |
| Ejecución | 15 | Hallazgos y `git status` vacío antes y después (paso 4) |
| Bitácora | 20 | Abajo |

## Bitácora

**Prompts clave:** los de los pasos 1, 2 y 4, y «Usa el subagente revisor-pr».

**Error o mala decisión de la IA:**

1. **Sin skill, el agente usó IDs y clases CSS y no escribió ningún caso de error.** Se detectó al comparar los dos archivos línea por línea.
2. **El workflow del Día 6 lo había generado una IA envuelto en ` ```yaml `.** Se detectó porque el *check suite* de GitHub Actions terminaba en `failure` con 0 jobs, lo que indica un workflow inválido y no una prueba fallida. Se confirmó con `yaml.safe_load`.

**Comando aprobado o rechazado:**

- **Rechazado por el entorno:** el merge automático de PR a `main`. Se esperó la aprobación explícita de la dueña del repositorio, porque `AGENTS.md` pide aprobación antes de desplegar.
- **Aprobado:** `git status --short` antes y después del revisor, porque es de solo lectura.

**Cómo se comprobó:**

- `node --check` de los archivos de prueba.
- `git status` sin cambios tras el revisor.
- El CI del PR #14 en verde, con la prueba nueva de edición corriendo contra Supabase real.
