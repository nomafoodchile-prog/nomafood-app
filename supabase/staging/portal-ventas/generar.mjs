// Genera los SQL del ensayo a partir de las migraciones REALES y la semilla ficticia.
// Uso: PGLITE_DIR=… node supabase/staging/portal-ventas/generar.mjs
import { writeFileSync } from 'node:fs'
import { sql, MIG, ID, semilla, semillaAgenda, semillaRecompra, crear } from '../../test/portal-ventas/entorno.mjs'
const aqui = f => new URL(f, import.meta.url), nucleo = sql('supabase/test/portal-ventas/nucleo.sql')
const base = nucleo.slice(nucleo.indexOf('create type app_role'))
const aviso = t => `-- GENERADO por generar.mjs. No editar a mano.\n-- ${t}\n`
const seguro = `do $$ begin if to_regclass('public.ensayo_ventas') is null then raise exception 'ALTO: este proyecto no es el de ensayo'; end if; end $$;\n`
writeFileSync(aqui('1-base.sql'), aviso('SOLO proyecto de ENSAYO, vacío. Se niega a correr si ya hay tablas de la Central.') + `begin;
do $$ begin if exists (select 1 from pg_tables where schemaname='public') then raise exception 'ALTO: este proyecto ya tiene tablas. Usa un proyecto nuevo y vacío, nunca producción'; end if; end $$;
create table public.ensayo_ventas (creado timestamptz not null default now());
${base}
insert into profiles values ('${ID(1)}','admin@prueba.local','Admin Prueba','SuperAdmin');
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' loop execute format('alter table public.%I enable row level security', t); end loop; end $$;
commit;\n`)
writeFileSync(aqui('2-rol.sql'), aviso('Correr sola: Postgres exige que el rol nuevo quede en su propia transacción.') + sql(`${MIG}0001_rol_vendedor.sql`))
writeFileSync(aqui('3-portal.sql'), aviso('Migraciones reales del portal.') + seguro + sql(`${MIG}0002_tablas.sql`) + '\n' + sql(`${MIG}0003_funciones.sql`))
writeFileSync(aqui('4-datos-ficticios.sql'), aviso('Personas, clientes y pedidos inventados.') + 'begin;\n' + seguro + semilla() + '\n' + semillaAgenda() + '\n' + semillaRecompra() + '\ncommit;\n')

writeFileSync(aqui('5-reinstalar.sql'), aviso('Vuelve el ENSAYO a cero para repetir el recorrido. BORRA todo lo del ensayo.') + seguro + sql(`${MIG}9999_rollback.sql`) + `
begin;
${seguro}do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' and tablename <> 'ensayo_ventas' loop execute format('truncate table public.%I cascade', t); end loop; end $$;
delete from auth.users where email like '%@prueba.local' and id::text not like '00000000-0000-4000-8000-%';
insert into profiles values ('${ID(1)}','admin@prueba.local','Admin Prueba','SuperAdmin');
commit;
` + sql(`${MIG}0002_tablas.sql`) + '\n' + sql(`${MIG}0003_funciones.sql`) + '\nbegin;\n' + semilla() + '\n' + semillaAgenda() + '\n' + semillaRecompra() + '\ncommit;\n')

// Pone al día un ensayo ya instalado, sin borrar nada (agrupación y ritmo de recompra).
const F = sql(`${MIG}0003_funciones.sql`), trozo = (ini, fin) => { const a = F.indexOf(ini), b = F.indexOf(fin, a); if (a < 0 || b < 0) throw new Error('No está: ' + ini); return F.slice(a, b + fin.length).replace(/^create /, 'create or replace ') }
writeFileSync(aqui('6-actualizar.sql'), aviso('Pone al día el ENSAYO ya instalado. No borra nada y se puede repetir.') + 'begin;\n' + seguro
  + [trozo('create view public.ven_ficha_v', ') dias) d;'), trozo('create view public.ven_compras_v', 'order by p.created_at);'), trozo('create function public.ven__condiciones(', '$$;'), trozo('create function public.ven_buscar(', 'end $$;'), trozo('create function public.ven_cliente(', 'end $$;')].join('\n') + semillaRecompra() + '\ncommit;\n')

// Comparador de SOLO LECTURA para producción: lo que el portal espera vs. lo que hay.
const db = await crear()
const cols = (await db.query(`select table_name t, column_name c, udt_name u from information_schema.columns where table_schema='public' and table_name not like 'ven\\_%' and table_name <> 'core_tenant' order by 1, ordinal_position`)).rows
writeFileSync(aqui('0-comparar-produccion.sql'), aviso('SOLO LECTURA. Se corre en PRODUCCIÓN: un único SELECT, no cambia nada y no muestra datos de clientes.') + `with esperado(t,c,u) as (values
${cols.map(x => `('${x.t}','${x.c}','${x.u}')`).join(',\n')}),
real as (select table_name::text t, column_name::text c, udt_name::text u, is_nullable, column_default from information_schema.columns where table_schema='public')
select 'falta la columna' as revision, e.t||'.'||e.c as detalle from esperado e left join real r using (t,c) where r.c is null
union all select 'tipo distinto', e.t||'.'||e.c||': se espera '||e.u||', hay '||r.u from esperado e join real r using (t,c) where r.u <> e.u
union all select 'obligatoria no prevista', r.t||'.'||r.c from real r left join esperado e using (t,c) where e.c is null and r.is_nullable='NO' and r.column_default is null
  and r.t in ('access_requests','access_request_events','mayorista_pedidos','mayorista_pedido_items','profiles')
union all select 'valor de estado no previsto', t.typname||': '||v.enumlabel from pg_enum v join pg_type t on t.oid=v.enumtypid where t.typname in ('estado_entrega','solicitud_estado','app_role')
  and v.enumlabel not in (${(await db.query(`select distinct enumlabel l from pg_enum`)).rows.map(x => `'${x.l}'`).join(',')})
union all select 'ya existe', tablename from pg_tables where schemaname='public' and (tablename like 'ven\\_%' or tablename='core_tenant')
union all select 'costos: permiso de columna', rolname||' puede leer products.'||c from (values ('anon'),('authenticated')) x(rolname) cross join (values ('costo_total'),('margen_bruto')) y(c)
  where exists (select 1 from real where t='products' and real.c=y.c) and has_column_privilege(rolname,'public.products',c,'select')
union all select 'costos: regla de filas', policyname||' para '||array_to_string(roles,',')||': '||coalesce(qual,'') from pg_policies where schemaname='public' and tablename='products' and cmd in ('SELECT','ALL')
union all select 'costos: protección por filas', case when relrowsecurity then 'activa' else 'INACTIVA' end from pg_class where oid='public.products'::regclass
order by 1,2;\n`)
console.log('Listo')
