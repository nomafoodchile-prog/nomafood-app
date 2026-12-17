# Costos y márgenes de `products` solo para roles internos

**Estado: NO aplicada. Requiere autorización explícita de Naty.**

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

Descartado: regla de filas por rol (dejaría a operario sin los nombres de ingredientes) y tabla aparte (más cambios para el mismo resultado).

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
4. Correr `0001_restringir_costos.sql`.
5. Comprobar (todo debe dar `false`):
   ```sql
   select r, a.attname, has_column_privilege(r, 'public.products', a.attname, 'select')
   from pg_attribute a, unnest(array['anon','authenticated']) r
   where a.attrelid = 'public.products'::regclass and a.attnum > 0 and a.attname ~* '(cost|margen)';
   ```

**Reversa:** `9999_rollback.sql`. Si también se revierte el código, el SQL de reversa va primero.

## Al agregar columnas a `products`
Nacen cerradas para el navegador. Volver a correr `0001_restringir_costos.sql`: abre las normales y deja cerradas las que contengan `cost` o `margen` en el nombre.

## Pruebas
```bash
PGLITE_DIR=<…/@electric-sql/pglite/dist> node supabase/test/costos-productos/pruebas.mjs
```
Base Postgres en memoria + app real, datos ficticios. No replica los permisos reales de producción: por eso los pasos 1 y 5.

## Pendiente, fuera de esta migración
`receta_versiones` (recetas aprobadas) y `receta_ingredientes` también guardan costos y, según `supabase/portal-operario-oc.sql`, las puede leer todo usuario con sesión. Falta confirmarlo en producción y cerrarlo aparte.
