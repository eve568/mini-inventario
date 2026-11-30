---
name: pruebas-inventario
description: Reglas para escribir, corregir o revisar pruebas de Mini Inventario (Playwright, e2e, end-to-end, prueba automática, test de alta, edición, borrado, inicio de sesión, existencias bajas o SKU). Úsala siempre que se pida crear o modificar una prueba de Mini Inventario.
---

# Pruebas de Mini Inventario

Sigue estas reglas cada vez que escribas o modifiques una prueba de este proyecto.

## Dónde y con qué

- Usa **Playwright Test** (`@playwright/test`). Nada de Jest, Cypress ni Puppeteer.
- Las pruebas E2E van en `tests/e2e/*.spec.js` (CommonJS, `require`). `playwright.config.js` ya levanta `npm start` y usa `baseURL`, así que navega con `page.goto('/')`, nunca con una URL absoluta.
- Las pruebas unitarias del servidor van en `test/` con `node:test` y se corren con `npm test`.
- Reutiliza los helpers de `tests/e2e/helpers.js` (`signIn`, `addProduct`, `deleteProductBySku`). Si necesitas uno nuevo, agrégalo ahí en lugar de copiarlo en el spec.

## Credenciales

- Lee las credenciales **solo del entorno**: `process.env.TEST_EMAIL` y `process.env.TEST_PASSWORD` (en local vienen de `.env`, en CI de los secretos de GitHub).
- Nunca escribas correos, contraseñas, tokens ni llaves en el código, en comentarios ni en capturas.
- Si faltan, omite la prueba con `test.skip(!email || !password, 'Configura TEST_EMAIL y TEST_PASSWORD')`.

## Datos de prueba

- Cada prueba crea **su propio SKU único**: `` `PREFIJO-${randomUUID().slice(0, 8).toUpperCase()}` `` con `randomUUID` de `node:crypto`. No dependas de productos existentes ni del orden de ejecución.
- **Borra lo que creaste** en un bloque `finally` con `deleteProductBySku(page, sku)`, aunque la prueba falle. Solo borra productos con el SKU que generó la propia prueba.

## Selectores

- Selecciona por **rol o etiqueta**: `getByRole('button', { name: … })`, `getByLabel('Nombre del producto')`, `getByLabel('SKU')`, `getByLabel('Cantidad actual')`, `getByLabel('Cantidad mínima')`, `getByRole('alert')`, `getByRole('status')`.
- Para una tarjeta usa `page.getByRole('article').filter({ hasText: sku })`.
- Evita `#id`, clases CSS y XPath. Úsalos solo si no existe rol ni etiqueta, y explica por qué en un comentario.
- No uses `waitForTimeout`; confía en las aserciones con reintento de `expect`.

## Casos que debe cubrir

Toda funcionalidad se prueba con **dos casos como mínimo**:

1. **Caso correcto:** el flujo feliz y su resultado visible (y persistente tras `page.reload()` si se guardan datos).
2. **Caso de error:** una entrada inválida o conflictiva (SKU duplicado, campo vacío, cantidad negativa, contraseña incorrecta) y el mensaje que ve el usuario en `getByRole('alert')`. Comprueba también que el dato incorrecto **no** quedó guardado.

## Antes de entregar

- Ejecuta `npx playwright test <archivo>` y `npm test`. Si no puedes ejecutarlas, dilo explícitamente; no afirmes que pasan.
- Comprueba que la prueba falla si rompes la funcionalidad a propósito y vuelve a pasar al revertir.
