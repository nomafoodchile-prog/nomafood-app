# Runbook — BD de prueba aislada (Brotes CRM, Bloque A)

Objetivo: levantar una base de datos **aislada** (local, desechable, con datos
**ficticios**) para verificar end-to-end el candado del portal del socio y el
motor 70/30, **sin tocar producción ni copiar PII real**.

## Qué valida esta BD de prueba
- El rol `SocioBrotes` accede a `/api/portal/brotes/*` y **cualquier otro rol
  recibe 403** (candado forzado en el servidor).
- El motor 70/30 sobre datos reales de tablas reproduce el caso canónico
  (ventas 3.000.000 → socio 360.000).
- Las deducciones con estado producen liquidación **completa** o **provisional**.

## Requisito y BLOQUEO ACTUAL
La forma reproducible de levantar esto es la **Supabase CLI**, que arranca una
pila local (Postgres + GoTrue + PostgREST) **dentro de Docker**.

> ⛔ **Bloqueo en este entorno:** la sesión que construyó el MVP **no tiene
> Docker ni la Supabase CLI disponibles**, por lo que **no pudo ejecutar** este
> runbook ni crear sesiones de autenticación reales (GoTrue). Por eso la
> verificación de autorización automatizada se hace con pruebas de función pura
> (`lib/brotes/guard.test.ts`, que SÍ corren hoy) y la verificación con sesión
> real queda documentada aquí para ejecutarse donde haya Docker.

## Pasos (en una máquina con Docker + Supabase CLI)

```bash
# 1. Instalar la CLI (si falta)
brew install supabase/tap/supabase

# 2. Desde la raíz del worktree, arrancar la pila local aislada
supabase start

# 3. Tomar la connection string local que imprime 'supabase start'
#    (algo como postgresql://postgres:postgres@127.0.0.1:54322/postgres)
export DB_URL='postgresql://postgres:postgres@127.0.0.1:54322/postgres'

# 4. Aplicar, EN ORDEN: stub de tablas núcleo → migraciones crm_* → seed ficticio
psql "$DB_URL" -f supabase/test/01_core_stub.sql
psql "$DB_URL" -f supabase/migrations/0003_brotes_crm_rol_socio.sql
psql "$DB_URL" -f supabase/migrations/0004_brotes_crm_tablas.sql
psql "$DB_URL" -f supabase/migrations/0005_brotes_crm_deducciones.sql
psql "$DB_URL" -f supabase/migrations/0006_brotes_crm_contactos.sql
psql "$DB_URL" -f supabase/migrations/0007_brotes_crm_atribucion_ext.sql
psql "$DB_URL" -f supabase/migrations/0008_brotes_crm_campanas_contenido.sql
psql "$DB_URL" -f supabase/test/02_seed_prueba.sql
```

Nota: `0003` ejecuta `ALTER TYPE ... ADD VALUE 'SocioBrotes'`. Si el enum de rol
no existe en la BD de prueba (porque el stub no lo crea), basta con que
`profiles.role` sea `text` (como en el stub), y ese paso puede omitirse.

## Crear un usuario SocioBrotes real (sesión de GoTrue) para probar el 403

```bash
# Crear usuario de prueba vía Auth admin (service_role key que imprime supabase start)
export SB_URL='http://127.0.0.1:54321'
export SERVICE_ROLE='...'   # de 'supabase start'

curl -s "$SB_URL/auth/v1/admin/users" \
  -H "apikey: $SERVICE_ROLE" -H "Authorization: Bearer $SERVICE_ROLE" \
  -H 'Content-Type: application/json' \
  --data '{"email":"socio.prueba@example.test","password":"Prueba.1234","email_confirm":true}'

# Tomar el id del usuario creado y fijar su rol en profiles:
psql "$DB_URL" -c "insert into public.profiles(id, role) values ('<USER_ID>','SocioBrotes')
  on conflict (id) do update set role='SocioBrotes';"
```

Luego, con la app apuntando a la BD de prueba (`.env.local` con la URL/keys
locales), iniciar sesión en `/brotes/login` con ese usuario y comprobar:

| Prueba | Esperado |
|---|---|
| `GET /api/portal/brotes/resumen` con sesión SocioBrotes | 200 + agregados |
| Mismo endpoint sin sesión | 403 |
| Mismo endpoint con un usuario rol `Gerencia` | 403 |
| Navegar a la Central con el usuario SocioBrotes | redirige a `/brotes` |
| Respuesta JSON del socio | **nunca** trae costo por producto, recetas ni finanzas |

## Limpieza
```bash
supabase stop            # detiene la pila
supabase db reset        # (opcional) borra y recrea la BD local
```
La BD de prueba es efímera y aislada: no comparte datos con producción.
