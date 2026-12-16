# Migraciones del Portal de Ventas

**Estado: NO aplicadas.** Solo se probaron en un Postgres local en memoria. No correr en producción sin autorización de la dueña.

## Orden
1. Respaldo de la base.
2. `0001_rol_vendedor.sql`, sola. Agrega `Vendedor` al enum `app_role`; Postgres no permite usar el valor en la misma transacción.
3. `0002_tablas.sql`: tablas `ven_*`, empresa, categorías y bucket privado `ven-evidencias`.
4. `0003_funciones.sql`: reglas, permisos y funciones.
5. Desplegar la app. El cron `/api/cron/ventas` exige `CRON_SECRET`; si falta, responde error y no corre.

Primero en un Supabase de **staging** con la misma estructura que producción: el repo no garantiza el esquema vivo.

## Reversa
`9999_rollback.sql` borra las tablas y funciones `ven_*`, **con las visitas y cotizaciones registradas**: exportarlas antes. No toca clientes, productos ni pedidos. Quedan a propósito: el valor `Vendedor` del enum (Postgres no permite quitarlo), `core_tenant` (compartida con Brotes Asian Street) y las fotos del bucket.

## Pruebas
```bash
PGLITE_DIR=<…/@electric-sql/pglite/dist> node --test supabase/test/portal-ventas/pruebas.mjs   # 26, base y permisos
node --test supabase/test/portal-ventas/reglas.mjs                                            # 4, buscador y RUT
PGLITE_DIR=… PUPPETEER=… CHROME=… node supabase/test/portal-ventas/recorrido.mjs               # 60 comprobaciones en navegador
```
El recorrido necesita `next build` con un `.env.local` que apunte a `http://localhost:54399`. Nunca usar ahí claves reales. `servidor.mjs` y `nucleo.sql` son solo para prueba.
