# Día 10 de 10 — Resuelve un incidente de principio a fin

**Mini Inventario · Operación y regreso a planeación** · Modalidad individual · 30 de noviembre de 2026 · Agente: **Claude Code**

## Entrega

| Qué | Dónde |
|---|---|
| Issue | [#17 — Se pueden registrar dos productos con el mismo SKU (caracteres invisibles)](https://github.com/eve568/mini-inventario/issues/17) (cerrado) |
| Pull requests | [#18 — corrección, `Closes #17`](https://github.com/eve568/mini-inventario/pull/18) (integrado) · [#23 — evidencia](https://github.com/eve568/mini-inventario/pull/23) |
| **URL pública** | **https://mini-inventario-elol.onrender.com** |
| Rama | `dia-10-incidente` |
| Prueba | [`tests/e2e/incidente-sku.spec.js`](../../tests/e2e/incidente-sku.spec.js) · evidencia de que fallaba: [`prueba-fallando.txt`](./prueba-fallando.txt) |
| Migración | [`supabase/migrations/20261130120000_products_sku_visible.sql`](../../supabase/migrations/20261130120000_products_sku_visible.sql) · diagnóstico: [`supabase/diagnostics/20261130_sku_invisibles.sql`](../../supabase/diagnostics/20261130_sku_invisibles.sql) |

## Antes de empezar

- La app publicada en Render (Día 9).
- MCP de Supabase y MCP de Render conectados (días 8 y 9).
- Pruebas y CI en verde.

---

## Paso 1 — Lee el reporte ✅

> «Pude guardar un producto con cantidad -5. La lista lo muestra como si nada y el inventario queda mal.»

**La app ya lo bloquea en tres capas:**

- navegador: entero ≥ 0;
- Express: entero entre 0 y 2 147 483 647;
- base: `check (quantity >= 0)`.

Así que, como indica la actividad, se usó el segundo reporte:

> «Pude registrar dos productos con el mismo SKU.»

**Hipótesis antes de pedir ayuda:** el caso literal también está bloqueado, por `unique (user_id, sku)` y por el 409 de Express. Si alguien lo logró, los SKU **se ven iguales pero no son iguales byte a byte**. Lo típico es pegar desde Excel o una web y arrastrar un espacio de ancho cero (`U+200B`), un espacio duro (`U+00A0`) o letras de ancho completo (`ＣＡＦ`). `trim()` no quita `U+200B`, y Postgres compara bytes.

## Paso 2 — Reproduce e investiga ✅

**Prompt**

```text
Tenemos este reporte de producción: «Pude registrar dos productos con el mismo
SKU». Usa playwright-cli en la URL pública para reproducirlo y toma una captura.
Revisa los logs recientes con el MCP de Render y consulta los datos con Supabase
en solo lectura. Explica la causa. No cambies nada todavía.
```

**Comprobación en el código** (Node 22):

```text
"CAF-001​".trim().toUpperCase()  →  "CAF-001​" (8 caracteres: el invisible sigue ahí)
"CAF 001".trim()                 →  "CAF 001"  (espacio duro, distinto de "CAF 001")
```

**Reproducción contra la base real:** la prueba E2E, sin corrección, corrió en el CI contra el Supabase de producción. Los tres casos se guardaron como duplicados (ver paso 4).

**Causa:**

- `normalizeProduct` (`server.js`) y `normalize` (`public/productos.js`) solo aplicaban `trim()` + `toUpperCase()`.
- La restricción de la base `sku = upper(btrim(sku))` tampoco detecta caracteres invisibles.
- Por eso `CAF-001` y `CAF-001␣(U+200B)` pasan la restricción única `(user_id, sku)` como SKU distintos.

**Datos** (MCP `supabase-lectura`, solo lectura): con `select sku, encode(convert_to(sku,'UTF8'),'hex') …` se vio que los 12 SKU guardados son ASCII imprimible. No había ningún duplicado invisible en la base.

![Conteo de filas incorrectas](./03-conteo-filas-1.png)
![SKU en hexadecimal](./03-conteo-filas-2.png)

**Diferencia con la actividad:** no hay captura de la reproducción en la URL pública con `playwright-cli`. La corrección (PR #18) se desplegó antes de conectar Render, así que en producción el error ya no existía. La reproducción contra datos reales se hizo con la prueba E2E en el CI.

## Paso 3 — Abre el issue ✅

Se creó con `gh` (API REST): [#17](https://github.com/eve568/mini-inventario/issues/17). Incluye:

- **Pasos para reproducir:** `CAF-001`, y luego `CAF-001` pegado con `U+200B` o con `U+00A0`.
- **Causa:** `trim()` no quita caracteres de formato y Postgres compara bytes.
- **Seis criterios de aceptación:** normalizar en el navegador y en Express, 409 para variantes Unicode, `CHECK` en la base, contar filas antes de migrar, prueba que falla y luego pasa, y CI verde con verificación en la URL pública.

## Paso 4 — Escribe primero la prueba ✅

[`tests/e2e/incidente-sku.spec.js`](../../tests/e2e/incidente-sku.spec.js):

- `rechaza un SKU repetido con espacio de ancho cero al final`
- `rechaza un SKU repetido con espacio duro en lugar del guion`
- `rechaza un SKU repetido con letras de ancho completo`
- `el reporte de cantidad -5 ya se rechaza` (regresión del primer reporte)

Cada caso comprueba la alerta «Ya existe un producto con ese SKU.» y, por la API, que la copia **no** se guardó.

| Commit | Contenido | «Pruebas automatizadas» |
|---|---|---|
| `777f1cf` / `7e7f7d9` | Solo la prueba | ❌ **failure**: 3 fallidas, `element(s) not found` en `getByRole('alert')` ([detalle](./prueba-fallando.txt)) |
| Corrección del PR #18 | Web + migración | ✅ **success** |

## Paso 5 — Corrige en la web y en la base ✅

**Prompt**

```text
Corrige el issue validando el dato en la web y agregando una restricción en la
base con una migración mediante el MCP de Supabase. Primero muéstrame cuántas
filas incumplen la regla y propón qué hacer con ellas. Espera mi aprobación
antes de modificar datos o aplicar el SQL. Después corre las pruebas.
```

**Web (navegador + Express).** La misma función `normalizeSku` está en `server.js` y en `public/productos.js`:

```js
value.normalize('NFKC')        // ＣＡＦ → CAF, U+00A0 → espacio
  .replace(/\p{Cf}/gu, '')     // quita U+200B, U+200D, U+2060, U+FEFF…
  .toUpperCase()
  .normalize('NFKC')
  .replace(/\s+/gu, ' ')       // espacios repetidos → uno
  .trim();
```

Hay pruebas unitarias de 5 variantes, de un SKU formado solo por invisibles y de **paridad** entre navegador y servidor.

**Filas incorrectas ya guardadas.** La consulta 1 de `supabase-lectura` dio **0 de 12** filas fuera de la regla. No hubo datos que corregir. Si hubiera habido choques, la propuesta era no borrar nada y renombrar con sufijo `-DUP-xxxx`.

**Base.** Con aprobación, la dueña del proyecto aplicó la migración en el SQL Editor:

```sql
alter table public.products
  add constraint products_sku_visible check (
    sku = pg_catalog.normalize(sku, 'NFKC')
    and sku !~ '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿]'
    and sku !~ '[[:cntrl:]]'
    and pg_catalog.strpos(sku, '  ') = 0
  ) not valid;
alter table public.products validate constraint products_sku_visible;
```

- **Resultado:** `products_sku_visible | convalidated = true`.
- **La base rechaza por sí sola:** al insertar directamente `'CAF-001' || chr(8203)` dentro de `begin … rollback` respondió **`ERROR 23514: new row for relation "products" violates check constraint "products_sku_visible"`**. En el detalle del error, la fila se ve como `CAF-001`, idéntica a un SKU normal: justo el problema del incidente.

![Migración validada](./04-migracion-validada.png)
![La base rechaza el SKU con U+200B](./04-base-rechaza-invisible.png)

**Falsa alarma investigada:**

- La consulta mostró `DUP-12952B6E` y `EDITA-2641CB6E`, que parecían restos de las pruebas. Un minuto después ya no existían.
- Según la API de GitHub Actions, el CI del PR #22 corrió de 18:08:18 a 18:09:11 UTC y la consulta fue a las 18:09: atrapó los productos **a mitad de una prueba**.
- La limpieza funciona, pero se confirma que **el CI escribe en la base de producción en tiempo real**.

![Los productos ya no existen](./03-restos-desaparecen.png)

## Paso 6 — Publica y verifica ✅

- El PR #18 (`Closes #17`) tenía los tres checks en verde: Pruebas automatizadas, Servidor MCP y Contenedor Docker. Se integró y el issue #17 se cerró solo.
- Render quedó en `live` con la corrección.

Prueba en la URL pública, contra el `PROD001` existente:

| Caso | Resultado |
|---|---|
| SKU `ＰＲＯＤ００１` (ancho completo) | ✅ «Ya existe un producto con ese SKU.» y la lista sigue con 2 productos |
| SKU `PROD001` + `U+200B` | ✅ «Ya existe un producto con ese SKU.» El carácter invisible pudo perderse al copiar desde el chat. El caso A sí es concluyente, y `U+200B` está cubierto por la prueba E2E y por el `ERROR 23514` de la base. |

![Producción rechaza ancho completo](./05-produccion-ancho-completo.png)
![Producción rechaza SKU con invisible](./05-produccion-invisible.png)

## Paso 7 — Cierra el ciclo ✅

**Qué aprendió el sistema:**

- «Normalizado» no significaba lo mismo en todas partes. El diseño decía *trim + mayúsculas*, pero los usuarios pegan texto con Unicode invisible.
- La regla ahora vive en el navegador, en Express y en la base.
- Hay una prueba de paridad entre navegador y servidor, una prueba E2E que reproduce el reporte con datos reales y una regresión para el caso de cantidad -5.

**Hallazgos de los días 8 a 10:**

- La app **no tiene botón para borrar**, aunque el servidor sí lo permite.
- El **CI y producción comparten base de datos**: hay 7 restos `LOW-…` y productos de prueba visibles en tiempo real.
- Los lectores administrativos ven los productos de **todos los usuarios**.

**Siguiente requisito:** **separar la base de datos de pruebas de la de producción**, con otro proyecto de Supabase para el CI y secretos distintos. Después, agregar el **botón de borrar** con confirmación y una **búsqueda por SKU** que use la misma `normalizeSku`.

**Qué delegaría a un agente:**

- Reproducir reportes y escribir la prueba que falla.
- Las consultas de diagnóstico en solo lectura.
- Redactar el issue y el PR.
- Leer los logs de Render y del CI.

**Qué seguiría revisando yo:**

- Cualquier cambio de datos o migración, con el número de filas a la vista.
- Los merges a `main`, que despliegan.
- Las acciones de escritura que proponga un agente.
- Que la regla nueva no rechace SKU legítimos.

---

## Qué se va a revisar

| Criterio | Puntos | Evidencia |
|---|---|---|
| Reproducción | 15 | Causa respaldada por datos (hexadecimal) y por la prueba en rojo contra la base real. Falta la captura de producción antes de la corrección (ver paso 2). |
| Issue | 10 | #17 con pasos, causa y criterios (paso 3) |
| Prueba | 20 | Rojo antes y verde después (paso 4) |
| Corrección | 15 | Web y base, con 0 filas incorrectas explicadas (paso 5) |
| Producción | 20 | CI en verde y la URL pública rechaza el caso (paso 6) |
| Bitácora y cierre | 20 | Paso 7 y abajo |

## Bitácora

**Prompts clave:** los de los pasos 2 y 5, el pedido del issue con `gh` y las consultas de solo lectura del conteo y del hexadecimal.

**Error o mala decisión de la IA:**

1. **La primera versión de la prueba limpiaba con una búsqueda exacta del SKU.** Antes de la corrección, eso habría dejado basura en Supabase: las copias con `U+200B` no coinciden byte a byte. Se detectó al revisar qué guardaba cada variante y se cambió a `deleteProductsByMarker`.
2. **En la primera ejecución en rojo, el CI solo decía «exit code 1».** Se agregó el reporter `github` de Playwright para ver la causa en las anotaciones.

**Comando aprobado o rechazado:**

- **Rechazado hasta tener aprobación:** aplicar la migración. Primero se mostró el conteo (0 filas) y luego la dueña del proyecto la ejecutó.
- **Aprobado:** `gh api …/issues` para crear el issue, porque la actividad lo pide y no toca datos.
- **Aprobado a propósito:** el `insert` directo dentro de `begin … rollback`, para demostrar el `ERROR 23514` sin riesgo.

**Cómo se comprobó:**

- El CI con Supabase real, en rojo antes y en verde después.
- Las pruebas unitarias de normalización y paridad.
- El conteo y el hexadecimal con el MCP en solo lectura.
- La restricción validada y el `ERROR 23514`.
- Los dos casos rechazados en la URL pública.
