# Nadie puede cambiar su propio rol

**Estado: REEMPLAZADA, no aplicar.** El riesgo se cerró en producción el 2026-12-16 con `supabase/migrations/seguridad-roles/` (rama `feature/portal-ventas`), según informó esa sesión. Se conserva como referencia y por sus pruebas.

## Problema (confirmado en producción el 2026-12-16, solo lectura)
La política `profiles_self_upd` deja que cada usuario modifique su propia fila de `profiles`, y `authenticated` tiene permiso de escritura sobre `role`. Cualquier usuario con sesión puede darse un rol interno. No se comprobó si alguien lo hizo.

## Solución
El navegador solo lee `profiles`. Se quita el permiso de escritura y además la política. Crear y editar usuarios no cambia: la app siempre lo hace desde el servidor. **No requiere desplegar código.**

## Aplicación
1. **Antes (solo lectura):** revisar con Naty quién tiene rol interno. La migración no corrige roles ya alterados.
   ```sql
   select p.role, p.full_name, p.email, p.created_at, p.updated_at from public.profiles p
   where p.role::text not in ('Mayorista','Chofer','Operario') order by p.role, p.updated_at desc;
   ```
   Cualquier cuenta que Naty no reconozca se trata aparte, antes de seguir.
2. **Antes (solo lectura):** otras vías para escribir el rol. Ninguna función llamable por usuarios debe cambiar `role`, y `handle_new_user` no debe tomarlo de `raw_user_meta_data`.
   ```sql
   select p.proname, p.prosecdef, has_function_privilege('authenticated', p.oid, 'execute') as la_puede_llamar, pg_get_functiondef(p.oid)
   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosrc ~* '(update|insert\s+into)\s+(public\.)?profiles';
   ```
3. Correr `0001_bloquear_cambio_de_rol.sql`. Si algo queda abierto, se cancela sola.
4. Comprobar (todo `false`):
   ```sql
   select r, has_any_column_privilege(r, 'public.profiles', 'update') upd, has_any_column_privilege(r, 'public.profiles', 'insert') ins
   from unnest(array['anon','authenticated']) r;
   ```
5. Probar en la Central: entrar, y editar el nombre de un chofer u operario.

**Reversa:** `9999_rollback.sql`. Reabre el riesgo; solo como último recurso.

## Pruebas
```bash
PGLITE_DIR=<…/@electric-sql/pglite/dist> node supabase/test/profiles-rol/pruebas.mjs
```
Postgres en memoria con las políticas vistas en producción; `handle_new_user` es una versión del repositorio, no la de producción (por eso el paso 2).
