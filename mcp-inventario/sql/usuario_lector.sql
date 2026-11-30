-- Ejecutar UNA vez en el SQL Editor de Supabase, con una contraseña propia.
-- La actividad usa public.productos; en este proyecto la tabla se llama public.products.
create role inventario_lector login password 'CAMBIA_ESTA_CLAVE';
grant usage on schema public to inventario_lector;
grant select on public.products to inventario_lector;
create policy lector_ve_productos on public.products
  for select to inventario_lector using (true);

-- Comprobación: debe devolver solo SELECT.
select privilege_type
from information_schema.role_table_grants
where grantee = 'inventario_lector' and table_name = 'products';
