-- 1) SOLO LECTURA. Ejecutar con el MCP de Supabase en read_only antes de aplicar la migración.
--    Cuenta las filas que incumplirían products_sku_visible.
select count(*) as filas_incorrectas
from public.products
where not (
  sku = pg_catalog.normalize(sku, 'NFKC')
  and sku !~ '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿]'
  and sku !~ '[[:cntrl:]]'
  and pg_catalog.strpos(sku, '  ') = 0
);

-- 2) SOLO LECTURA. Detalle: SKU propuesto y si choca con otro producto del mismo usuario.
with propuesto as (
  select id, user_id, name, sku,
         btrim(regexp_replace(
           upper(regexp_replace(pg_catalog.normalize(sku, 'NFKC'),
             '[­؜᠎​-‏‪-‮⁠-⁤⁦-⁯﻿[:cntrl:]]', '', 'g')),
           '\s+', ' ', 'g')) as sku_nuevo
  from public.products
)
select p.id, p.name, encode(convert_to(p.sku, 'UTF8'), 'hex') as sku_hex, p.sku_nuevo,
       exists (
         select 1 from public.products o
         where o.user_id = p.user_id and o.id <> p.id and o.sku = p.sku_nuevo
       ) as choca_con_otro
from propuesto p
where p.sku <> p.sku_nuevo
order by p.user_id, p.sku_nuevo;

-- 3) PROPUESTA (requiere aprobación explícita; modifica datos):
--    a) Filas sin choque: normalizar el SKU.
--       update public.products p set sku = <sku_nuevo> where id in (...);
--    b) Filas que chocan con otro producto: NO se borran. Se renombran con sufijo
--       para que la persona usuaria decida si fusionarlas:
--       update public.products set sku = <sku_nuevo> || '-DUP-' || left(id::text, 4) where id in (...);
--    c) Luego: alter table public.products validate constraint products_sku_visible;
