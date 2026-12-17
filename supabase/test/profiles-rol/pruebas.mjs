// SOLO PRUEBA LOCAL: nadie puede cambiar su propio rol. Postgres real en memoria
// (PGlite), políticas como las vistas en producción y la migración REAL.
// Uso: PGLITE_DIR=<…/@electric-sql/pglite/dist> node supabase/test/profiles-rol/pruebas.mjs
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(process.env.PGLITE_DIR ? pathToFileURL(`${process.env.PGLITE_DIR}/index.js`).href : '@electric-sql/pglite')
const sql = f => readFileSync(new URL('../../migrations/profiles-rol/' + f, import.meta.url), 'utf8')
const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const SUPER = ID(1), GER = ID(2), MAY = ID(3), CHO = ID(4), OPE = ID(5)
let n = 0, mal = 0
const ok = (c, t, x) => { n++; if (!c) mal++; console.log(`${c ? 'OK   ' : 'FALLA'} ${t}${c ? '' : ' → ' + JSON.stringify(x)}`) }

const db = await PGlite.create()
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub','')::uuid $$;
  create table auth.users (id uuid primary key, email text);
  create type app_role as enum ('SuperAdmin','Gerencia','Administracion','EncargadoProduccion','Operario','Armado','Chofer','Mayorista');
  create table profiles (id uuid primary key, email text, full_name text, role app_role not null default 'Chofer', updated_at timestamptz default now());
  create function get_my_role() returns app_role language sql security definer stable as $$ select role from public.profiles where id = auth.uid() $$;
  create function is_admin() returns boolean language sql security definer stable as $$ select public.get_my_role() in ('SuperAdmin','Gerencia','Administracion') $$;
  create function is_super_admin() returns boolean language sql security definer stable as $$ select public.get_my_role() = 'SuperAdmin' $$;
  create function set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
  create trigger tr_profiles_upd before update on profiles for each row execute function set_updated_at();
  create function handle_new_user() returns trigger language plpgsql security definer as $$ begin insert into public.profiles (id,email) values (new.id,new.email) on conflict (id) do nothing; return new; end $$;
  create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
  alter table profiles enable row level security;
  create policy profiles_self on profiles for select using (id = auth.uid() or is_admin());
  create policy profiles_self_upd on profiles for update using (id = auth.uid() or is_super_admin());
  insert into profiles (id,full_name,role) values ('${SUPER}','Super','SuperAdmin'),('${GER}','Gerente','Gerencia'),('${MAY}','Mayorista','Mayorista'),('${CHO}','Chofer','Chofer'),('${OPE}','Operario','Operario');`)

const como = (rol, uid, q) => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: rol })])
  await tx.exec(`set local role ${rol}`); return (await tx.query(q)).rows
})
const yo = (uid, q) => como('authenticated', uid, q), srv = q => como('service_role', null, q)
const negado = p => p.then(() => false, e => e.code === '42501')
const rol = async uid => (await db.query(`select role from profiles where id = '${uid}'`)).rows[0]?.role
const ascender = uid => yo(uid, `update profiles set role = 'SuperAdmin' where id = '${uid}'`)

await ascender(MAY)
ok(await rol(MAY) === 'SuperAdmin', 'ANTES: un mayorista sí se podía hacer SuperAdmin (el problema existe)')
await db.exec(`update profiles set role = 'Mayorista' where id = '${MAY}'`)

const foto = async () => JSON.stringify((await db.query('select * from profiles order by id')).rows), antes = await foto()
await db.exec(sql('0001_bloquear_cambio_de_rol.sql')); await db.exec(sql('0001_bloquear_cambio_de_rol.sql'))
ok(await foto() === antes, 'Se puede correr dos veces y no cambia ningún usuario')
for (const [uid, t] of [[MAY, 'Mayorista'], [CHO, 'Chofer'], [OPE, 'Operario'], [GER, 'Gerencia'], [SUPER, 'SuperAdmin']]) {
  const r = [await negado(ascender(uid)), await negado(yo(uid, `update profiles set full_name = 'x' where id = '${uid}'`)), await negado(yo(uid, `insert into profiles (id,role) values ('${ID(80)}','SuperAdmin')`)),
    await negado(yo(uid, `insert into profiles (id,role) values ('${uid}','SuperAdmin') on conflict (id) do update set role = excluded.role`)), await negado(yo(uid, `delete from profiles where id = '${uid}'`)), await rol(uid) === t]
  ok(r.every(Boolean), `${t}: no cambia su rol, ni crea, reemplaza o borra perfiles desde el navegador`, r)
}
ok(await negado(como('anon', null, `update profiles set role = 'SuperAdmin'`)), 'Sin sesión: no escribe')
ok((await yo(MAY, 'select * from profiles')).length === 1 && (await yo(GER, 'select * from profiles')).length === 5, 'La lectura sigue igual: cada uno ve lo suyo y Gerencia ve a todos')

await srv(`insert into profiles (id,full_name,role) values ('${ID(10)}','Chofer nuevo','Chofer') on conflict (id) do update set role = excluded.role`)
await srv(`insert into profiles (id,full_name,role) values ('${OPE}','Pasa a picker','Armado') on conflict (id) do update set role = excluded.role, full_name = excluded.full_name`)
await srv(`update profiles set full_name = 'Nombre corregido' where id = '${CHO}'`)
ok(await rol(ID(10)) === 'Chofer' && await rol(OPE) === 'Armado', 'El servidor sigue creando usuarios, asignando roles y corrigiendo nombres')
await db.exec(`insert into auth.users values ('${ID(11)}','nuevo@prueba.local')`)
ok(await rol(ID(11)) === 'Chofer', 'El registro automático de usuarios nuevos sigue funcionando')

await db.exec('grant update on profiles to authenticated'); await ascender(MAY)
ok(await rol(MAY) === 'Mayorista', 'Aunque un permiso futuro se reabra por error, la segunda barrera lo frena')
await db.exec(sql('9999_rollback.sql')); await ascender(MAY)
ok(await rol(MAY) === 'SuperAdmin', 'La reversa deja todo como estaba (reabre el riesgo)')
console.log(`\n${n - mal}/${n} correctas`); process.exit(mal ? 1 : 0)
