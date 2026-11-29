# Bitácora – Día 5: Pruebas e integración

## 1. Objetivo
Automatizar los principales flujos del Mini Inventario mediante Playwright.

## 2. Entorno
- Rama: dia-05-pruebas
- Node.js: v24.22.3
- Framework: Playwright Test
- Navegador: Chromium

## 3. Pruebas automatizadas
Se ejecutaron cuatro pruebas de interfaz utilizando datos simulados mediante interceptación de módulos:

1. Inicio de sesión con usuario de prueba.
2. Rechazo de contraseña incorrecta.
3. Alta de un producto.
4. Identificación de productos con existencias inferiores al mínimo.

Resultado final: 4 pruebas aprobadas.

Nota: estas pruebas utilizan datos simulados. No representan una validación de autenticación ni persistencia real en Supabase.

## 4. Incidencia encontrada y corrección
Al probar el filtro de existencias bajas, Playwright no podía hacer clic directamente en el checkbox porque el elemento visual `span.switch` interceptaba los eventos del puntero.

Se corrigió la interacción automatizada haciendo clic en la etiqueta visible:

`label.filter-control`

Después de la corrección, las cuatro pruebas pasaron.

## 5. Error en la asistencia de IA
La primera estrategia sugerida fue utilizar `locator.check()` sobre el checkbox. La evidencia de Playwright mostró que el interruptor visual bloqueaba el clic.

Se revisó el registro de ejecución y se cambió la interacción para hacer clic en la etiqueta visible. La prueba pasó después de este ajuste.

## 6. Prueba de regresión
Se modificó temporalmente la condición:

`product.quantity < product.minimum_quantity`

por:

`product.quantity > product.minimum_quantity`

Resultado:
- Tres pruebas aprobadas.
- La prueba de existencias bajas falló.
- Playwright detectó que no aparecía la etiqueta "Existencias bajas".

La condición original se restauró automáticamente y se volvió a ejecutar la suite.

Resultado después de restaurar: 4 pruebas aprobadas.

## 7. Comandos y decisiones
- Se ejecutó `npx playwright test` para verificar los cuatro escenarios.
- Se utilizó `node --check` para comprobar la sintaxis de los archivos JavaScript.
- Se corrigió la configuración de URLs de Playwright para utilizar direcciones URL normales y no enlaces con formato Markdown.
- No se realizó commit ni push.

## 8. Limitaciones y actividades pendientes
- No se configuró un archivo `.env`.
- No se proporcionaron credenciales reales de Supabase.
- No se validó el inicio de sesión contra un proyecto real de Supabase.
- No se verificó la persistencia de productos en una base de datos real.
- Quedan pendientes la exploración manual con Supabase y las capturas originales de escritorio (1280x800) y móvil (390x844).

## 9. Conclusión
Se implementaron y ejecutaron cuatro pruebas automatizadas de interfaz. También se comprobó que la prueba de existencias bajas detecta una regresión y que la suite vuelve a pasar al restaurar la lógica correcta.

La validación completa solicitada para Supabase y las evidencias visuales queda pendiente hasta disponer de credenciales reales.
