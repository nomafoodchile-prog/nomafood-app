# Costos y márgenes de productos y recetas solo para roles internos

**Estado: ninguna de las dos migraciones está aplicada. Requiere autorización explícita de Naty.**

## Problema
`products` tiene RLS con lectura para todo usuario con sesión y permiso de SELECT sobre toda la tabla. Un mayorista, chofer, operario o picker podía leer `costo_envase`, `costo_mano_obra`, `costo_receta`, `costo_total` y `margen_bruto` consultando Supabase directo.

## Solución
- **Base:** `anon` y `authenticated` conservan la lectura de todas las columnas de `products` menos las de costo/margen. RLS, datos y permisos de escritura no cambian.
- **Código:** la ficha de Productos (única lectura con `select('*')`) pasa a `GET /api/central/productos?id=…`.

| Rol | Ficha de Productos | Costos |
|---|---|---|
| SuperAdmin, Administracion, Gerencia, EncargadoProduccion | Sí | Sí (los mismos que ya podían editarlos) |
| Armado | Sí | No (no aparece la pestaña) |
| Mayorista, Chofer, Operario, sin sesión | No (403) | No |

**Recetas (`0002`).** Cualquier usuario con sesión podía leer recetas, ingredientes, cantidades, pasos y los costos de las aprobadas. Ahora:

| Rol | Recetas | Costos de recetas |
|---|---|---|
| SuperAdmin, Administracion, Gerencia, EncargadoProduccion | Todas las versiones | Sí |
| Armado | Solo aprobadas | No |
| Operario | Lo que usa su tarea (sin cambios) | No |
| Mayorista, Chofer, otros roles, sin sesión | No | No |

La ficha de Recetas pasa a `GET /api/central/recetas`. EncargadoProduccion ahora también abre los borradores que ya podía crear y editar.

Descartado para `products`: regla de filas por rol (dejaría a operario sin los nombres de ingredientes) y tabla aparte (más cambios para el mismo resultado).

## Orden de aplicación
1. Respaldo. Antes de aplicar, revisar que ninguna vista entregue estos costos (debe salir vacío):
   ```sql
   select distinct c.relname from pg_depend d
   join pg_rewrite r on r.oid = d.objid join pg_class c on c.oid = r.ev_class
   join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
   where d.refobjid = 'public.products'::regclass and a.attname ~* '(cost|margen)';
   ```
2. Desplegar el **código** y comprobar que Productos abre. Funciona igual antes del SQL.
3. Recargar las pestañas abiertas de la Central (una pestaña con el código viejo abriría la ficha vacía: **no guardar ahí**).
4. Correr `0001_restringir_costos.sql` y después `0002_restringir_recetas.sql`. La segunda se detiene sola, sin cambiar nada, si encuentra una política de lectura desconocida. Antes de la segunda, confirmar que no haya trabajadores activos con otro rol (dejarían de ver recetas; debe salir vacío):
   ```sql
   select p.role, count(*) from public.operarios o join public.profiles p on p.id = o.profile_id
   where o.activo and p.role::text not in ('SuperAdmin','Administracion','Gerencia','EncargadoProduccion','Armado','Operario') group by 1;
   ```
5. Comprobar (todo debe dar `false`):
   ```sql
   select a.attrelid::regclass, r, a.attname, has_column_privilege(r, a.attrelid, a.attnum, 'select')
   from pg_attribute a, unnest(array['anon','authenticated']) r
   where a.attrelid in ('public.products'::regclass, 'public.receta_versiones'::regclass, 'public.receta_ingredientes'::regclass)
     and a.attnum > 0 and a.attname ~* '(cost|margen)';
   ```

**Reversa:** `9998_rollback_recetas.sql` (recetas) y `9999_rollback.sql` (productos), independientes. Si también se revierte el código, el SQL de reversa va primero.

## Al agregar columnas a `products`, `receta_versiones` o `receta_ingredientes`
Nacen cerradas para el navegador. Volver a correr la migración de esa tabla: abre las normales y deja cerradas las que contengan `cost` o `margen` en el nombre.

## Pruebas
```bash
PGLITE_DIR=<…/@electric-sql/pglite/dist> node supabase/test/costos-productos/pruebas.mjs
```
Base Postgres en memoria + app real, datos ficticios. No replica los permisos reales de producción: por eso los pasos 1 y 5.

## Pendiente, fuera de estas migraciones
1. **Cambio de rol propio (revisar primero).** `logistica-fase0.sql` y `rls-policies.sql` definen una política que deja a cada usuario actualizar su propia fila de `profiles`, sin limitar la columna `role`. Si está vigente en producción, alguien podría darse rol de Gerencia y saltarse este y los demás controles. Consulta de solo lectura:
   ```sql
   select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'profiles';
   select r, has_column_privilege(r, 'public.profiles', 'role', 'update') from unnest(array['anon','authenticated']) r;
   select tgname, pg_get_triggerdef(oid) from pg_trigger where tgrelid = 'public.profiles'::regclass and not tgisinternal;
   ```
2. **Precio de insumos.** En materias primas, `products.precio` es lo que cuesta el insumo (Recetas calcula con él) y lo sigue leyendo todo usuario con sesión. Operario y Armado, que ven cantidades, podrían recalcular el costo de una receta.
