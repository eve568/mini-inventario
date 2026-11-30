-- Incidente #17: impedir SKU que solo difieren por caracteres invisibles,
-- espacios Unicode o letras de ancho completo.
--
-- Se crea como NOT VALID: protege de inmediato todas las escrituras nuevas sin
-- revisar las filas existentes. Después de corregir las filas incorrectas (ver
-- supabase/diagnostics/20261130_sku_invisibles.sql) se ejecuta:
--   alter table public.products validate constraint products_sku_visible;

alter table public.products
  add constraint products_sku_visible check (
    -- Sin variantes de compatibilidad: NBSP, letras y dígitos de ancho completo, ligaduras.
    sku = pg_catalog.normalize(sku, 'NFKC')
    -- Sin caracteres de formato invisibles (categoría Unicode Cf más comunes).
    and sku !~ '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿]'
    -- Sin caracteres de control ni espacios repetidos.
    and sku !~ '[[:cntrl:]]'
    and pg_catalog.strpos(sku, '  ') = 0
  ) not valid;
