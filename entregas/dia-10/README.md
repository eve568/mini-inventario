# Día 10 — Resuelve un incidente de principio a fin

- Issue: [#17](https://github.com/eve568/mini-inventario/issues/17)
- PR: [#18](https://github.com/eve568/mini-inventario/pull/18) (`Closes #17`)
- Rama: `dia-10-incidente`
- URL pública: https://mini-inventario-elol.onrender.com

> **Estado final (30-nov): los siete pasos están completos.** La nota siguiente es la original, de antes de tener acceso a Supabase y a Render.
>
> **Cómo leer este documento.** La prueba, la corrección y el CI se hicieron y verificaron contra el **Supabase real** de las pruebas, en GitHub Actions. Esta sesión no tiene acceso a Render, al MCP de Supabase ni a `playwright-cli` sobre la URL pública. Por eso la reproducción en producción, la consulta de filas, la aplicación de la migración y la verificación final están marcadas con ⏳. Ninguna de esas filas se llenó con resultados inventados.

## Paso 1 — Leer el reporte

> «Pude guardar un producto con cantidad -5. La lista lo muestra como si nada y el inventario queda mal.»

Antes de pedir ayuda, revisé si la app ya lo bloquea. Lo bloquea en tres capas:

- navegador: `public/productos.js` exige un entero ≥ 0;
- Express: `normalizeProduct` exige un entero entre 0 y 2 147 483 647;
- base: `products_quantity_nonnegative check (quantity >= 0)`.

La prueba `el reporte de cantidad -5 ya se rechaza` lo confirma. Así que, como indica la actividad, se usó el segundo reporte:

> «Pude registrar dos productos con el mismo SKU.»

**Hipótesis antes de investigar:** el caso literal también está bloqueado por `unique (user_id, sku)` y por el 409 de Express. Si un usuario lo logró, los dos SKU **se ven** iguales pero no son iguales byte a byte. Lo típico es copiar un código desde Excel o desde una web y arrastrar un carácter invisible, como el espacio de ancho cero `U+200B`, un espacio duro `U+00A0` o letras de ancho completo `ＣＡＦ`. `trim()` no elimina `U+200B`, y Postgres compara bytes.

## Paso 2 — Reproducir e investigar

**Prompt:**

```text
Tenemos este reporte de producción: «Pude registrar dos productos con el mismo
SKU». Usa playwright-cli en la URL pública para reproducirlo y toma una captura.
Revisa los logs recientes con el MCP de Render y consulta los datos con Supabase
en solo lectura. Explica la causa. No cambies nada todavía.
```

**Comprobación en código** (Node 22):

```text
"CAF-001​".trim().toUpperCase()   →  "CAF-001​"  (8 caracteres, el invisible sigue ahí)
"CAF 001".trim()                  →  "CAF 001"   (con espacio duro, distinto de "CAF 001")
```

**Reproducción contra Supabase real:** la prueba nueva, sin corrección, falló en CI con los tres casos guardados como duplicados (detalle en [`prueba-fallando.txt`](./prueba-fallando.txt)).

**Causa:** `normalizeProduct` (`server.js`) y `normalize` (`public/productos.js`) solo aplicaban `trim()` y `toUpperCase()`. La restricción de la base `sku = upper(btrim(sku))` tampoco detecta caracteres invisibles. Así `CAF-001` y `CAF-001␣(U+200B)` pasan la restricción única `(user_id, sku)` como SKU distintos, y la lista muestra «SKU · CAF-001» dos veces.

| Evidencia en producción | Resultado |
|---|---|
| Reproducción contra la base real | Hecha con la prueba E2E en CI contra el **Supabase de producción**: en rojo antes de la corrección (ver arriba). |
| Reproducción en la URL pública con `playwright-cli` | **No se hizo.** El PR #18 se integró y desplegó antes de tener Render conectado, así que en la URL pública el error ya no existía. Queda como diferencia con la actividad. |
| Datos (MCP `supabase-lectura`, solo lectura) | `select sku, encode(convert_to(sku,'UTF8'),'hex') …`: los 12 SKU son ASCII imprimible. Ninguna fila guardada tenía caracteres invisibles. |

## Paso 3 — Issue

Creado con `gh` (API REST) como [#17](https://github.com/eve568/mini-inventario/issues/17). Incluye los pasos para reproducir, la causa y seis criterios de aceptación.

## Paso 4 — Primero la prueba

[`tests/e2e/incidente-sku.spec.js`](../../tests/e2e/incidente-sku.spec.js):

- `rechaza un SKU repetido con espacio de ancho cero al final`
- `rechaza un SKU repetido con espacio duro en lugar del guion`
- `rechaza un SKU repetido con letras de ancho completo`
- `el reporte de cantidad -5 ya se rechaza` (regresión del primer reporte)

Cada caso comprueba el mensaje en `getByRole('alert')` y, por la API, que **no** se guardó la copia. Limpia lo que creó con `deleteProductsByMarker`, porque el SKU guardado puede llevar caracteres invisibles y una búsqueda exacta no lo encontraría.

| Commit | Contenido | «Pruebas automatizadas» |
|---|---|---|
| `777f1cf` / `7e7f7d9` | Solo la prueba (y el reporter `github` para ver cada falla) | ❌ **failure**: 3 fallidas |
| `HEAD` de la corrección | Corrección web + migración | ✅ **success** |

## Paso 5 — Corrección en la web y en la base

**Prompt:**

```text
Corrige el issue validando el dato en la web y agregando una restricción en la
base con una migración mediante el MCP de Supabase. Primero muéstrame cuántas
filas incumplen la regla y propón qué hacer con ellas. Espera mi aprobación
antes de modificar datos o aplicar el SQL. Después corre las pruebas.
```

### Web (navegador + Express)

La misma función `normalizeSku` está en `server.js` y en `public/productos.js`:

```js
value.normalize('NFKC')        // ＣＡＦ → CAF, U+00A0 → espacio
  .replace(/\p{Cf}/gu, '')     // quita U+200B, U+200D, U+2060, U+FEFF…
  .toUpperCase()
  .normalize('NFKC')
  .replace(/\s+/gu, ' ')       // espacios repetidos → uno
  .trim();
```

Con eso, la copia se normaliza a `CAF-001`, choca con la restricción única y Express responde 409 «Ya existe un producto con ese SKU.».

Pruebas unitarias nuevas en `test/server.test.js`:

- 5 variantes que se normalizan a `CAF-001`;
- espacios duros repetidos que se unifican;
- un SKU formado solo por invisibles se rechaza;
- **paridad:** el navegador normaliza exactamente igual que Express.

`docs/diseno.md` se actualizó con la nueva regla.

### Base

Migración [`supabase/migrations/20261130120000_products_sku_visible.sql`](../../supabase/migrations/20261130120000_products_sku_visible.sql):

```sql
alter table public.products
  add constraint products_sku_visible check (
    sku = pg_catalog.normalize(sku, 'NFKC')
    and sku !~ '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿]'
    and sku !~ '[[:cntrl:]]'
    and pg_catalog.strpos(sku, '  ') = 0
  ) not valid;
```

**Por qué `NOT VALID`:** protege de inmediato todas las escrituras nuevas, incluidas las que llegan directo por la API de Supabase saltándose Express, sin fallar por filas viejas. Cuando las filas viejas estén limpias se ejecuta `validate constraint`.

### Filas incorrectas ya guardadas ✅

1. Ejecuta las consultas 1 y 2 de [`supabase/diagnostics/20261130_sku_invisibles.sql`](../../supabase/diagnostics/20261130_sku_invisibles.sql) con el MCP `supabase-lectura`. Son solo lectura: cuentan las filas y muestran el SKU en hexadecimal, el SKU propuesto y si choca con otro producto.
2. Propuesta (sección 3 del archivo):
   - Filas **sin** choque: se normaliza el SKU.
   - Filas **con** choque (duplicados reales): **no se borran**. Se renombran con el sufijo `-DUP-xxxx` para que la persona usuaria decida si fusionarlas.
3. Con tu aprobación, aplica la migración (`apply_migration` con el MCP de Supabase **sin** `read_only`, o el SQL Editor) y después `alter table public.products validate constraint products_sku_visible;`.

✅ **Hecho (30-nov):**

| Dato | Resultado |
|---|---|
| Filas que incumplen la regla (consulta 1, MCP `supabase-lectura`) | **0** de 12 |
| Filas con choque | 0 |
| Decisión | No hay datos que corregir. La migración se aplicó **directamente con validación**. |
| Migración aplicada y validada | La dueña del proyecto la ejecutó en el SQL Editor; esa ejecución fue su aprobación. `products_sku_visible` quedó con `convalidated = true`. |
| La base rechaza por sí sola | `begin; insert … 'CAF-001' \|\| chr(8203) …; rollback;` → **`ERROR 23514: new row for relation "products" violates check constraint "products_sku_visible"`**. En el detalle, la fila se ve como `CAF-001`, idéntica a un SKU normal: justo el problema del incidente. |

![Conteo: 0 filas incorrectas](./03-conteo-filas-1.png)
![SKU en hexadecimal: todos ASCII](./03-conteo-filas-2.png)
![Migración validada](./04-migracion-validada.png)
![La base rechaza el SKU con U+200B](./04-base-rechaza-invisible.png)

**Falsa alarma investigada:** la consulta 2 mostró `DUP-12952B6E` y `EDITA-2641CB6E`, que parecían restos de las pruebas E2E. Un minuto después ya no existían. Según la API de GitHub Actions, el CI del PR #22 corrió de 18:08:18 a 18:09:11 UTC, y la consulta se hizo a las 18:09: atrapó los productos **a mitad de una prueba**. La limpieza funciona, pero confirma que **el CI escribe en la base de producción en tiempo real**.

![Los productos ya no existen](./03-restos-desaparecen.png)

Si `validate constraint` falla, todavía quedan filas incorrectas. Resuélvelas primero.

## Paso 6 — Publicar y verificar ✅

1. Integra en orden #13 → #14 → #15 → #16 → #18. Integrar #18 cierra #17.
2. Espera el despliegue en Render y repite el caso en la URL pública con `playwright-cli`. Debe aparecer «Ya existe un producto con ese SKU.».
3. Guarda `02-produccion-corregido.png`.

| Evidencia | Resultado |
|---|---|
| CI del PR #18 | ✅ Pruebas automatizadas, Servidor MCP y Contenedor Docker en `success` |
| Despliegue | Render `live` con `2210bbd` (#18) y luego con `19e42f1` |
| URL pública, SKU `ＰＲＯＤ００１` (ancho completo) contra `PROD001` existente | ✅ «Ya existe un producto con ese SKU.» y la lista sigue con 2 productos |
| URL pública, SKU `PROD001` + U+200B | ✅ «Ya existe un producto con ese SKU.» Advertencia: al copiar desde un chat, el carácter invisible pudo perderse. La prueba A sí es concluyente, y el caso U+200B está cubierto por la prueba E2E y por la restricción de la base. |

![Producción rechaza ancho completo](./05-produccion-ancho-completo.png)
![Producción rechaza SKU con invisible](./05-produccion-invisible.png)

## Paso 7 — Cerrar el ciclo

**Qué aprendió el sistema:**

- «Normalizado» no significaba lo mismo en todas partes. El diseño decía *trim + mayúsculas*, pero los usuarios pegan texto con Unicode invisible.
- Ahora la regla vive en tres lugares (navegador, Express y base), con una prueba de paridad entre los dos primeros y una prueba E2E que reproduce el reporte con datos reales.
- El caso de cantidad -5 quedó como prueba de regresión, aunque ya estaba bloqueado.

**Hallazgos de los días 8 a 10 que alimentan el siguiente requisito:**

- La app **no tiene botón para borrar** productos, aunque el servidor sí lo permite.
- El CI y la app en producción comparten base de datos: hay 7 restos `LOW-…` y productos de prueba visibles en tiempo real.
- Los lectores administrativos ven los productos de todos los usuarios.

**Siguiente requisito:** **búsqueda de productos por SKU o nombre** en la web, usando la misma `normalizeSku` para buscar. Así, quien pegue `CAF-001␣` encuentra el producto existente en lugar de intentar crearlo otra vez. Una alternativa es restringir el SKU a `[A-Z0-9._ -]` y mostrar el error al escribir.

**Qué delegaría a un agente:**

- Reproducir reportes con `playwright-cli` y escribir la prueba que falla.
- Las consultas de diagnóstico en solo lectura.
- Redactar el issue y el PR.
- Leer los logs de Render y del CI.

**Qué seguiría revisando yo:**

- Cualquier cambio de datos o migración, con el número de filas a la vista.
- La decisión sobre duplicados reales (fusionar o renombrar).
- Los merges a `main`, que despliegan.
- Que la regla nueva no rechace SKU legítimos de los usuarios.

## Bitácora

| Evidencia | Detalle |
|---|---|
| Prompts clave | Los de los pasos 2 y 5, y «Pide crear el issue con gh…» del paso 3. |
| Error o mala decisión de la IA | La primera versión de la prueba limpiaba con `deleteProductBySku` (búsqueda exacta). Antes de la corrección habría dejado basura en Supabase: las copias con `U+200B` y el original con espacio no coinciden byte a byte. Se detectó al revisar qué guardaba realmente cada variante y se cambió por `deleteProductsByMarker`, que busca el marcador aleatorio en el nombre. Además, en la primera ejecución en rojo el CI solo decía «exit code 1». Se agregó el reporter `github` de Playwright para ver la causa exacta en las anotaciones. |
| Comando aprobado o rechazado | **Rechazado, a propósito:** aplicar la migración y modificar filas. La actividad y `AGENTS.md` exigen ver primero cuántas filas incumplen y aprobar. **Bloqueado por el entorno:** el merge del PR. **Aprobado:** `gh api …/issues` para crear el issue, porque la actividad lo pide y no toca datos. |
| Cómo se comprobó | El CI con Supabase real, en rojo antes y en verde después. Las pruebas unitarias de normalización y paridad. El conteo de filas (0) y los hexadecimales con el MCP en solo lectura. La restricción validada y el `ERROR 23514` al insertar directo en la base. Los dos casos rechazados en la URL pública. |
