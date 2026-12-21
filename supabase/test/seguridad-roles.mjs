// PGLITE_DIR=… node --test supabase/test/seguridad-roles.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { crear, sembrar, ID, sql } from './portal-ventas/entorno.mjs'
const D = 'supabase/migrations/seguridad-roles/'
const db = await crear(); await sembrar(db)
// Misma forma que producción el 2026-12-16
await db.exec(`alter table profiles enable row level security; grant select, insert, update, delete on profiles to anon, authenticated, service_role;
create policy self on profiles for select using (id = auth.uid()); create policy self_upd on profiles for update using (id = auth.uid());`)
const como = async (rol, id, q) => { await db.exec(`begin; set local role ${rol}; select set_config('request.jwt.claims','{"sub":"${id}"}',true)`); try { const r = await db.query(q); await db.exec('commit'); return r } catch (e) { await db.exec('rollback'); throw e } }
const rol = async n => (await db.query(`select role::text r from profiles where id='${ID(n)}'`)).rows[0].r
const subir = r => como('authenticated', ID(2), `update profiles set role='${r}' where id='${ID(2)}'`)
test('antes: cualquiera se sube el rol (reproduce el problema)', async () => { const r = await rol(2); await subir('SuperAdmin'); assert.equal(await rol(2), 'SuperAdmin'); await db.query(`update profiles set role='${r}' where id='${ID(2)}'`) })
test('después: bloqueado; leer el perfil propio y el servidor siguen igual', async () => {
  const r = await rol(2); await db.exec(sql(D + '0001_cerrar_cambio_de_rol.sql'))
  await assert.rejects(subir('SuperAdmin'), /permission denied/); assert.equal(await rol(2), r)
  await assert.rejects(como('authenticated', ID(2), `insert into profiles(id,role) values (gen_random_uuid(),'SuperAdmin')`), /permission denied/)
  assert.equal((await como('authenticated', ID(2), 'select id from profiles')).rows.length, 1)
  await como('service_role', ID(1), `update profiles set role='Gerencia' where id='${ID(3)}'`); assert.equal(await rol(3), 'Gerencia')
})
test('un usuario nuevo se sigue creando con su perfil', async () => {
  await db.exec(`create or replace function nuevo() returns trigger language plpgsql security definer as $$ begin insert into public.profiles(id,email,full_name,role) values (new.id,new.email,new.email,'Chofer'); return new; end $$;
  create table if not exists auth.users(id uuid, email text); create trigger t after insert on auth.users for each row execute function nuevo(); grant insert on auth.users to service_role; grant usage on schema auth to service_role`)
  await como('service_role', ID(1), `insert into auth.users(id,email) values ('${ID(900)}','n@prueba.local')`); assert.equal(await rol(900), 'Chofer')
})
test('la reversa restaura los permisos', async () => { await db.exec(sql(D + '9999_rollback.sql')); await subir('Gerencia'); assert.equal(await rol(2), 'Gerencia') })
