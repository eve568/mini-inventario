# Día 7 — Enséñale a tu agente cómo trabaja tu proyecto

## Objetivo

Escribir una skill con las reglas de pruebas de Mini Inventario y un subagente revisor de solo lectura, y medir si cambian el resultado del agente.

## Rama y agente

- Rama: `dia-07-skill` (creada sobre `dia-06-ci`, porque el Día 7 exige el CI funcionando y el PR #13 aún no está integrado en `main`).
- Agente: Claude Code. Para no perder la configuración de Codex que ya usaba el repositorio (`.agents/skills/`), se dejaron también los equivalentes de Codex.

| Pieza | Claude Code | Codex |
|---|---|---|
| Skill | `.claude/skills/pruebas-inventario/SKILL.md` | `.agents/skills/pruebas-inventario/SKILL.md` |
| Subagente | `.claude/agents/revisor-pr.md` (`name`, `description`, `tools`) | `.codex/agents/revisor-pr.toml` (`name`, `description`, `developer_instructions`, `sandbox_mode = "read-only"`) |

## Paso 1 — Pedido sin skill

Conversación limpia (un agente nuevo, sin el contexto de esta sesión) y sin la skill en el repositorio.

**Prompt:**

```text
Escribe una prueba de Playwright para editar un producto
```

Resultado guardado en [`sin-skill.spec.js.txt`](./sin-skill.spec.js.txt). El archivo generado (`tests/e2e/edit-product.spec.js`) se descartó, como pide la actividad.

## Paso 2 — Skill `pruebas-inventario`

**Prompt:**

```text
Crea una skill llamada pruebas-inventario en la ruta correcta para este agente.
Debe indicar: usar Playwright en tests/, leer credenciales del entorno, usar un
SKU único por prueba, borrar lo creado, seleccionar elementos por rol o
etiqueta, y cubrir el caso correcto y un caso de error. La descripción debe
activarse cuando se pidan pruebas de Mini Inventario.
```

Revisión hecha a la skill antes de usarla:

- La descripción incluye palabras parecidas a los pedidos reales (*Playwright, e2e, prueba, edición, SKU, existencias bajas*), para que se active por descripción.
- Las reglas son concretas: nombres exactos de las etiquetas del formulario, `randomUUID` para el SKU, `finally` para borrar, `getByRole('article')` para las tarjetas y `getByRole('alert')` para los errores.
- La skill pide reutilizar `tests/e2e/helpers.js`. Ese archivo no existía, así que se creó y `inventory.spec.js` se refactorizó para usarlo (antes cada spec copiaba sus propios helpers).

## Paso 3 — El mismo pedido con skill

Nueva conversación limpia, mismo prompt exacto. Resultado: [`con-skill.spec.js.txt`](./con-skill.spec.js.txt), que se conservó como `tests/e2e/edit-product.spec.js` junto con el helper `editProduct` en `helpers.js`.

### Comparación

| Aspecto | Sin skill | Con skill |
|---|---|---|
| Casos cubiertos | Solo el caso correcto | Caso correcto **y** caso de error (cambiar el SKU por uno existente → «Ya existe un producto con ese SKU.») |
| Comprueba que el error no se guardó | — | Sí, recarga y verifica que cada producto conserva su SKU |
| Selectores | Mezcla: `#workspace`, `#form-title`, `#status-message`, `#form-error`, `.product-card`, `.quantity-block strong` | Solo rol o etiqueta: `getByRole('article')`, `getByRole('status')`, `getByRole('alert')`, `getByRole('heading')`, `getByLabel(...)` |
| Helpers | Copió `signIn`, `accessToken`, `deleteProductBySku` y `addProduct` dentro del spec (≈45 líneas duplicadas) | Importó `helpers.js` y agregó `editProduct` ahí |
| Credenciales | Del entorno (lo copió de `inventory.spec.js`) | Del entorno, vía `hasCredentials` |
| SKU único y limpieza | Sí (lo copió del archivo existente) | Sí, y limpia los dos SKU del caso de error |
| Persistencia tras recargar | Sí | Sí |
| Tamaño | 125 líneas | 56 líneas en el spec + 12 en el helper |

**Qué mejoró:** apareció el caso de error, los selectores dejaron de depender de IDs y clases CSS, y desapareció el código duplicado.

**Qué sigue mal:** el agente tampoco pudo ejecutar la prueba en local (no se pudieron instalar dependencias en el entorno de la nube) y lo dijo explícitamente; la validación real queda en el CI. Usa `card.getByText('2', { exact: true })` para la cantidad, que es frágil si el nombre del producto contuviera un «2» aislado.

**Cuánto hubo que corregir:** nada en el spec con skill. Sin skill habría que reescribir selectores, agregar el caso de error y quitar los helpers duplicados (≈60 % del archivo).

**Observación honesta sobre la activación:** en esta sesión la lista de skills se carga al iniciar, así que el segundo agente **no** vio `pruebas-inventario` en su lista. La encontró y siguió porque leyó `.claude/skills/pruebas-inventario/SKILL.md` al explorar el repositorio. En una sesión nueva de Claude Code abierta en el repo, la skill se lista y se activa por su descripción.

## Paso 4 — Subagente `revisor-pr`

**Prompt:**

```text
Crea un subagente llamado revisor-pr en el formato correcto para este agente.
Su trabajo es revisar git diff main en busca de secretos, cambios sin pruebas y
consultas sin protección por usuario. Debe responder con una lista de
hallazgos, archivo y gravedad. No debe modificar archivos ni ejecutar comandos
que cambien el proyecto.
```

Solo lectura en dos capas:

1. Instrucciones: lista blanca de comandos de lectura y lista negra explícita (`git add/commit/checkout/reset/stash`, `rm`, `mv`, `>`, `sed -i`, `npm ci`, `npx`, red).
2. Herramientas: en Claude Code `tools: Read, Grep, Glob, Bash` (sin `Edit` ni `Write`); en Codex `sandbox_mode = "read-only"`.

**Ejecución:** «Usa el subagente revisor-pr» sobre `dia-07-skill` contra `main`, lanzado con un agente de exploración que no tiene herramientas de edición.

```text
git status --short   # antes  → (vacío)   HEAD ef9a89d
git status --short   # después → (vacío)  HEAD ef9a89d
```

El subagente no cambió nada.

### Hallazgos que devolvió

| Gravedad | Archivo:línea | Hallazgo |
|---|---|---|
| baja | `tests/e2e/inventory.spec.js:25` | La prueba de contraseña incorrecta usa `#auth-message`, contra la regla de la skill de seleccionar por rol. El elemento tiene `role="status"`. |
| baja | `public/app.js:204` | El único cambio en `public/` es una línea en blanco (venía del Día 6). |
| baja | `.claude/…` y `.agents/…` | Skill y subagente duplicados para dos agentes; las copias pueden desincronizarse. |
| baja | `tests/e2e/inventory.spec.js` | Las E2E ahora usan Supabase real; sin credenciales se omitirían. Mitigado por el paso «Comprobar secretos requeridos» del CI. |
| baja | `entregas/dia-07/sin-skill.spec.js.txt` | Evidencia con selectores CSS; no se ejecuta. |

Secretos: ninguno. Consultas sin protección: ninguna (todas las de `server.js` filtran por `user_id`).

## Paso 5 — Hallazgo atendido

- **Atendido:** `inventory.spec.js:25` ahora usa `page.getByRole('status').filter({ hasText: 'No se pudo iniciar sesión' })`.
- **Atendido:** se revirtió la línea en blanco de `public/app.js` para dejar el diff limpio.
- **No aplica:** la duplicación de skill y subagente es intencional (el equipo usa Claude Code y Codex); ambas copias se actualizan en el mismo PR.

## Bitácora

| Evidencia | Detalle |
|---|---|
| Prompts clave | Los tres prompts de arriba, más «Usa el subagente revisor-pr». |
| Error o mala decisión de la IA | Sin skill, el agente usó IDs y clases CSS y no escribió ningún caso de error; se detectó al comparar ambos archivos línea por línea. Otro: el workflow del Día 6 lo había escrito una IA envuelto en ` ```yaml `, y GitHub lo rechazaba como inválido. |
| Comando aprobado o rechazado | **Rechazado:** el entorno bloqueó `gh api -X PUT …/pulls/13/merge`, porque integrar en `main` sin confirmación cuenta como acción no deseada. Se respetó: los PR quedan apilados para que la dueña los integre en orden. **Aprobado:** `git status --short` antes y después del revisor, porque es de solo lectura. |
| Cómo se comprobó | `node --check` de los tres archivos de pruebas, `git status` sin cambios tras el revisor, y el CI de GitHub Actions del PR (Supabase real con los secretos del repositorio). |
