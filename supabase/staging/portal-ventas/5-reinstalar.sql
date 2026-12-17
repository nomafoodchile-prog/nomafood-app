-- GENERADO por generar.mjs. No editar a mano.
-- Vuelve el ENSAYO a cero para repetir el recorrido. BORRA todo lo del ensayo.
do $$ begin if to_regclass('public.ensayo_ventas') is null then raise exception 'ALTO: este proyecto no es el de ensayo'; end if; end $$;
-- PORTAL DE VENTAS · REVERSA. Quita solo objetos ven_*. No toca tablas previas.
-- ⚠️ Borra la historia comercial registrada: exportar ven_* antes de correrla.
-- core_tenant NO se borra (la comparte la fundación de Brotes Asian Street).
-- El bucket ven-evidencias se vacía y elimina a mano desde Supabase Storage.
begin;
do $$ declare r record; x text; fs text[]; begin
  select array_agg(p.oid::regprocedure::text) into fs from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'ven\_%' and p.proname not like 'ven\_norm%';
  foreach x in array coalesce(fs,'{}') loop execute 'drop function if exists '||x||' cascade'; end loop;
  execute 'drop view if exists public.ven_compras_v, public.ven_ficha_v cascade';
  for r in select tablename t from pg_tables where schemaname='public' and tablename like 'ven\_%' loop
    execute format('drop table if exists public.%I cascade', r.t); end loop;
end $$;
drop function if exists public.ven_norm(text), public.ven_norm_rut(text), public.ven_norm_fono(text);
commit;

begin;
do $$ begin if to_regclass('public.ensayo_ventas') is null then raise exception 'ALTO: este proyecto no es el de ensayo'; end if; end $$;
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' and tablename <> 'ensayo_ventas' loop execute format('truncate table public.%I cascade', t); end loop; end $$;
delete from auth.users where email like '%@prueba.local' and id::text not like '00000000-0000-4000-8000-%';
insert into profiles values ('00000000-0000-4000-8000-000000000001','admin@prueba.local','Admin Prueba','SuperAdmin');
commit;
-- ════════════════════════════════════════════════════════════════════
--  PORTAL DE VENTAS · 0002 — Tablas (NO APLICADA A PRODUCCIÓN)
--  100% ADITIVA: no altera ninguna tabla existente. Reversa: 9999_rollback.sql
--
--  Fuente de verdad (no se duplica):
--   · cliente aprobado → mayoristas      · aprobación → access_requests
--   · catálogo/stock   → products        · pedidos    → mayorista_pedidos
--   · despacho         → estado_entrega / incidencias / historial
--  ven_* guarda SOLO lo comercial que hoy no existe en ninguna parte.
--
--  Aislamiento: toda fila lleva tenant_id y las FK son compuestas
--  (tenant_id, id): la base rechaza mezclar datos de dos empresas.
-- ════════════════════════════════════════════════════════════════════
begin;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Misma definición que feature/brotes-street-foundation (0001_core_foundation):
-- la empresa del SaaS es UNA sola tabla, se integre primero la rama que sea.
create table if not exists public.core_tenant (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  nombre       text not null,
  config       jsonb not null default '{}'::jsonb,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Normaliza texto para buscar: sin acentos, minúsculas.
create or replace function public.ven_norm(t text) returns text
language sql immutable parallel safe as $$
  select trim(regexp_replace(translate(lower(coalesce(t,'')),
    'áéíóúüñàèìòùâêîôûäëïö','aeiouunaeiouaeiouaeio'), '\s+', ' ', 'g'))
$$;
create or replace function public.ven_norm_rut(t text) returns text
language sql immutable parallel safe as $$
  select nullif(upper(regexp_replace(coalesce(t,''), '[^0-9kK]', '', 'g')), '')
$$;
-- Últimos 9 dígitos: iguala +56 9 1234 5678 con 912345678.
create or replace function public.ven_norm_fono(t text) returns text
language sql immutable parallel safe as $$
  select case when length(regexp_replace(coalesce(t,''),'\D','','g')) >= 8
    then right(regexp_replace(t,'\D','','g'), 9) end
$$;

create table public.ven_config (
  tenant_id uuid primary key references public.core_tenant(id),
  marca text not null unique,                 -- products.marca / mayoristas.marca de la empresa
  dias_seguimiento int not null default 10 check (dias_seguimiento > 0),
  dias_riesgo int not null default 20,
  dias_inactivo int not null default 30,
  plazo_visita_2 int not null default 7 check (plazo_visita_2 > 0),
  plazo_visita_3 int not null default 7 check (plazo_visita_3 > 0),
  plazo_muestras int not null default 5 check (plazo_muestras > 0),
  plazo_cotizacion int not null default 3 check (plazo_cotizacion > 0),
  dias_sin_actividad int not null default 14 check (dias_sin_actividad > 0),
  descuento_max_pct numeric not null default 0 check (descuento_max_pct between 0 and 100),
  ubicacion_habilitada boolean not null default true,
  updated_at timestamptz not null default now(),
  check (dias_seguimiento < dias_riesgo and dias_riesgo < dias_inactivo)
);

create table public.ven_miembros (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.core_tenant(id),
  profile_id uuid not null unique references public.profiles(id), -- una empresa por usuario
  nombre text not null, telefono text,
  rol text not null check (rol in ('vendedor','supervisor','gerente','admin')),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

create table public.ven_zonas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.core_tenant(id),
  nombre text not null,
  regiones text[] not null default '{}',      -- normalizadas
  comunas  text[] not null default '{}',      -- normalizadas; vacío = toda la región
  activo boolean not null default true,
  unique (tenant_id, id), unique (tenant_id, nombre),
  check (cardinality(regiones) > 0)
);
create table public.ven_zona_miembros (
  tenant_id uuid not null, zona_id uuid not null, miembro_id uuid not null,
  primary key (zona_id, miembro_id),
  foreign key (tenant_id, zona_id) references public.ven_zonas(tenant_id, id) on delete cascade,
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id) on delete cascade
);

create table public.ven_categorias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.core_tenant(id),
  nombre text not null, orden int not null default 0,
  activo boolean not null default true,
  frecuencia_dias int check (frecuencia_dias > 0),
  unique (tenant_id, id), unique (tenant_id, nombre)
);
create table public.ven_categoria_productos (
  tenant_id uuid not null, categoria_id uuid not null,
  producto_id uuid not null references public.products(id) on delete cascade,
  primary key (categoria_id, producto_id),
  foreign key (tenant_id, categoria_id) references public.ven_categorias(tenant_id, id) on delete cascade
);

-- Ficha COMERCIAL. Una fila = un establecimiento (sucursal).
create table public.ven_clientes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.core_tenant(id),
  mayorista_id uuid unique references public.mayoristas(id),
  request_id uuid unique references public.access_requests(id) on delete set null,
  matriz_id uuid,
  nombre_comercial text not null check (length(trim(nombre_comercial)) > 1),
  sucursal text, razon_social text, rut text,
  categoria_id uuid, categoria2_id uuid, etiquetas text[] not null default '{}',
  contacto_nombre text, contacto_cargo text, telefono text, whatsapp text, email text,
  direccion text, region text not null, comuna text not null,
  horario_atencion text, horario_visita text, productos_interes text, observaciones text,
  vendedor_id uuid, zona_id uuid not null,
  oportunidad text not null default 'prospecto' check (oportunidad in
    ('prospecto','contactado','primera_visita','segunda_visita_pendiente','tercera_visita_pendiente',
     'interesado','muestras_entregadas','cotizacion_enviada','en_negociacion','descartada')),
  motivo_perdida text check (motivo_perdida in ('precio','falta_interes','proveedor_actual',
    'producto_no_adecuado','condiciones','sin_respuesta','negocio_cerrado','otro')),
  motivo_detalle text,
  potencial text not null default 'pendiente' check (potencial in ('alto','medio','bajo','pendiente')),
  frecuencia_dias int check (frecuencia_dias > 0),
  idem_key uuid, created_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  busqueda text generated always as (public.ven_norm(
    coalesce(nombre_comercial,'')||' '||coalesce(sucursal,'')||' '||coalesce(razon_social,'')||' '||
    coalesce(rut,'')||' '||coalesce(contacto_nombre,'')||' '||coalesce(telefono,'')||' '||
    coalesce(direccion,'')||' '||coalesce(comuna,'')||' '||coalesce(region,''))) stored,
  check (oportunidad <> 'descartada' or motivo_perdida is not null),
  unique (tenant_id, id), unique (tenant_id, idem_key),
  foreign key (tenant_id, matriz_id) references public.ven_clientes(tenant_id, id),
  foreign key (tenant_id, vendedor_id) references public.ven_miembros(tenant_id, id),
  foreign key (tenant_id, zona_id) references public.ven_zonas(tenant_id, id),
  foreign key (tenant_id, categoria_id) references public.ven_categorias(tenant_id, id),
  foreign key (tenant_id, categoria2_id) references public.ven_categorias(tenant_id, id)
);
create index idx_ven_cli_cartera on public.ven_clientes(tenant_id, vendedor_id, zona_id);
create index idx_ven_cli_rut  on public.ven_clientes(tenant_id, public.ven_norm_rut(rut));
create index idx_ven_cli_fono on public.ven_clientes(tenant_id, public.ven_norm_fono(telefono));

-- Reemplazos y accesos excepcionales, siempre con vigencia.
create table public.ven_asignaciones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, cliente_id uuid not null, miembro_id uuid not null,
  desde date not null default (now() at time zone 'America/Santiago')::date, hasta date not null,
  motivo text not null, created_by uuid, created_at timestamptz not null default now(),
  check (hasta >= desde),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id) on delete cascade,
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id) on delete cascade
);
create index idx_ven_asig on public.ven_asignaciones(miembro_id, cliente_id);

-- Agenda única: visitas, llamadas, seguimientos y reuniones.
create table public.ven_actividades (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, cliente_id uuid not null, miembro_id uuid not null,
  tipo text not null check (tipo in ('visita_1','visita_2','visita_3','fidelizacion','recuperacion',
    'llamada','whatsapp','correo','seguimiento','muestras','reunion')),
  estado text not null default 'programada' check (estado in ('programada','en_curso','realizada','cancelada')),
  programada_para timestamptz not null, duracion_min int not null default 30 check (duracion_min between 5 and 600),
  nota text, espontanea boolean not null default false, automatica boolean not null default false,
  origen_id uuid references public.ven_actividades(id),
  reprogramaciones int not null default 0, motivo_cancelacion text,
  iniciada_at timestamptz, iniciada_dispositivo_at timestamptz, finalizada_at timestamptz,
  lat numeric, lng numeric, precision_m numeric,
  ofrecidos text[] not null default '{}', interes text[] not null default '{}', muestras text[] not null default '{}',
  objeciones text, observaciones text,
  resultado text check (resultado in ('interesado','muestras_entregadas','solicita_cotizacion','en_negociacion',
    'acuerdo_compra','pide_volver','sin_contacto','no_interesado','realizado')),
  idem_key uuid, created_at timestamptz not null default now(),
  check (estado <> 'cancelada' or motivo_cancelacion is not null),
  check (estado <> 'realizada' or (resultado is not null and finalizada_at is not null)),
  unique (tenant_id, id), unique (tenant_id, idem_key),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id),
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id)
);
create index idx_ven_act_agenda on public.ven_actividades(tenant_id, miembro_id, programada_para);
create index idx_ven_act_cliente on public.ven_actividades(cliente_id, programada_para desc);

create table public.ven_evidencias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, actividad_id uuid not null, cliente_id uuid not null, miembro_id uuid not null,
  path text not null unique, sha256 text not null, mime text not null, bytes int not null,
  metodo text not null check (metodo in ('camara_app','camara_sistema')),
  capturada_at timestamptz, recibida_at timestamptz not null default now(),
  lat numeric, lng numeric,
  unique (tenant_id, sha256),                 -- la misma foto no valida dos visitas
  foreign key (tenant_id, actividad_id) references public.ven_actividades(tenant_id, id),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id),
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id)
);
create index idx_ven_evi_act on public.ven_evidencias(actividad_id);

create table public.ven_cotizaciones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, cliente_id uuid not null, miembro_id uuid not null,
  numero bigint generated always as identity,
  estado text not null check (estado in ('pendiente_aprobacion','enviada','aceptada','rechazada')),
  items jsonb not null, neto numeric not null, iva numeric not null, total numeric not null,
  descuento_extra_pct numeric not null default 0 check (descuento_extra_pct between 0 and 100),
  observaciones text, resuelta_por uuid, resuelta_at timestamptz,
  idem_key uuid not null, created_at timestamptz not null default now(),
  unique (tenant_id, idem_key),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id),
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id)
);
create index idx_ven_cot on public.ven_cotizaciones(cliente_id, created_at desc);

-- Quién tomó el pedido. El pedido vive en mayorista_pedidos.
create table public.ven_pedidos (
  tenant_id uuid not null, idem_key uuid not null,
  cliente_id uuid not null, miembro_id uuid not null,
  pedido_id uuid unique references public.mayorista_pedidos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, idem_key),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id),
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id)
);

create table public.ven_alertas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, cliente_id uuid not null,
  tipo text not null, clave text not null,
  prioridad int not null check (prioridad between 1 and 4),  -- 1 = más urgente
  titulo text not null, detalle text, ref_id uuid,
  estado text not null default 'abierta' check (estado in ('abierta','resuelta','cerrada','cerrada_auto')),
  pospuesta_hasta timestamptz, resultado text, resuelta_por uuid, resuelta_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, clave),
  foreign key (tenant_id, cliente_id) references public.ven_clientes(tenant_id, id) on delete cascade
);
create index idx_ven_alertas on public.ven_alertas(tenant_id, estado, prioridad);

create table public.ven_metas (
  tenant_id uuid not null, miembro_id uuid not null,
  periodo date not null check (extract(day from periodo) = 1),
  tipo text not null check (tipo in ('visitas','clientes_nuevos','convertidos','recuperados','ventas')),
  objetivo numeric not null check (objetivo > 0),
  primary key (miembro_id, periodo, tipo),
  foreign key (tenant_id, miembro_id) references public.ven_miembros(tenant_id, id) on delete cascade
);

create table public.ven_auditoria (
  id bigint generated always as identity primary key,
  tenant_id uuid not null, miembro_id uuid, accion text not null,
  entidad text, entidad_id uuid, datos jsonb, created_at timestamptz not null default now()
);
create index idx_ven_aud on public.ven_auditoria(tenant_id, created_at desc);

-- ── Cierre total: RLS sin políticas + sin privilegios para el navegador.
--    Solo se entra por las funciones de 0003, que validan identidad.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' and tablename like 'ven\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;
alter table public.core_tenant enable row level security;
revoke all on public.core_tenant from public, anon, authenticated;

-- ── Datos de arranque de Brotes Asiáticos (configuración real, sin clientes) ──
insert into public.core_tenant (slug, nombre) values ('alma-libre-group','Alma Libre Group SpA') on conflict (slug) do nothing;
insert into public.ven_config (tenant_id, marca)
  select id, 'Brotes Asiáticos' from public.core_tenant where slug='alma-libre-group';
insert into public.ven_categorias (tenant_id, nombre, orden)
  select t.id, c.n, c.o from public.core_tenant t cross join unnest(array[
    'Cafeterías','Restaurantes','Restaurantes asiáticos','Locales de comida rápida','Minimarkets','Supermercados',
    'Almacenes','Casinos de alimentación','Cafeterías universitarias','Universidades e instituciones educacionales',
    'Hoteles','Distribuidoras','Tiendas de productos congelados','Tiendas veganas y vegetarianas',
    'Empresas de catering','Dark kitchens','Servicios de alimentación corporativa','Otros'])
    with ordinality as c(n,o) where t.slug='alma-libre-group';
-- Quienes ya administran la Central administran también Ventas.
insert into public.ven_miembros (tenant_id, profile_id, nombre, rol)
  select t.id, p.id, coalesce(nullif(p.full_name,''), p.email, 'Administración'),
         case when p.role::text='Gerencia' then 'gerente' else 'admin' end
  from public.profiles p cross join public.core_tenant t
  where t.slug='alma-libre-group' and p.role::text in ('SuperAdmin','Administracion','Gerencia')
  on conflict (profile_id) do nothing;

-- Bucket PRIVADO para evidencias (los buckets actuales de la Central son públicos).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('ven-evidencias','ven-evidencias', false, 5242880, array['image/jpeg']) on conflict (id) do nothing;

commit;

-- ════════════════════════════════════════════════════════════════════
--  PORTAL DE VENTAS · 0003 — Reglas, permisos y operaciones (NO APLICADA)
--  Toda operación identifica al usuario con auth.uid(): nunca recibe "quién
--  soy" ni "de qué empresa soy" desde el navegador.
--  ven__*  = internas (nadie las puede llamar desde fuera)
--  ven_*   = API del portal (rol authenticated)
-- ════════════════════════════════════════════════════════════════════
begin;

-- ── Utilidades ──────────────────────────────────────────────────────
create function public.ven__fecha(t timestamptz) returns date language sql immutable as
$$ select (t at time zone 'America/Santiago')::date $$;

create function public.ven__rut_valido(p text) returns boolean language plpgsql immutable as $$
declare r text := public.ven_norm_rut(p); s int := 0; f int := 2; i int; d int;
begin
  if r is null or r !~ '^[0-9]{7,8}[0-9K]$' then return false; end if;
  for i in reverse length(r)-1..1 loop
    s := s + substr(r,i,1)::int * f; f := case when f = 7 then 2 else f + 1 end;
  end loop;
  d := 11 - s % 11;
  return right(r,1) = case d when 11 then '0' when 10 then 'K' else d::text end;
end $$;

create function public.ven__estado_pedido(e text, ent text) returns text language sql immutable as $$
  select case
    when e = 'cancelado' then 'cancelado'
    when ent in ('incidencia','no_entregado') then 'incidencia'
    when e = 'entregado' or ent = 'entregado' then 'entregado'
    when ent in ('en_ruta','llego_cliente') then 'en_ruta'
    when ent = 'cargado' then 'despachado'
    when e in ('listo_para_despacho','asignado') then 'preparado'
    when e = 'en_preparacion' then 'en_preparacion'
    when e in ('pagado','confirmado') then 'confirmado'
    else 'pendiente_confirmacion' end
$$;
-- Pedido válido para indicadores: confirmado en adelante, nunca cancelado.
create function public.ven__valido(e text) returns boolean language sql immutable as
$$ select coalesce(e,'') not in ('','borrador','pendiente_pago','cancelado') $$;

-- ── Identidad y visibilidad ─────────────────────────────────────────
create function public.ven__yo() returns public.ven_miembros
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.ven_miembros;
begin
  select v.* into m from ven_miembros v join core_tenant t on t.id = v.tenant_id
   where v.profile_id = auth.uid() and v.activo and t.activo;
  if m.id is null then raise exception 'No tienes acceso al Portal de Ventas' using errcode = '42501'; end if;
  return m;
end $$;

-- ÚNICA regla de visibilidad. Todo lo demás (buscador, pedidos, fotos, alertas) pasa por aquí.
create function public.ven__ve(yo public.ven_miembros, p_tenant uuid, p_vendedor uuid, p_zona uuid, p_cliente uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_tenant = yo.tenant_id and (
    yo.rol in ('gerente','admin')
    or (exists (select 1 from ven_zona_miembros z where z.zona_id = p_zona and z.miembro_id = yo.id)
        and (yo.rol = 'supervisor' or p_vendedor = yo.id))
    or exists (select 1 from ven_asignaciones a where a.cliente_id = p_cliente and a.miembro_id = yo.id
               and public.ven__fecha(now()) between a.desde and a.hasta))
$$;

-- ── Ficha completa: lo comercial + lo que manda la Central ──────────
create view public.ven_ficha_v as
select c.*, m.id as may_id, m.descuento_pct as may_descuento,
  coalesce(m.rut, c.rut) as rut_ef, coalesce(m.empresa, c.razon_social) as razon_ef,
  coalesce(m.direccion, c.direccion) as direccion_ef, coalesce(m.email, c.email) as email_ef,
  case when m.id is not null and m.activo then 'aprobado'
       when m.id is not null then 'suspendido'
       when ar.id is not null and ar.estado::text <> 'rechazado' then 'pendiente_aprobacion'
       else 'registro_incompleto' end as estado_admin,
  ar.estado::text as solicitud_estado,
  z.nombre as zona, v.nombre as vendedor, cat.nombre as categoria,
  k.n as n_pedidos, k.ultimo as ultimo_pedido, k.mes as compra_mes,
  u.f1, u.f2, u.f3, d.dias,
  case when k.n > 0 then 'convertido' else c.oportunidad end as oportunidad_ef,
  case when k.n = 0 then 'sin_compra'
       when d.dias > u.f3 then 'inactivo' when d.dias > u.f2 then 'en_riesgo'
       when d.dias > u.f1 then 'requiere_seguimiento'
       when k.previo is not null and ven__fecha(k.ultimo) - ven__fecha(k.previo) > u.fr3 then 'recuperado'
       else 'activo' end as actividad,
  -- Ritmo real: días típicos entre sus últimas compras (las columnas nuevas van al final)
  w.ritmo as ritmo_dias,
  case when k.n = 0 then 'sin_compra' when w.ritmo is null then 'una_compra' when w.ritmo <= 10 then 'semanal'
       when w.ritmo <= 20 then 'quincenal' when w.ritmo <= 45 then 'mensual' else 'espaciada' end as recompra,
  u.fr3, (c.frecuencia_dias is null and r.base is not null) as alerta_por_ritmo
from public.ven_clientes c
join public.ven_config g on g.tenant_id = c.tenant_id
join public.ven_zonas z on z.id = c.zona_id
left join public.ven_miembros v on v.id = c.vendedor_id
left join public.ven_categorias cat on cat.id = c.categoria_id
left join public.access_requests ar on ar.id = c.request_id
-- El cliente aprobado se reconoce solo: la Central llena access_requests.mayorista_id
left join public.mayoristas m on m.id = coalesce(c.mayorista_id, ar.mayorista_id) and m.marca = g.marca
left join lateral (
  select count(*) n, max(p.created_at) ultimo, (array_agg(p.created_at order by p.created_at desc))[2] previo,
         coalesce(sum(coalesce(nullif(p.neto,0), p.total)) filter (where
           date_trunc('month', ven__fecha(p.created_at)) = date_trunc('month', ven__fecha(now()))),0) mes
  from public.mayorista_pedidos p where p.mayorista_id = m.id and public.ven__valido(p.estado)) k on true
-- Intervalo típico entre sus últimos 6 días con compra (mediana baja): un atraso aislado no lo cambia
left join lateral (
  select percentile_disc(0.5) within group (order by x.f - x.ant) ritmo, count(*) n from (
    select y.f, lag(y.f) over (order by y.f) ant from (
      select distinct ven__fecha(p.created_at) f from public.mayorista_pedidos p
      where p.mayorista_id = m.id and public.ven__valido(p.estado) order by 1 desc limit 6) y) x) w on true
cross join lateral (select coalesce(c.frecuencia_dias, cat.frecuencia_dias) fr) q
-- Con 3 o más días de compra el ritmo ya es conocido (mínimo 7 días, para no alertar por un día suelto)
cross join lateral (select case when w.n >= 3 then greatest(w.ritmo, 7) end base) r
-- Orden: plazo anotado a mano > ritmo real (con holgura) > tipo de negocio > regla general
cross join lateral (select
  case when c.frecuencia_dias is null and r.base is not null then r.base + greatest(3, ceil(r.base*0.2)::int) else coalesce(q.fr, g.dias_seguimiento) end f1,
  case when c.frecuencia_dias is null and r.base is not null then r.base*2 else coalesce(q.fr*2, g.dias_riesgo) end f2,
  case when c.frecuencia_dias is null and r.base is not null then r.base*3 else coalesce(q.fr*3, g.dias_inactivo) end f3,
  -- Recuperado cuenta para metas: un ritmo corto no puede volverlo más fácil de lograr
  case when c.frecuencia_dias is null and r.base is not null then greatest(r.base*3, coalesce(cat.frecuencia_dias*3, g.dias_inactivo)) else coalesce(q.fr*3, g.dias_inactivo) end fr3) u
cross join lateral (select ven__fecha(now()) - ven__fecha(k.ultimo) dias) d;

-- Compras válidas con su distancia a la compra anterior (nuevos / recuperados)
create view public.ven_compras_v as
select f.tenant_id, f.id as cliente_id, f.vendedor_id, f.zona_id, f.categoria, f.comuna, f.region, f.fr3 as f3, p.id as pedido_id,
  ven__fecha(p.created_at) as fecha, coalesce(nullif(p.neto,0), p.total) as neto,
  row_number() over w as orden, ven__fecha(p.created_at) - ven__fecha(lag(p.created_at) over w) as brecha
from public.ven_ficha_v f join public.mayorista_pedidos p on p.mayorista_id = f.may_id and public.ven__valido(p.estado)
window w as (partition by f.id order by p.created_at);

create function public.ven__cliente(yo public.ven_miembros, p_id uuid) returns public.ven_ficha_v
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare f public.ven_ficha_v;
begin
  select * into f from ven_ficha_v where id = p_id;
  -- Mismo mensaje exista o no: no se revela nada de carteras ajenas.
  if f.id is null or not ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id) then
    raise exception 'Cliente no encontrado en tu cartera' using errcode = 'PT404'; end if;
  return f;
end $$;

create function public.ven__actividad(yo public.ven_miembros, p_id uuid) returns public.ven_actividades
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ven_actividades;
begin
  select * into a from ven_actividades where id = p_id and tenant_id = yo.tenant_id for update;
  if a.id is null or (yo.rol = 'vendedor' and a.miembro_id <> yo.id) then
    raise exception 'Actividad no encontrada' using errcode = 'PT404'; end if;
  perform ven__cliente(yo, a.cliente_id);
  return a;
end $$;

create function public.ven__auditar(yo public.ven_miembros, p_accion text, p_entidad text, p_id uuid, p_datos jsonb default null)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into ven_auditoria(tenant_id, miembro_id, accion, entidad, entidad_id, datos)
  values (yo.tenant_id, yo.id, p_accion, p_entidad, p_id, p_datos)
$$;

create function public.ven__exigir_jefatura(yo public.ven_miembros, p_roles text[] default array['gerente','admin']) returns void
language plpgsql immutable as $$ begin
  if not (yo.rol = any(p_roles)) then raise exception 'Tu rol no permite esta acción' using errcode = '42501'; end if;
end $$;

-- ── Motor de alertas (condiciones vigentes → alertas sin duplicar) ──
create function public.ven__condiciones(p_tenant uuid, p_vendedor uuid)
returns table(cliente_id uuid, tipo text, clave text, prioridad int, titulo text, detalle text, ref_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  with f as (select x.*, g.dias_sin_actividad, g.plazo_cotizacion, g.plazo_muestras
      from ven_ficha_v x join ven_config g using (tenant_id)
      where x.tenant_id = p_tenant and (p_vendedor is null or x.vendedor_id = p_vendedor)),
  ult as (select a.cliente_id, max(a.finalizada_at) fin,
        bool_or(a.estado in ('programada','en_curso') and a.programada_para > now()) futura
      from ven_actividades a where a.tenant_id = p_tenant group by 1)
  -- Clientes que ya compraron y dejaron de hacerlo
  select f.id, 'sin_comprar', 'inact:'||f.id||':'||f.actividad||':'||ven__fecha(f.ultimo_pedido),
    case f.actividad when 'requiere_seguimiento' then 2 else 1 end,
    case f.actividad when 'requiere_seguimiento' then 'Requiere seguimiento' when 'en_riesgo' then 'Cliente en riesgo' else 'Cliente crítico' end,
    f.dias||' días sin comprar'||case when f.alerta_por_ritmo then '. Suele comprar '||case when f.ritmo_dias = 1 then 'a diario' else 'cada '||f.ritmo_dias||' días' end else '' end, null::uuid
  from f where f.actividad in ('requiere_seguimiento','en_riesgo','inactivo')
  union all -- Prospectos: flujo propio, nunca se tratan como cliente perdido
  select f.id, 'oportunidad_sin_actividad', 'oport:'||f.id||':'||ven__fecha(coalesce(u.fin, f.created_at)), 3,
    'Oportunidad sin actividad', 'Sin gestión desde el '||to_char(ven__fecha(coalesce(u.fin, f.created_at)),'DD-MM'), null
  from f left join ult u on u.cliente_id = f.id
  where f.n_pedidos = 0 and f.oportunidad <> 'descartada' and not coalesce(u.futura,false)
    and coalesce(u.fin, f.created_at) < now() - make_interval(days => f.dias_sin_actividad)
  union all -- Agenda vencida
  select f.id, case a.tipo when 'visita_2' then 'segunda_visita_pendiente' when 'visita_3' then 'tercera_visita_pendiente'
      when 'llamada' then 'llamada_pendiente' else 'visita_vencida' end,
    'venc:'||a.id||':'||extract(epoch from a.programada_para)::bigint, 1,
    case a.tipo when 'visita_2' then 'Segunda visita pendiente' when 'visita_3' then 'Tercera visita pendiente'
      when 'llamada' then 'Llamada pendiente' else 'Actividad vencida' end,
    'Estaba programada para el '||to_char(a.programada_para at time zone 'America/Santiago','DD-MM HH24:MI'), a.id
  from f join ven_actividades a on a.cliente_id = f.id
  where a.estado = 'programada' and a.programada_para < now() - interval '1 hour'
  union all -- Próximas 24 horas
  select f.id, 'proxima_visita', 'prox:'||a.id||':'||extract(epoch from a.programada_para)::bigint, 3, 'Próxima actividad',
    to_char(a.programada_para at time zone 'America/Santiago','DD-MM HH24:MI'), a.id
  from f join ven_actividades a on a.cliente_id = f.id
  where a.estado = 'programada' and a.programada_para between now() and now() + interval '24 hours'
  union all -- Cotización sin respuesta
  select f.id, 'cotizacion_sin_respuesta', 'cot:'||q.id, 2, 'Cotización sin respuesta', 'Cotización N° '||q.numero, q.id
  from f join ven_cotizaciones q on q.cliente_id = f.id left join ult u on u.cliente_id = f.id
  where q.estado = 'enviada' and coalesce(q.resuelta_at, q.created_at) < now() - make_interval(days => f.plazo_cotizacion)
    and coalesce(u.fin, '-infinity') < coalesce(q.resuelta_at, q.created_at) + make_interval(days => f.plazo_cotizacion)
  union all -- Muestras sin seguimiento
  select f.id, 'muestras_sin_seguimiento', 'mue:'||a.id, 2, 'Muestras sin seguimiento',
    'Entregadas el '||to_char(ven__fecha(a.finalizada_at),'DD-MM'), a.id
  from f join ven_actividades a on a.cliente_id = f.id join ult u on u.cliente_id = f.id
  where a.estado = 'realizada' and cardinality(a.muestras) > 0 and a.finalizada_at = u.fin and not u.futura
    and a.finalizada_at < now() - make_interval(days => f.plazo_muestras)
  union all -- Pedidos: se leen del módulo de logística existente
  select f.id, 'pedido_'||e.s, 'ped:'||p.id||':'||e.s, case e.s when 'incidencia' then 1 when 'entregado' then 4 else 3 end,
    case e.s when 'incidencia' then 'Entrega con incidencia' when 'entregado' then 'Pedido entregado' else 'Pedido despachado' end,
    'Pedido '||p.numero_pedido, p.id
  from f join mayorista_pedidos p on p.mayorista_id = f.may_id
  cross join lateral (select case ven__estado_pedido(p.estado, p.estado_entrega::text)
      when 'en_ruta' then 'despachado' else ven__estado_pedido(p.estado, p.estado_entrega::text) end s) e
  where e.s in ('incidencia','entregado','despachado') and coalesce(p.estado_updated_at, p.created_at) > now() - interval '10 days'
$$;

create function public.ven__motor(p_tenant uuid, p_vendedor uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; k text[];
begin
  select coalesce(array_agg(clave), '{}') into k from ven__condiciones(p_tenant, p_vendedor);
  insert into ven_alertas as a (tenant_id, cliente_id, tipo, clave, prioridad, titulo, detalle, ref_id)
    select p_tenant, c.cliente_id, c.tipo, c.clave, c.prioridad, c.titulo, c.detalle, c.ref_id from ven__condiciones(p_tenant, p_vendedor) c
    on conflict (tenant_id, clave) do update set estado = 'abierta', detalle = excluded.detalle
      where a.estado = 'cerrada_auto' or (a.estado = 'abierta' and a.detalle is distinct from excluded.detalle);
  get diagnostics n = row_count;
  -- La condición ya no existe (compró, se visitó, se entregó): se cierra sola.
  update ven_alertas a set estado = 'cerrada_auto', resuelta_at = now() from ven_clientes c
   where a.cliente_id = c.id and a.tenant_id = p_tenant and a.estado = 'abierta'
     and (p_vendedor is null or c.vendedor_id = p_vendedor) and not (a.clave = any(k));
  return n;
end $$;

-- Para el cron del servidor (service_role): todas las empresas, una por una.
create function public.ven_motor_diario() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare t uuid; n int := 0; e int := 0; begin
  for t in select g.tenant_id from ven_config g join core_tenant c on c.id = g.tenant_id where c.activo loop
    n := n + ven__motor(t, null); e := e + 1; end loop;
  return jsonb_build_object('empresas', e, 'alertas', n);
end $$;

-- ── Yo + datos base ─────────────────────────────────────────────────
create function public.ven_yo() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo();
begin
  return jsonb_build_object('id', yo.id, 'nombre', yo.nombre, 'rol', yo.rol,
    'empresa', (select nombre from core_tenant where id = yo.tenant_id),
    'marca', (select marca from ven_config where tenant_id = yo.tenant_id),
    'ubicacion', (select ubicacion_habilitada from ven_config where tenant_id = yo.tenant_id),
    'descuento_max_pct', (select descuento_max_pct from ven_config where tenant_id = yo.tenant_id),
    'zonas', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'nombre', z.nombre, 'regiones', z.regiones, 'comunas', z.comunas) order by z.nombre)
      from ven_zonas z where z.tenant_id = yo.tenant_id and z.activo and (yo.rol in ('gerente','admin')
        or exists (select 1 from ven_zona_miembros zm where zm.zona_id = z.id and zm.miembro_id = yo.id))), '[]'),
    'categorias', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by orden, nombre)
      from ven_categorias where tenant_id = yo.tenant_id and activo), '[]'));
end $$;

-- ── Avance del mes (metas) ──────────────────────────────────────────
create function public.ven__avance(p_miembro uuid, p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'visitas', (select count(*) from ven_actividades a where a.miembro_id = p_miembro and a.estado = 'realizada'
        and exists (select 1 from ven_evidencias e where e.actividad_id = a.id) and ven__fecha(a.finalizada_at) between p_desde and p_hasta),
    'clientes_nuevos', (select count(*) from ven_clientes c where c.created_by = p_miembro and ven__fecha(c.created_at) between p_desde and p_hasta),
    'convertidos', count(*) filter (where v.orden = 1),
    'recuperados', count(*) filter (where v.brecha > v.f3),
    'ventas', coalesce(sum(v.neto), 0))
  from ven_compras_v v where v.vendedor_id = p_miembro and v.fecha between p_desde and p_hasta
$$;

-- ── Inicio ──────────────────────────────────────────────────────────
create function public.ven_panel() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); hoy date := ven__fecha(now()); mes date := date_trunc('month', ven__fecha(now()))::date; r jsonb;
begin
  perform ven__motor(yo.tenant_id, case when yo.rol = 'vendedor' then yo.id end);
  with f as (select * from ven_ficha_v x where x.tenant_id = yo.tenant_id and ven__ve(yo, x.tenant_id, x.vendedor_id, x.zona_id, x.id)),
  a as (select a.*, f.nombre_comercial from ven_actividades a join f on f.id = a.cliente_id where yo.rol <> 'vendedor' or a.miembro_id = yo.id),
  p as (select ven__estado_pedido(p.estado, p.estado_entrega::text) s, p.created_at from mayorista_pedidos p join f on f.may_id = p.mayorista_id where p.estado <> 'borrador'),
  al as (select x.*, f.nombre_comercial, f.comuna, f.telefono from ven_alertas x join f on f.id = x.cliente_id
         where x.estado = 'abierta' and (x.pospuesta_hasta is null or x.pospuesta_hasta < now()))
  select jsonb_build_object(
    'hoy', (select count(*) from a where estado in ('programada','en_curso') and ven__fecha(programada_para) = hoy),
    'realizadas_hoy', (select count(*) from a where estado = 'realizada' and ven__fecha(finalizada_at) = hoy),
    'vencidas', (select count(*) from a where estado = 'programada' and programada_para < now() - interval '1 hour'),
    'seguimientos', (select count(*) from a where estado = 'programada' and programada_para > now()),
    'clientes', (select count(*) from f), 'nuevos', (select count(*) from f where ven__fecha(created_at) >= mes),
    'sin_comprar', (select count(*) from f where actividad in ('requiere_seguimiento','en_riesgo','inactivo')),
    'en_riesgo', (select count(*) from f where actividad in ('en_riesgo','inactivo')),
    'cotizaciones', (select count(*) from ven_cotizaciones q join f on f.id = q.cliente_id where q.estado in ('pendiente_aprobacion','enviada')),
    'oportunidades', (select count(*) from f where n_pedidos = 0 and oportunidad <> 'descartada'),
    'pedidos_activos', (select count(*) from p where s not in ('entregado','cancelado')),
    'despachados', (select count(*) from p where s in ('despachado','en_ruta')),
    'incidencias', (select count(*) from p where s = 'incidencia'),
    'ventas_mes', (select coalesce(sum(compra_mes),0) from f),
    'agenda', coalesce((select jsonb_agg(to_jsonb(t)) from (select id, cliente_id, nombre_comercial, tipo, estado, programada_para from a
        where estado in ('programada','en_curso') and ven__fecha(programada_para) <= hoy order by programada_para limit 20) t), '[]'),
    'prioridades', coalesce((select jsonb_agg(to_jsonb(t)) from (select id, cliente_id, nombre_comercial, comuna, telefono, tipo, prioridad, titulo, detalle, ref_id
        from al where tipo not in ('pedido_entregado','pedido_despachado') order by prioridad, created_at limit 12) t), '[]'),
    'metas', coalesce((select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'objetivo', m.objetivo, 'avance', (v.j->>m.tipo)::numeric))
        from ven_metas m cross join (select ven__avance(yo.id, mes, hoy) j) v where m.miembro_id = yo.id and m.periodo = mes), '[]')
  ) into r;
  return r;
end $$;

create function public.ven_notificaciones() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo();
begin
  perform ven__motor(yo.tenant_id, case when yo.rol = 'vendedor' then yo.id end);
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select x.id, x.cliente_id, f.nombre_comercial, x.tipo, x.prioridad, x.titulo, x.detalle, x.ref_id, x.created_at
    from ven_alertas x join ven_clientes f on f.id = x.cliente_id
    where x.tenant_id = yo.tenant_id and x.estado = 'abierta' and (x.pospuesta_hasta is null or x.pospuesta_hasta < now())
      and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id)
    order by x.prioridad, x.created_at desc limit 100) t), '[]');
end $$;

create function public.ven_alerta_gestionar(p_id uuid, p_accion text, p_resultado text default null, p_hasta timestamptz default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); a ven_alertas;
begin
  select * into a from ven_alertas where id = p_id and tenant_id = yo.tenant_id for update;
  if a.id is null then raise exception 'Alerta no encontrada' using errcode = 'PT404'; end if;
  perform ven__cliente(yo, a.cliente_id);
  if p_accion = 'posponer' then
    if p_hasta is null or p_hasta <= now() then raise exception 'Elige una fecha futura'; end if;
    update ven_alertas set pospuesta_hasta = p_hasta where id = p_id;
  elsif p_accion in ('resuelta','cerrada') then
    if length(trim(coalesce(p_resultado,''))) < 3 then raise exception 'Registra el resultado de la alerta'; end if;
    update ven_alertas set estado = p_accion, resultado = p_resultado, resuelta_por = yo.id, resuelta_at = now() where id = p_id;
  else raise exception 'Acción no válida'; end if;
  perform ven__auditar(yo, 'alerta_'||p_accion, 'alerta', p_id, jsonb_build_object('resultado', p_resultado, 'hasta', p_hasta));
end $$;

-- ── Buscador global ─────────────────────────────────────────────────
-- Primero recorta a lo autorizado y DESPUÉS busca: ni los conteos filtran datos ajenos.
create function public.ven_buscar(p_q text default '', p_filtros jsonb default '{}', p_limite int default 20, p_desde int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare yo ven_miembros := ven__yo(); q text := ven_norm(left(p_q, 120)); tk text[]; g text := p_filtros->>'grupo';
  lim int := least(greatest(coalesce(p_limite,20),1),50); des int := greatest(coalesce(p_desde,0),0);
  qr text := ven_norm_rut(p_q); qf text := ven_norm_fono(p_q); cli jsonb; nc int; pro jsonb := '[]'; ped jsonb := '[]'; gru jsonb; com jsonb;
begin
  select coalesce(array_agg(t), '{}') into tk from unnest(string_to_array(q, ' ')) t where t <> '';
  with v as (select f.*, f.busqueda||' '||ven_norm(coalesce(f.categoria,'')||' '||coalesce(f.razon_ef,'')||' '||coalesce(f.direccion_ef,'')) as txt
      from ven_ficha_v f where f.tenant_id = yo.tenant_id and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id)),
  h as (select * from v where
      (p_filtros->>'categoria_id' is null or categoria_id = (p_filtros->>'categoria_id')::uuid or categoria2_id = (p_filtros->>'categoria_id')::uuid)
      and (p_filtros->>'comuna' is null or ven_norm(comuna) = ven_norm(p_filtros->>'comuna'))
      and (p_filtros->>'region' is null or ven_norm(region) = ven_norm(p_filtros->>'region'))
      and (p_filtros->>'actividad' is null or actividad = p_filtros->>'actividad'
        or (p_filtros->>'actividad' = 'atrasado' and actividad in ('requiere_seguimiento','en_riesgo','inactivo'))
        or (p_filtros->>'actividad' = 'por_perder' and actividad in ('en_riesgo','inactivo')))
      and (p_filtros->>'recompra' is null or recompra = p_filtros->>'recompra')
      and (p_filtros->>'oportunidad' is null or oportunidad_ef = p_filtros->>'oportunidad')
      and (p_filtros->>'estado_admin' is null or estado_admin = p_filtros->>'estado_admin')
      and (p_filtros->>'potencial' is null or potencial = p_filtros->>'potencial')
      and (p_filtros->>'vendedor_id' is null or vendedor_id = (p_filtros->>'vendedor_id')::uuid)
      and (p_filtros->>'dias_sin_comprar' is null or dias > (p_filtros->>'dias_sin_comprar')::int)
      and (cardinality(tk) = 0
        or (length(qr) >= 6 and position(qr in coalesce(ven_norm_rut(rut_ef),'')) > 0)
        or (qf is not null and qf in (ven_norm_fono(telefono), ven_norm_fono(whatsapp)))
        or not exists (select 1 from unnest(tk) t where position(t in txt) = 0
                       and (length(t) < 4 or word_similarity(t, txt) < 0.5))))
  select (select count(*) from h), coalesce((select jsonb_agg(to_jsonb(t)) from (
    select id, nombre_comercial, sucursal, comuna, region, categoria, vendedor, telefono, whatsapp, actividad, estado_admin,
      oportunidad_ef as oportunidad, potencial, dias, ultimo_pedido, recompra, ritmo_dias
    from h order by (cardinality(tk) > 0 and position(q in ven_norm(nombre_comercial)) > 0) desc, dias desc nulls last, nombre_comercial
    limit lim offset des) t), '[]'),
    -- Grupos y comunas salen de lo que esta persona ya puede ver, nunca del total de la empresa
    (select jsonb_agg(to_jsonb(t) order by t.n desc, t.nombre) from (select x.clave, min(x.nombre) nombre, count(*) n from (
      select case p_filtros->>'agrupar' when 'comuna' then ven_norm(comuna) when 'actividad' then actividad when 'recompra' then recompra end clave, comuna nombre from h) x
      where x.clave is not null group by 1) t),
    (select jsonb_agg(t.c order by t.c) from (select min(trim(comuna)) c from v group by ven_norm(comuna)) t)
    into nc, cli, gru, com;
  if cardinality(tk) > 0 and (g is null or g = 'productos') then
    select coalesce(jsonb_agg(to_jsonb(t)), '[]') into pro from (
      select p.id, p.nombre, p.sku, p.categoria, p.precio, coalesce(p.foto_oficial_url, p.imagen_url) foto from products p
      join ven_config c on c.tenant_id = yo.tenant_id and c.marca = p.marca
      where p.activo and p.visible_catalogo and p.tipo_producto not in ('materia_prima','envase_insumo','preelaboracion')
        and not exists (select 1 from unnest(tk) k where position(k in ven_norm(p.nombre||' '||coalesce(p.sku,'')||' '||coalesce(p.categoria,''))) = 0
          and (length(k) < 4 or word_similarity(k, ven_norm(p.nombre)) < 0.5))
      order by p.nombre limit lim) t;
  end if;
  if length(q) >= 3 and (g is null or g = 'pedidos') then
    select coalesce(jsonb_agg(to_jsonb(t)), '[]') into ped from (
      select p.id, p.numero_pedido, f.nombre_comercial, p.total, p.created_at, ven__estado_pedido(p.estado, p.estado_entrega::text) estado
      from mayorista_pedidos p join ven_ficha_v f on f.may_id = p.mayorista_id
      where f.tenant_id = yo.tenant_id and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id) and p.estado <> 'borrador'
        and position(q in ven_norm(p.numero_pedido)) > 0 order by p.created_at desc limit lim) t;
  end if;
  return jsonb_build_object('total_clientes', nc, 'clientes', case when g is null or g = 'clientes' then cli else '[]' end, 'productos', pro, 'pedidos', ped,
    'grupos', coalesce(gru, '[]'), 'comunas', coalesce(com, '[]'));
end $$;

-- ── Clientes ────────────────────────────────────────────────────────
create function public.ven__zona_para(yo public.ven_miembros, p_region text, p_comuna text) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare z uuid;
begin
  select id into z from ven_zonas where tenant_id = yo.tenant_id and activo and ven_norm(p_region) = any(regiones)
     and (cardinality(comunas) = 0 or ven_norm(p_comuna) = any(comunas))
     and (yo.rol in ('gerente','admin') or exists (select 1 from ven_zona_miembros m where m.zona_id = ven_zonas.id and m.miembro_id = yo.id))
   order by cardinality(comunas) = 0, nombre limit 1;
  if z is null then raise exception 'Esa comuna no pertenece a una zona que tengas asignada'; end if;
  return z;
end $$;

create function public.ven__duplicado(yo public.ven_miembros, p jsonb, p_excluir uuid, p_matriz uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare r text := ven_norm_rut(p->>'rut'); f text := ven_norm_fono(p->>'telefono'); e text := nullif(ven_norm(p->>'email'),'');
  n text := ven_norm(p->>'nombre_comercial'); co text := ven_norm(p->>'comuna'); d record;
begin
  select * into d from (
    select x.id, x.nombre_comercial, ven__ve(yo, x.tenant_id, x.vendedor_id, x.zona_id, x.id) visible,
      case when r is not null and ven_norm_rut(x.rut_ef) = r then 'rut'
           when f is not null and f in (ven_norm_fono(x.telefono), ven_norm_fono(x.whatsapp)) then 'telefono'
           when e is not null and ven_norm(x.email_ef) = e then 'correo'
           when ven_norm(x.comuna) = co and similarity(ven_norm(x.nombre_comercial), n) > 0.6 then 'nombre' end m
    from ven_ficha_v x where x.tenant_id = yo.tenant_id and x.id is distinct from p_excluir
      and (p_matriz is null or (x.id <> p_matriz and x.matriz_id is distinct from p_matriz))
    union all -- Clientes de la Central que aún no tienen ficha comercial
    select null, null, false, case when r is not null and ven_norm_rut(m.rut) = r then 'rut'
        when f is not null and ven_norm_fono(m.telefono) = f then 'telefono' when e is not null and ven_norm(m.email) = e then 'correo' end
    from mayoristas m join ven_config g on g.tenant_id = yo.tenant_id and g.marca = m.marca
    where not exists (select 1 from ven_ficha_v y where y.may_id = m.id)
    union all -- Solicitudes web en curso
    select null, null, false, case when r is not null and ven_norm_rut(a.rut) = r then 'rut'
        when f is not null and ven_norm_fono(a.telefono) = f then 'telefono' when e is not null and ven_norm(a.email) = e then 'correo' end
    from access_requests a join ven_config g on g.tenant_id = yo.tenant_id and position(split_part(ven_norm(g.marca),' ',1) in ven_norm(a.origen)) > 0
    where a.estado::text not in ('rechazado','cuenta_creada') and not exists (select 1 from ven_clientes y where y.request_id = a.id)
  ) t where m is not null order by m = 'nombre', visible desc limit 1;
  if d.m is null then return null; end if;
  -- Si es de otra cartera se avisa que existe, sin decir quién ni de quién es.
  return jsonb_build_object('motivo', d.m, 'bloquea', d.m <> 'nombre', 'visible', d.visible,
    'cliente_id', case when d.visible then d.id end, 'nombre', case when d.visible then d.nombre_comercial end);
end $$;

create function public.ven_cliente_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); v_id uuid := (p->>'id')::uuid; a ven_ficha_v; z uuid; d jsonb; ve uuid; mz uuid := (p->>'matriz_id')::uuid; n ven_clientes;
begin
  if length(trim(coalesce(p->>'nombre_comercial',''))) < 2 then raise exception 'Escribe el nombre del establecimiento'; end if;
  if coalesce(p->>'region','') = '' or coalesce(p->>'comuna','') = '' then raise exception 'Indica región y comuna'; end if;
  if nullif(p->>'rut','') is not null and not ven__rut_valido(p->>'rut') then raise exception 'El RUT no es válido'; end if;
  if v_id is not null then
    a := ven__cliente(yo, v_id);
    if a.may_id is not null and (coalesce(ven_norm_rut(p->>'rut'), ven_norm_rut(a.rut)) is distinct from ven_norm_rut(a.rut)) then
      raise exception 'El RUT de un cliente aprobado se cambia desde la Central'; end if;
  elsif p->>'idem_key' is not null then
    select * into n from ven_clientes where tenant_id = yo.tenant_id and idem_key = (p->>'idem_key')::uuid and created_by = yo.id;
    if n.id is not null then return jsonb_build_object('ok', true, 'id', n.id, 'repetido', true); end if;
  end if;
  if mz is not null then perform ven__cliente(yo, mz); end if;
  z := case when v_id is not null and ven_norm(a.region) = ven_norm(p->>'region') and ven_norm(a.comuna) = ven_norm(p->>'comuna')
            then a.zona_id else ven__zona_para(yo, p->>'region', p->>'comuna') end;
  d := ven__duplicado(yo, p, v_id, coalesce(mz, a.matriz_id));
  if v_id is not null and (d->>'bloquea')::boolean is not true then d := null; end if;
  if d is not null and ((d->>'bloquea')::boolean or coalesce((p->>'confirmar')::boolean, false) is false) then
    perform ven__auditar(yo, 'duplicado_detectado', 'cliente', (d->>'cliente_id')::uuid, jsonb_build_object('motivo', d->>'motivo', 'comuna', p->>'comuna'));
    return jsonb_build_object('ok', false, 'duplicado', d);
  end if;
  if v_id is null then
    ve := case when yo.rol = 'vendedor' then yo.id else (p->>'vendedor_id')::uuid end;
    insert into ven_clientes (tenant_id, nombre_comercial, region, comuna, zona_id, vendedor_id, matriz_id, idem_key, created_by)
      values (yo.tenant_id, trim(p->>'nombre_comercial'), p->>'region', trim(p->>'comuna'), z, ve, mz, (p->>'idem_key')::uuid, yo.id) returning id into v_id;
    perform ven__auditar(yo, 'cliente_creado', 'cliente', v_id);
  else perform ven__auditar(yo, 'cliente_editado', 'cliente', v_id, to_jsonb(a) - 'busqueda'); end if;
  -- Solo se tocan los campos que vienen en el formulario.
  n := jsonb_populate_record((select c from ven_clientes c where id = v_id), p - array['id','tenant_id','mayorista_id','request_id','vendedor_id','zona_id',
    'matriz_id','oportunidad','motivo_perdida','motivo_detalle','idem_key','created_by','created_at','updated_at','busqueda']);
  update ven_clientes set nombre_comercial = trim(n.nombre_comercial), sucursal = n.sucursal, razon_social = n.razon_social, rut = ven_norm_rut(n.rut),
    categoria_id = n.categoria_id, categoria2_id = n.categoria2_id, etiquetas = coalesce(n.etiquetas,'{}'),
    contacto_nombre = n.contacto_nombre, contacto_cargo = n.contacto_cargo, telefono = n.telefono, whatsapp = n.whatsapp, email = n.email,
    direccion = n.direccion, region = n.region, comuna = trim(n.comuna), zona_id = z, horario_atencion = n.horario_atencion, horario_visita = n.horario_visita,
    productos_interes = n.productos_interes, observaciones = n.observaciones, potencial = n.potencial, frecuencia_dias = n.frecuencia_dias, updated_at = now()
   where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create function public.ven_cliente(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, p_id);
begin
  return (to_jsonb(f) - array['busqueda','tenant_id','idem_key','may_id','mayorista_id','request_id','created_by','may_descuento']) || jsonb_build_object(
    'descuento_pct', coalesce(f.may_descuento, 0),
    'proxima_compra', ven__fecha(f.ultimo_pedido) + f.ritmo_dias,
    'matriz', (select nombre_comercial from ven_clientes where id = f.matriz_id),
    'actividades', coalesce((select jsonb_agg(to_jsonb(t)) from (select a.id, a.tipo, a.estado, a.programada_para, a.finalizada_at, a.resultado, a.observaciones, a.objeciones,
        a.ofrecidos, a.interes, a.muestras, a.motivo_cancelacion, m.nombre as vendedor, a.miembro_id = yo.id as mia,
        (select e.id from ven_evidencias e where e.actividad_id = a.id order by e.recibida_at limit 1) as evidencia_id
        from ven_actividades a join ven_miembros m on m.id = a.miembro_id where a.cliente_id = p_id order by a.programada_para desc limit 50) t), '[]'),
    'cotizaciones', coalesce((select jsonb_agg(to_jsonb(t)) from (select id, numero, estado, total, items, descuento_extra_pct, created_at from ven_cotizaciones where cliente_id = p_id order by created_at desc limit 20) t), '[]'),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(t)) from (select p.id, p.numero_pedido, p.total, p.created_at, ven__estado_pedido(p.estado, p.estado_entrega::text) estado
        from mayorista_pedidos p where p.mayorista_id = f.may_id and p.estado <> 'borrador' order by p.created_at desc limit 20) t), '[]'),
    'habituales', coalesce((select jsonb_agg(to_jsonb(t)) from (select i.producto_nombre nombre, count(distinct i.pedido_id) veces, sum(i.cantidad) cantidad
        from mayorista_pedido_items i join mayorista_pedidos p on p.id = i.pedido_id where p.mayorista_id = f.may_id and ven__valido(p.estado)
        group by 1 order by 2 desc, 3 desc limit 6) t), '[]'),
    'proxima', (select to_jsonb(t) from (select id, tipo, programada_para from ven_actividades where cliente_id = p_id and estado = 'programada' order by programada_para limit 1) t));
end $$;

create function public.ven_cliente_enviar_aprobacion(p_id uuid, p_consentimiento boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, p_id); falta text[]; r uuid; num text;
begin
  perform 1 from ven_clientes where id = p_id for update;
  f := ven__cliente(yo, p_id);
  if f.estado_admin <> 'registro_incompleto' then raise exception 'Este cliente ya fue enviado o aprobado'; end if;
  falta := array_remove(array[ case when f.rut is null then 'RUT' end, case when coalesce(f.razon_social,'')='' then 'razón social' end,
    case when coalesce(f.contacto_nombre,'')='' then 'contacto' end, case when coalesce(f.telefono,'')='' then 'teléfono' end,
    case when coalesce(f.email,'')='' then 'correo' end, case when coalesce(f.direccion,'')='' then 'dirección' end,
    case when f.categoria_id is null then 'tipo de negocio' end ], null);
  if cardinality(falta) > 0 then raise exception 'Faltan datos: %', array_to_string(falta, ', '); end if;
  if p_consentimiento is not true then raise exception 'El cliente debe autorizar el uso de sus datos'; end if;
  insert into access_requests (nombre, empresa, rut, giro, comuna, direccion, telefono, email, cargo, tipo_cliente, productos_interes, horario_recepcion, comentario, consentimiento, origen)
    values (f.contacto_nombre, f.razon_social, f.rut, f.categoria, f.comuna, f.direccion, f.telefono, lower(trim(f.email)), f.contacto_cargo, f.categoria, f.productos_interes,
      f.horario_atencion, concat_ws(' · ', f.nombre_comercial, f.sucursal, 'Vendedor: '||yo.nombre), true, 'vendedor · '||(select marca from ven_config where tenant_id = yo.tenant_id))
    returning id, numero into r, num;
  insert into access_request_events (request_id, tipo, estado, canal, mensaje) values (r, 'creada', 'nueva', 'sistema', 'Enviada desde el Portal de Ventas por '||yo.nombre);
  update ven_clientes set request_id = r, updated_at = now() where id = p_id;
  perform ven__auditar(yo, 'enviado_aprobacion', 'cliente', p_id, jsonb_build_object('solicitud', num));
  return jsonb_build_object('numero', num);
end $$;

create function public.ven_oportunidad(p_id uuid, p_estado text, p_motivo text default null, p_detalle text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, p_id);
begin
  if p_estado = 'descartada' then
    if f.n_pedidos > 0 then raise exception 'Este cliente ya compra: no se puede descartar como oportunidad'; end if;
    if p_motivo is null or length(trim(coalesce(p_detalle,''))) < 5 then raise exception 'Para descartar indica el motivo y una justificación'; end if;
    update ven_actividades set estado = 'cancelada', motivo_cancelacion = 'Oportunidad descartada' where cliente_id = p_id and estado = 'programada';
  end if;
  update ven_clientes set oportunidad = p_estado, motivo_perdida = case when p_estado='descartada' then p_motivo end,
    motivo_detalle = case when p_estado='descartada' then p_detalle end, updated_at = now() where id = p_id;
  perform ven__auditar(yo, 'oportunidad_'||p_estado, 'cliente', p_id, jsonb_build_object('antes', f.oportunidad, 'motivo', p_motivo, 'detalle', p_detalle));
end $$;

-- ── Agenda y visitas ────────────────────────────────────────────────
create function public.ven_agenda(p_desde date, p_hasta date, p_miembro uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo();
begin
  if p_hasta - p_desde > 62 then raise exception 'Rango demasiado amplio'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select a.id, a.cliente_id, c.nombre_comercial, c.sucursal, c.comuna, coalesce(c.direccion,'') direccion, a.tipo, a.programada_para, a.duracion_min, a.nota, a.resultado,
      a.automatica, a.reprogramaciones, a.motivo_cancelacion, m.nombre vendedor, a.miembro_id,
      case when a.estado = 'programada' and a.programada_para < now() - interval '1 hour' then 'vencida'
           when a.estado = 'programada' and a.reprogramaciones > 0 then 'reprogramada' else a.estado end estado
    from ven_actividades a join ven_clientes c on c.id = a.cliente_id join ven_miembros m on m.id = a.miembro_id
    where a.tenant_id = yo.tenant_id and ven__fecha(a.programada_para) between p_desde and p_hasta
      and (yo.rol <> 'vendedor' or a.miembro_id = yo.id) and (p_miembro is null or a.miembro_id = p_miembro)
      and ven__ve(yo, c.tenant_id, c.vendedor_id, c.zona_id, c.id)
    order by a.programada_para limit 1000) t), '[]');
end $$;

create function public.ven_actividad_programar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); quien ven_miembros := yo; a ven_actividades; f ven_ficha_v := ven__cliente(yo, (p->>'cliente_id')::uuid); cuando timestamptz := (p->>'fecha')::timestamptz; dur int := coalesce((p->>'duracion_min')::int, 30);
begin
  if yo.rol <> 'vendedor' and p->>'miembro_id' is not null then
    select * into quien from ven_miembros where id = (p->>'miembro_id')::uuid and tenant_id = yo.tenant_id and activo;
    if quien.id is null or not ven__ve(quien, f.tenant_id, f.vendedor_id, f.zona_id, f.id) then raise exception 'Ese vendedor no atiende a este cliente'; end if;
  end if;
  if cuando is null or cuando < now() - interval '5 minutes' then raise exception 'Elige una fecha y hora futura'; end if;
  insert into ven_actividades (tenant_id, cliente_id, miembro_id, tipo, programada_para, duracion_min, nota, idem_key)
    values (yo.tenant_id, f.id, quien.id, p->>'tipo', cuando, dur, p->>'nota', (p->>'idem_key')::uuid)
    on conflict (tenant_id, idem_key) do nothing returning * into a;
  if a.id is null then select * into a from ven_actividades where tenant_id = yo.tenant_id and idem_key = (p->>'idem_key')::uuid and cliente_id = f.id; end if;
  return jsonb_build_object('id', a.id, 'conflictos', (select count(*) from ven_actividades x where x.miembro_id = quien.id and x.id <> a.id
    and x.estado in ('programada','en_curso') and x.programada_para < cuando + make_interval(mins => dur) and x.programada_para + make_interval(mins => x.duracion_min) > cuando));
end $$;

create function public.ven_actividad_mover(p_id uuid, p_accion text, p_fecha timestamptz default null, p_motivo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); a ven_actividades := ven__actividad(yo, p_id);
begin
  if a.estado <> 'programada' then raise exception 'Solo se puede cambiar una actividad programada'; end if;
  if p_accion = 'reprogramar' then
    if p_fecha is null or p_fecha <= now() then raise exception 'Elige una fecha y hora futura'; end if;
    update ven_actividades set programada_para = p_fecha, reprogramaciones = reprogramaciones + 1 where id = p_id;
  elsif p_accion = 'cancelar' then
    if length(trim(coalesce(p_motivo,''))) < 3 then raise exception 'Indica el motivo de la cancelación'; end if;
    update ven_actividades set estado = 'cancelada', motivo_cancelacion = p_motivo where id = p_id;
  else raise exception 'Acción no válida'; end if;
  perform ven__auditar(yo, 'actividad_'||p_accion, 'actividad', p_id, jsonb_build_object('antes', a.programada_para, 'fecha', p_fecha, 'motivo', p_motivo));
end $$;

create function public.ven_visita_iniciar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); a ven_actividades; f ven_ficha_v; geo boolean; disp timestamptz := (p->>'iniciada_at')::timestamptz;
begin
  select ubicacion_habilitada into geo from ven_config where tenant_id = yo.tenant_id;
  if disp > now() + interval '10 minutes' then disp := null; end if;   -- reloj del teléfono adelantado
  if p->>'actividad_id' is not null then
    a := ven__actividad(yo, (p->>'actividad_id')::uuid);
    if a.miembro_id <> yo.id then raise exception 'Solo el vendedor asignado puede iniciar la visita' using errcode='42501'; end if;
    if a.estado in ('en_curso','realizada') then return jsonb_build_object('id', a.id, 'estado', a.estado); end if;
    if a.estado = 'cancelada' then raise exception 'Esta visita fue cancelada'; end if;
  else
    f := ven__cliente(yo, (p->>'cliente_id')::uuid);
    if p->>'idem_key' is null then raise exception 'Falta el identificador de la visita'; end if;
    select * into a from ven_actividades where tenant_id = yo.tenant_id and idem_key = (p->>'idem_key')::uuid and miembro_id = yo.id;
    if a.id is not null then return jsonb_build_object('id', a.id, 'estado', a.estado); end if;
    insert into ven_actividades (tenant_id, cliente_id, miembro_id, tipo, programada_para, espontanea, idem_key)
      values (yo.tenant_id, f.id, yo.id, coalesce(p->>'tipo', case when f.n_pedidos > 0 then 'fidelizacion' else (select case count(*) when 0 then 'visita_1' when 1 then 'visita_2' else 'visita_3' end
          from ven_actividades v where v.cliente_id = f.id and v.estado = 'realizada' and v.tipo in ('visita_1','visita_2','visita_3')) end),
        coalesce(disp, now()), true, (p->>'idem_key')::uuid) returning * into a;
  end if;
  if a.tipo in ('llamada','whatsapp','correo') then raise exception 'Esta actividad no es una visita'; end if;
  update ven_actividades set estado = 'en_curso', iniciada_at = now(), iniciada_dispositivo_at = disp,
    lat = case when geo then (p->>'lat')::numeric end, lng = case when geo then (p->>'lng')::numeric end, precision_m = case when geo then (p->>'precision_m')::numeric end where id = a.id;
  return jsonb_build_object('id', a.id, 'estado', 'en_curso');
end $$;

-- La evidencia la registra SOLO el servidor, después de guardar el archivo.
create function public.ven_evidencia_puede(p_actividad uuid, p_sha text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); a ven_actividades := ven__actividad(yo, p_actividad); e ven_evidencias;
begin
  if a.miembro_id <> yo.id then raise exception 'Solo el vendedor asignado puede subir la evidencia' using errcode='42501'; end if;
  select * into e from ven_evidencias where tenant_id = yo.tenant_id and sha256 = p_sha;
  if e.actividad_id = a.id then return jsonb_build_object('repetida', true, 'evidencia_id', e.id); end if;
  if e.id is not null then raise exception 'Esta fotografía ya se usó en otra visita'; end if;
  if a.estado <> 'en_curso' then raise exception 'La visita no está en curso'; end if;
  return jsonb_build_object('repetida', false, 'tenant_id', yo.tenant_id, 'miembro_id', yo.id, 'cliente_id', a.cliente_id);
end $$;

create function public.ven_evidencia(p_id uuid) returns text   -- ruta, solo si puede ver al cliente
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); e ven_evidencias;
begin
  select * into e from ven_evidencias where id = p_id and tenant_id = yo.tenant_id;
  if e.id is null then raise exception 'Evidencia no encontrada' using errcode='PT404'; end if;
  perform ven__cliente(yo, e.cliente_id);
  return e.path;
end $$;

create function public.ven__sin_domingo(t timestamptz) returns timestamptz language sql immutable as
$$ select case when extract(dow from t at time zone 'America/Santiago') = 0 then t + interval '1 day' else t end $$;

create function public.ven__siguiente(a public.ven_actividades, p_prox jsonb, p_resultado text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare g ven_config; t text; f timestamptz; n uuid; compra boolean; auto boolean := false;
begin
  select * into g from ven_config where tenant_id = a.tenant_id;
  if p_prox->>'fecha' is not null then
    t := coalesce(p_prox->>'tipo','seguimiento'); f := (p_prox->>'fecha')::timestamptz;
    if f <= now() then raise exception 'La próxima acción debe ser en el futuro'; end if;
  else
    auto := true;
    select id into n from ven_actividades where cliente_id = a.cliente_id and estado = 'programada' and programada_para > now() and id <> a.id order by programada_para limit 1;
    if n is not null then return jsonb_build_object('id', n, 'existente', true); end if;
    select n_pedidos > 0 into compra from ven_ficha_v where id = a.cliente_id;
    -- Tras la 3ª visita NO se descarta: queda un seguimiento. Descartar es decisión del vendedor.
    select x.t, now() + make_interval(days => x.d) into t, f from (select
      case when p_resultado = 'sin_contacto' then a.tipo when compra then 'fidelizacion' when a.tipo = 'visita_1' then 'visita_2' when a.tipo = 'visita_2' then 'visita_3' else 'seguimiento' end t,
      case when p_resultado = 'sin_contacto' then 2 when p_resultado = 'muestras_entregadas' then g.plazo_muestras when compra then g.dias_seguimiento
           when a.tipo = 'visita_1' then g.plazo_visita_2 when a.tipo = 'visita_2' then g.plazo_visita_3 else g.dias_sin_actividad end d) x;
    f := ven__sin_domingo(f);
  end if;
  insert into ven_actividades (tenant_id, cliente_id, miembro_id, tipo, programada_para, automatica, origen_id)
    values (a.tenant_id, a.cliente_id, a.miembro_id, t, f, auto, a.id) returning id into n;
  return jsonb_build_object('id', n, 'tipo', t, 'fecha', f, 'automatica', auto);
end $$;

create function public.ven__arr(j jsonb) returns text[] language sql immutable as
$$ select coalesce(array(select left(x,120) from jsonb_array_elements_text(coalesce(j,'[]')) x limit 40), '{}') $$;

create function public.ven_visita_finalizar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); a ven_actividades := ven__actividad(yo, (p->>'actividad_id')::uuid); r text := p->>'resultado'; m text[] := ven__arr(p->'muestras'); s jsonb;
begin
  if a.miembro_id <> yo.id then raise exception 'Solo el vendedor asignado puede finalizar la visita' using errcode='42501'; end if;
  if a.estado = 'realizada' then return jsonb_build_object('id', a.id, 'repetida', true); end if;
  if a.estado <> 'en_curso' then raise exception 'Primero debes iniciar la visita'; end if;
  if not exists (select 1 from ven_evidencias where actividad_id = a.id) then raise exception 'Falta la fotografía del establecimiento'; end if;
  if r is null or r = 'realizado' then raise exception 'Selecciona el resultado de la visita'; end if;
  if length(trim(coalesce(p->>'observaciones',''))) < 3 then raise exception 'Escribe una observación de la visita'; end if;
  if r = 'muestras_entregadas' and cardinality(m) = 0 then raise exception 'Indica qué muestras entregaste'; end if;
  update ven_actividades set estado = 'realizada', finalizada_at = now(), resultado = r, observaciones = p->>'observaciones', objeciones = p->>'objeciones',
    ofrecidos = ven__arr(p->'ofrecidos'), interes = ven__arr(p->'interes'), muestras = m where id = a.id returning * into a;
  s := ven__siguiente(a, p->'proxima', r);
  update ven_clientes set updated_at = now(), motivo_perdida = null, motivo_detalle = null, oportunidad = case
      when r = 'sin_contacto' then case when oportunidad = 'descartada' then 'contactado' else oportunidad end
      when r in ('en_negociacion','acuerdo_compra') then 'en_negociacion'
      when cardinality(m) > 0 then 'muestras_entregadas' when r in ('interesado','solicita_cotizacion') then 'interesado'
      when a.tipo = 'visita_1' then 'segunda_visita_pendiente' when a.tipo = 'visita_2' then 'tercera_visita_pendiente' else 'contactado' end
   where id = a.cliente_id;
  perform ven__auditar(yo, 'visita_finalizada', 'actividad', a.id, jsonb_build_object('resultado', r));
  return jsonb_build_object('id', a.id, 'siguiente', s);
end $$;

-- Llamada / WhatsApp / correo: se registra lo que el vendedor DECLARA, no el toque del botón.
create function public.ven_contacto_registrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, (p->>'cliente_id')::uuid); a ven_actividades; t text := p->>'tipo'; r text := p->>'resultado'; s jsonb;
begin
  if t is null or t not in ('llamada','whatsapp','correo','seguimiento') then raise exception 'Tipo de contacto no válido'; end if;
  if r is null then raise exception 'Selecciona el resultado'; end if;
  if p->>'actividad_id' is not null then
    a := ven__actividad(yo, (p->>'actividad_id')::uuid);
    if a.estado = 'realizada' then return jsonb_build_object('id', a.id, 'repetida', true); end if;
    if a.cliente_id <> f.id or a.estado <> 'programada' or a.tipo not in ('llamada','whatsapp','correo','seguimiento') then raise exception 'Esa actividad se cierra como visita'; end if;
    update ven_actividades set estado='realizada', finalizada_at=now(), resultado=r, observaciones=p->>'observaciones' where id=a.id returning * into a;
  else
    insert into ven_actividades (tenant_id, cliente_id, miembro_id, tipo, estado, programada_para, finalizada_at, espontanea, resultado, observaciones, idem_key)
      values (yo.tenant_id, f.id, yo.id, t, 'realizada', now(), now(), true, r, p->>'observaciones', (p->>'idem_key')::uuid)
      on conflict (tenant_id, idem_key) do nothing returning * into a;
    if a.id is null then return jsonb_build_object('repetida', true); end if;
  end if;
  if p->'proxima'->>'fecha' is not null then s := ven__siguiente(a, p->'proxima', r); end if;
  update ven_clientes set oportunidad = 'contactado', updated_at = now() where id = f.id and oportunidad = 'prospecto' and r <> 'sin_contacto';
  return jsonb_build_object('id', a.id, 'siguiente', s);
end $$;

-- ── Catálogo, cotizaciones y pedidos ────────────────────────────────
create function public.ven_catalogo(p_cliente uuid default null) returns jsonb   -- sin costos ni márgenes
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v;
begin
  if p_cliente is not null then f := ven__cliente(yo, p_cliente); end if;
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select p.id, p.nombre, p.sku, p.descripcion, p.categoria, p.subcategoria, p.unidad, p.unidad_venta, p.cantidad_por_unidad_venta as por_caja, p.pedido_minimo,
      p.condicion_almacenamiento as conservacion, coalesce(p.foto_oficial_url, p.imagen_url) as foto, p.precio as precio_lista,
      round(p.precio * (1 - coalesce(f.may_descuento,0)/100), 2) as precio,
      case when p.modalidad_produccion = 'contra_pedido' then 'a_pedido' when coalesce(p.stock_actual,0) > 0 then 'disponible' else 'sin_stock' end as disponibilidad,
      case when p.modalidad_produccion = 'contra_pedido' then null else greatest(coalesce(p.stock_actual,0),0) end as stock,
      exists (select 1 from ven_categoria_productos r where r.producto_id = p.id and r.categoria_id in (f.categoria_id, f.categoria2_id)) as recomendado,
      exists (select 1 from mayorista_pedido_items i join mayorista_pedidos o on o.id = i.pedido_id where i.producto_id = p.id and o.mayorista_id = f.may_id and ven__valido(o.estado)) as comprado
    from products p join ven_config g on g.tenant_id = yo.tenant_id and g.marca = p.marca
    where p.activo and p.visible_catalogo and p.tipo_producto not in ('materia_prima','envase_insumo','preelaboracion')
    order by p.categoria, p.nombre) t), '[]');
end $$;

create function public.ven__items(yo public.ven_miembros, f public.ven_ficha_v, p_items jsonb, p_extra numeric) returns jsonb   -- precios SIEMPRE desde products
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb; n int;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Agrega al menos un producto'; end if;
  select count(*) into n from (select i->>'producto_id' from jsonb_array_elements(p_items) i group by 1) x;
  if n <> jsonb_array_length(p_items) then raise exception 'Hay productos repetidos'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where (i->>'cantidad')::numeric is null or (i->>'cantidad')::numeric <= 0 or (i->>'cantidad')::numeric <> trunc((i->>'cantidad')::numeric)) then
    raise exception 'Revisa las cantidades'; end if;
  select jsonb_agg(jsonb_build_object('producto_id', p.id, 'producto_nombre', p.nombre, 'producto_sku', p.sku, 'unidad', coalesce(p.unidad,'un'), 'cantidad', (i->>'cantidad')::int,
      'precio_lista', p.precio, 'precio_final', round(p.precio * (1 - coalesce(f.may_descuento,0)/100) * (1 - p_extra/100), 2), 'minimo', p.pedido_minimo)) into r
    from jsonb_array_elements(p_items) i join products p on p.id = (i->>'producto_id')::uuid
    join ven_config g on g.tenant_id = yo.tenant_id and g.marca = p.marca
    where p.activo and p.visible_catalogo and p.precio > 0 and p.tipo_producto not in ('materia_prima','envase_insumo','preelaboracion');
  if coalesce(jsonb_array_length(r),0) <> n then raise exception 'Hay productos que ya no están disponibles en el catálogo'; end if;
  if exists (select 1 from jsonb_array_elements(r) x where (x->>'cantidad')::numeric < coalesce((x->>'minimo')::numeric,1)) then raise exception 'Hay productos bajo su pedido mínimo'; end if;
  return r;
end $$;

create function public.ven_cotizar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, (p->>'cliente_id')::uuid); ex numeric := coalesce((p->>'descuento_extra_pct')::numeric,0); it jsonb; n numeric; q ven_cotizaciones; tope numeric;
begin
  if ex < 0 or ex > 100 then raise exception 'Descuento no válido'; end if;
  select descuento_max_pct into tope from ven_config where tenant_id = yo.tenant_id;
  it := ven__items(yo, f, p->'items', ex);
  select sum((x->>'cantidad')::numeric * (x->>'precio_final')::numeric) into n from jsonb_array_elements(it) x;
  insert into ven_cotizaciones (tenant_id, cliente_id, miembro_id, estado, items, neto, iva, total, descuento_extra_pct, observaciones, idem_key)
    values (yo.tenant_id, f.id, yo.id, case when ex > tope then 'pendiente_aprobacion' else 'enviada' end, it, n, round(n*0.19), n + round(n*0.19), ex, p->>'observaciones', (p->>'idem_key')::uuid)
    on conflict (tenant_id, idem_key) do nothing returning * into q;
  if q.id is null then select * into q from ven_cotizaciones where tenant_id = yo.tenant_id and idem_key = (p->>'idem_key')::uuid and miembro_id = yo.id;
  else update ven_clientes set oportunidad = 'cotizacion_enviada', updated_at = now() where id = f.id and q.estado = 'enviada'; end if;
  return jsonb_build_object('id', q.id, 'numero', q.numero, 'estado', q.estado, 'neto', q.neto, 'iva', q.iva, 'total', q.total, 'items', q.items);
end $$;

create function public.ven_cotizacion_estado(p_id uuid, p_estado text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); q ven_cotizaciones;
begin
  select * into q from ven_cotizaciones where id = p_id and tenant_id = yo.tenant_id for update;
  if q.id is null then raise exception 'Cotización no encontrada' using errcode='PT404'; end if;
  perform ven__cliente(yo, q.cliente_id);
  if q.estado = 'pendiente_aprobacion' then
    perform ven__exigir_jefatura(yo, array['supervisor','gerente','admin']);
    if p_estado not in ('enviada','rechazada') then raise exception 'Estado no válido'; end if;
  elsif q.estado <> 'enviada' or p_estado not in ('aceptada','rechazada') then raise exception 'Estado no válido'; end if;
  update ven_cotizaciones set estado = p_estado, resuelta_por = yo.id, resuelta_at = now() where id = p_id;
  perform ven__auditar(yo, 'cotizacion_'||p_estado, 'cotizacion', p_id, jsonb_build_object('antes', q.estado));
end $$;

-- Reserva la clave del pedido y entrega las líneas con precio de servidor.
-- El pedido lo crea el flujo mayorista EXISTENTE (ver /api/portal/ventas/pedido).
create function public.ven_pedido_preparar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v := ven__cliente(yo, (p->>'cliente_id')::uuid); it jsonb; v ven_pedidos;
begin
  if p->>'idem_key' is null then raise exception 'Falta el identificador del pedido'; end if;
  if f.estado_admin <> 'aprobado' then raise exception 'El cliente aún no está aprobado por la Central'; end if;
  it := ven__items(yo, f, p->'items', 0);
  insert into ven_pedidos (tenant_id, idem_key, cliente_id, miembro_id) values (yo.tenant_id, (p->>'idem_key')::uuid, f.id, yo.id) on conflict do nothing returning * into v;
  if v.idem_key is null then
    select * into v from ven_pedidos where tenant_id = yo.tenant_id and idem_key = (p->>'idem_key')::uuid and miembro_id = yo.id;
    if v.pedido_id is null then raise exception 'Este pedido ya se está procesando. Revísalo en Pedidos antes de reintentar.'; end if;
    return jsonb_build_object('pedido_id', v.pedido_id);
  end if;
  return jsonb_build_object('tenant_id', yo.tenant_id, 'mayorista_id', f.may_id, 'items', it, 'vendedor', yo.nombre);
end $$;

create function public.ven_pedidos_lista(p_estado text default null, p_limite int default 30, p_desde int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo();
begin
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
    select * from (select p.id, p.numero_pedido, f.id cliente_id, f.nombre_comercial, f.comuna, p.total, p.created_at, p.fecha_entrega_req, ven__estado_pedido(p.estado, p.estado_entrega::text) estado
      from mayorista_pedidos p join ven_ficha_v f on f.may_id = p.mayorista_id
      where f.tenant_id = yo.tenant_id and p.estado <> 'borrador' and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id)) x
    where p_estado is null or (p_estado = 'activos' and estado not in ('entregado','cancelado')) or estado = p_estado
    order by created_at desc limit least(p_limite,50) offset greatest(p_desde,0)) t), '[]');
end $$;

create function public.ven_pedido(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); f ven_ficha_v; p mayorista_pedidos;
begin
  select * into p from mayorista_pedidos where id = p_id and estado <> 'borrador';
  select x.* into f from ven_ficha_v x where x.may_id = p.mayorista_id and x.tenant_id = yo.tenant_id;
  if p.id is null or f.id is null or not ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id) then raise exception 'Pedido no encontrado' using errcode='PT404'; end if;
  return jsonb_build_object('id', p.id, 'numero_pedido', p.numero_pedido, 'cliente_id', f.id, 'nombre_comercial', f.nombre_comercial, 'estado', ven__estado_pedido(p.estado, p.estado_entrega::text),
    'neto', p.neto, 'iva', p.iva, 'total', p.total, 'created_at', p.created_at, 'fecha_entrega_req', p.fecha_entrega_req, 'notas', p.notas,
    'items', coalesce((select jsonb_agg(jsonb_build_object('nombre', producto_nombre, 'sku', producto_sku, 'cantidad', cantidad, 'precio', precio_final)) from mayorista_pedido_items where pedido_id = p.id), '[]'),
    'historial', coalesce((select jsonb_agg(jsonb_build_object('estado', h.estado_nuevo, 'at', to_jsonb(h)->>'created_at')) from pedido_estado_historial h where h.pedido_id = p.id), '[]'),
    'incidencias', coalesce((select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'comentario', i.comentario, 'estado', i.estado_resolucion, 'at', i.created_at) order by i.created_at) from incidencias i where i.pedido_id = p.id), '[]'));
end $$;

-- ── Gestión desde la Central ────────────────────────────────────────
create function public.ven_admin_datos() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); todo boolean := yo.rol in ('gerente','admin');
begin
  perform ven__exigir_jefatura(yo, array['supervisor','gerente','admin']);
  return jsonb_build_object('rol', yo.rol, 'config', (select to_jsonb(g) - 'tenant_id' from ven_config g where tenant_id = yo.tenant_id),
    'miembros', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'rol', m.rol, 'activo', m.activo, 'telefono', m.telefono,
        'zonas', (select coalesce(jsonb_agg(zona_id),'[]') from ven_zona_miembros where miembro_id = m.id)) order by m.nombre) from ven_miembros m where m.tenant_id = yo.tenant_id
        and (todo or m.id = yo.id or exists (select 1 from ven_zona_miembros a join ven_zona_miembros b using (zona_id) where a.miembro_id = m.id and b.miembro_id = yo.id and m.rol = 'vendedor'))), '[]'),
    'zonas', coalesce((select jsonb_agg(to_jsonb(z) - 'tenant_id' order by z.nombre) from ven_zonas z where z.tenant_id = yo.tenant_id
        and (todo or exists (select 1 from ven_zona_miembros b where b.zona_id = z.id and b.miembro_id = yo.id))), '[]'),
    'categorias', coalesce((select jsonb_agg((to_jsonb(c) - 'tenant_id') || jsonb_build_object('productos', (select coalesce(jsonb_agg(producto_id),'[]') from ven_categoria_productos where categoria_id = c.id)) order by c.orden, c.nombre)
        from ven_categorias c where c.tenant_id = yo.tenant_id), '[]'),
    'por_aprobar', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'numero', q.numero, 'cliente', f.nombre_comercial, 'vendedor', m.nombre, 'descuento', q.descuento_extra_pct, 'total', q.total))
        from ven_cotizaciones q join ven_clientes f on f.id = q.cliente_id join ven_miembros m on m.id = q.miembro_id
        where q.tenant_id = yo.tenant_id and q.estado = 'pendiente_aprobacion' and ven__ve(yo, f.tenant_id, f.vendedor_id, f.zona_id, f.id)), '[]'),
    'sin_ficha', case when todo then coalesce((select jsonb_agg(to_jsonb(t)) from (select m.id, coalesce(m.empresa, m.nombre) nombre, m.comuna from mayoristas m join ven_config g on g.tenant_id = yo.tenant_id and g.marca = m.marca
        where m.activo and not exists (select 1 from ven_ficha_v f where f.may_id = m.id) order by 2 limit 200) t), '[]') else '[]' end);
end $$;

-- Una sola puerta para cambios de configuración. Todo queda en auditoría.
create function public.ven_admin_guardar(p_que text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); v uuid := (p->>'id')::uuid; c ven_clientes; m ven_miembros; antes jsonb; t uuid := yo.tenant_id; z uuid;
begin
  if p_que in ('reasignar','excepcion') then perform ven__exigir_jefatura(yo, array['supervisor','gerente','admin']);
  elsif p_que = 'meta' then perform ven__exigir_jefatura(yo); else perform ven__exigir_jefatura(yo, array['admin','gerente']); end if;

  if p_que = 'zona' then
    if v is null then insert into ven_zonas (tenant_id, nombre, regiones, comunas) values (t, p->>'nombre',
        array(select ven_norm(x) from unnest(ven__arr(p->'regiones')) x), array(select ven_norm(x) from unnest(ven__arr(p->'comunas')) x)) returning id into v;
    else select to_jsonb(x) into antes from ven_zonas x where id = v and tenant_id = t;
      update ven_zonas set nombre = p->>'nombre', regiones = array(select ven_norm(x) from unnest(ven__arr(p->'regiones')) x),
        comunas = array(select ven_norm(x) from unnest(ven__arr(p->'comunas')) x), activo = coalesce((p->>'activo')::boolean, activo) where id = v and tenant_id = t; end if;
  elsif p_que = 'miembro' then
    select * into m from ven_miembros where id = v and tenant_id = t; antes := to_jsonb(m);
    if m.id is null then raise exception 'Persona no encontrada' using errcode='PT404'; end if;
    if yo.rol <> 'admin' and (m.rol in ('admin','gerente') or p->>'rol' in ('admin','gerente')) then raise exception 'Solo un administrador cambia ese rol' using errcode='42501'; end if;
    if m.id = yo.id and (p->>'rol' is distinct from m.rol or (p->>'activo')::boolean is false) then raise exception 'No puedes quitarte tu propio acceso'; end if;
    update ven_miembros set nombre = coalesce(p->>'nombre', nombre), telefono = coalesce(p->>'telefono', telefono), rol = coalesce(p->>'rol', rol), activo = coalesce((p->>'activo')::boolean, activo) where id = v;
    if p ? 'zonas' then delete from ven_zona_miembros where miembro_id = v and tenant_id = t;
      insert into ven_zona_miembros (tenant_id, zona_id, miembro_id) select t, x::uuid, v from unnest(ven__arr(p->'zonas')) x; end if;
  elsif p_que = 'categoria' then
    if v is null then insert into ven_categorias (tenant_id, nombre, orden, frecuencia_dias) values (t, p->>'nombre', coalesce((p->>'orden')::int, 99), (p->>'frecuencia_dias')::int) returning id into v;
    else update ven_categorias set nombre = coalesce(p->>'nombre', nombre), orden = coalesce((p->>'orden')::int, orden), activo = coalesce((p->>'activo')::boolean, activo),
        frecuencia_dias = case when p ? 'frecuencia_dias' then (p->>'frecuencia_dias')::int else frecuencia_dias end where id = v and tenant_id = t; end if;
    if p ? 'productos' then delete from ven_categoria_productos where categoria_id = v and tenant_id = t;
      insert into ven_categoria_productos (tenant_id, categoria_id, producto_id) select t, v, pr.id from products pr join ven_config g on g.tenant_id = t and g.marca = pr.marca
        where pr.id::text = any(ven__arr(p->'productos')); end if;
  elsif p_que = 'config' then
    select to_jsonb(g) into antes from ven_config g where tenant_id = t;
    update ven_config g set (dias_seguimiento, dias_riesgo, dias_inactivo, plazo_visita_2, plazo_visita_3, plazo_muestras, plazo_cotizacion, dias_sin_actividad, descuento_max_pct, ubicacion_habilitada, updated_at)
      = (select x.dias_seguimiento, x.dias_riesgo, x.dias_inactivo, x.plazo_visita_2, x.plazo_visita_3, x.plazo_muestras, x.plazo_cotizacion, x.dias_sin_actividad, x.descuento_max_pct, x.ubicacion_habilitada, now()
         from jsonb_populate_record(g, p - 'tenant_id' - 'marca') x) where g.tenant_id = t;
  elsif p_que = 'meta' then
    insert into ven_metas (tenant_id, miembro_id, periodo, tipo, objetivo) values (t, (p->>'miembro_id')::uuid, date_trunc('month', (p->>'periodo')::date), p->>'tipo', (p->>'objetivo')::numeric)
      on conflict (miembro_id, periodo, tipo) do update set objetivo = excluded.objetivo where ven_metas.tenant_id = t;
  elsif p_que = 'reasignar' then
    perform ven__cliente(yo, v); select * into c from ven_clientes where id = v for update; antes := jsonb_build_object('vendedor_id', c.vendedor_id);
    select * into m from ven_miembros where id = (p->>'vendedor_id')::uuid and tenant_id = t and activo;
    if m.id is null or not exists (select 1 from ven_zona_miembros where miembro_id = m.id and zona_id = c.zona_id) then raise exception 'Ese vendedor no tiene asignada la zona del cliente'; end if;
    if length(trim(coalesce(p->>'motivo',''))) < 3 then raise exception 'Indica el motivo del cambio'; end if;
    update ven_clientes set vendedor_id = m.id, updated_at = now() where id = v;
    update ven_actividades set miembro_id = m.id where cliente_id = v and estado = 'programada';
  elsif p_que = 'excepcion' then
    perform ven__cliente(yo, (p->>'cliente_id')::uuid);
    if (p->>'hasta')::date - ven__fecha(now()) > 90 then raise exception 'Un acceso excepcional dura máximo 90 días'; end if;
    insert into ven_asignaciones (tenant_id, cliente_id, miembro_id, desde, hasta, motivo, created_by)
      values (t, (p->>'cliente_id')::uuid, (p->>'miembro_id')::uuid, coalesce((p->>'desde')::date, ven__fecha(now())), (p->>'hasta')::date, p->>'motivo', yo.id) returning id into v;
  elsif p_que = 'incorporar' then   -- cliente que ya existe en la Central → cartera
    if not exists (select 1 from mayoristas x join ven_config g on g.tenant_id = t and g.marca = x.marca where x.id = (p->>'mayorista_id')::uuid)
      or exists (select 1 from ven_ficha_v f where f.may_id = (p->>'mayorista_id')::uuid) then raise exception 'Ese cliente no está disponible para incorporar'; end if;
    z := ven__zona_para(yo, p->>'region', p->>'comuna');
    if not exists (select 1 from ven_zona_miembros where miembro_id = (p->>'vendedor_id')::uuid and zona_id = z) then raise exception 'Ese vendedor no tiene asignada la zona del cliente'; end if;
    insert into ven_clientes (tenant_id, mayorista_id, nombre_comercial, contacto_nombre, telefono, region, comuna, zona_id, vendedor_id, categoria_id)
      select t, x.id, coalesce(x.empresa, x.nombre), x.nombre, x.telefono, p->>'region', p->>'comuna', z, (p->>'vendedor_id')::uuid, (p->>'categoria_id')::uuid
      from mayoristas x where x.id = (p->>'mayorista_id')::uuid returning id into v;
  else raise exception 'Operación no válida'; end if;
  perform ven__auditar(yo, 'admin_'||p_que, p_que, v, jsonb_build_object('antes', antes, 'nuevo', p));
  return jsonb_build_object('id', v);
end $$;

create function public.ven_indicadores(p_desde date, p_hasta date, p_filtros jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare yo ven_miembros := ven__yo(); r jsonb;
begin
  perform ven__exigir_jefatura(yo, array['supervisor','gerente','admin']);
  with f as materialized (select * from ven_ficha_v x where x.tenant_id = yo.tenant_id and ven__ve(yo, x.tenant_id, x.vendedor_id, x.zona_id, x.id)
      and (p_filtros->>'vendedor_id' is null or x.vendedor_id = (p_filtros->>'vendedor_id')::uuid)
      and (p_filtros->>'zona_id' is null or x.zona_id = (p_filtros->>'zona_id')::uuid)
      and (p_filtros->>'categoria_id' is null or x.categoria_id = (p_filtros->>'categoria_id')::uuid)),
  v as materialized (select c.* from ven_compras_v c join f on f.id = c.cliente_id where c.fecha between p_desde and p_hasta),
  a as materialized (select a.*, f.vendedor, exists (select 1 from ven_evidencias e where e.actividad_id = a.id) ev from ven_actividades a join f on f.id = a.cliente_id
      where ven__fecha(a.programada_para) between p_desde and p_hasta and a.tipo not in ('llamada','whatsapp','correo')),
  q as (select q.* from ven_cotizaciones q join f on f.id = q.cliente_id where ven__fecha(q.created_at) between p_desde and p_hasta)
  select jsonb_build_object(
    'registrados', (select count(*) from f where ven__fecha(created_at) between p_desde and p_hasta),
    'convertidos', (select count(*) from v where orden = 1), 'recuperados', (select count(*) from v where brecha > f3),
    'activos', (select count(*) from f where actividad in ('activo','recuperado')), 'seguimiento', (select count(*) from f where actividad = 'requiere_seguimiento'),
    'en_riesgo', (select count(*) from f where actividad = 'en_riesgo'), 'inactivos', (select count(*) from f where actividad = 'inactivo'), 'sin_compra', (select count(*) from f where actividad = 'sin_compra'),
    'descartados', (select count(*) from f where n_pedidos = 0 and oportunidad = 'descartada'),
    'visitas_programadas', (select count(*) from a where estado <> 'cancelada'), 'visitas_validadas', (select count(*) from a where estado = 'realizada' and ev),
    'visitas_vencidas', (select count(*) from a where estado = 'programada' and programada_para < now() - interval '1 hour'),
    'visita_1', (select count(*) from a where estado='realizada' and tipo='visita_1'), 'visita_2', (select count(*) from a where estado='realizada' and tipo='visita_2'), 'visita_3', (select count(*) from a where estado='realizada' and tipo='visita_3'),
    'cotizaciones', (select count(*) from q), 'cotizaciones_aceptadas', (select count(*) from q where estado='aceptada'),
    'ventas', (select coalesce(sum(neto),0) from v), 'pedidos', (select count(*) from v), 'frecuencia_dias', (select round(avg(brecha),1) from v where brecha is not null),
    'por_vendedor', coalesce((select jsonb_agg(to_jsonb(t) order by t.ventas desc) from (select f.vendedor_id id, coalesce(f.vendedor,'Sin asignar') nombre, count(*) clientes,
        (select coalesce(sum(neto),0) from v where v.vendedor_id is not distinct from f.vendedor_id) ventas, (select count(*) from v where v.vendedor_id = f.vendedor_id and orden = 1) convertidos,
        (select count(*) from a where a.miembro_id = f.vendedor_id and estado='realizada' and ev) visitas, (select count(*) from a where a.miembro_id = f.vendedor_id and estado='programada' and programada_para < now() - interval '1 hour') vencidas
        from f group by 1,2) t), '[]'),
    'por_comuna', coalesce((select jsonb_agg(to_jsonb(t)) from (select comuna nombre, sum(neto) ventas, count(*) pedidos from v group by 1 order by 2 desc limit 10) t), '[]'),
    'por_region', coalesce((select jsonb_agg(to_jsonb(t)) from (select region nombre, sum(neto) ventas, count(*) pedidos from v group by 1 order by 2 desc) t), '[]'),
    'por_categoria', coalesce((select jsonb_agg(to_jsonb(t)) from (select coalesce(categoria,'Sin categoría') nombre, sum(neto) ventas, count(*) pedidos from v group by 1 order by 2 desc) t), '[]'),
    'productos', coalesce((select jsonb_agg(to_jsonb(t)) from (select i.producto_nombre nombre, sum(i.cantidad) cantidad, sum(i.cantidad*i.precio_final) ventas
        from mayorista_pedido_items i join v on v.pedido_id = i.pedido_id group by 1 order by 3 desc limit 10) t), '[]')
  ) into r;
  return r;
end $$;

-- ── Privilegios: se cierra todo y se abre lo mínimo ─────────────────
do $$ declare f record; begin
  revoke all on public.ven_ficha_v, public.ven_compras_v from public, anon, authenticated;
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname='public' and p.proname like 'ven\_%' loop
    execute 'revoke all on function '||f.s||' from public, anon, authenticated';
    if f.n not like 'ven\_\_%' and f.n not in ('ven_motor_diario') then execute 'grant execute on function '||f.s||' to authenticated'; end if;
    execute 'grant execute on function '||f.s||' to service_role';
  end loop;
end $$;
commit;

begin;

    insert into profiles values ('00000000-0000-4000-8000-000000000002','valpo@prueba.local','Vale Valpo','Vendedor'),('00000000-0000-4000-8000-000000000003','stgo@prueba.local','Santi Stgo','Vendedor'),
      ('00000000-0000-4000-8000-000000000004','sup@prueba.local','Susana Supervisora','Vendedor'),('00000000-0000-4000-8000-000000000005','otra@prueba.local','Otra Empresa','Vendedor'),('00000000-0000-4000-8000-000000000006','nadie@prueba.local','Sin Acceso','Operario'),('00000000-0000-4000-8000-000000000007','otro.vend@prueba.local','Vendedor Otra','Vendedor');
    insert into core_tenant(id,slug,nombre) values ('00000000-0000-4000-8000-000000000090','otra','Otra Empresa SpA');
    insert into ven_config(tenant_id,marca) values ('00000000-0000-4000-8000-000000000090','Marca Ajena');
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) select x.id::uuid, t.id, x.p::uuid, x.n, x.r from core_tenant t,
      (values ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002','Vale Valpo','vendedor'),('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000003','Santi Stgo','vendedor'),('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000004','Susana Supervisora','supervisor')) x(id,p,n,r) where t.slug='alma-libre-group';
    insert into ven_miembros(id,tenant_id,profile_id,nombre,rol) values ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000005','Admin Otra','admin'),('00000000-0000-4000-8000-000000000017','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000007','Vendedor Otra','vendedor');
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '00000000-0000-4000-8000-000000000021', id, 'V Región', array['valparaiso'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) select '00000000-0000-4000-8000-000000000022', id, 'Santiago', array['metropolitana de santiago'], '{}' from core_tenant where slug='alma-libre-group';
    insert into ven_zonas(id,tenant_id,nombre,regiones,comunas) values ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000090','Todo',array['valparaiso','metropolitana de santiago'],'{}');
    insert into ven_zona_miembros select tenant_id, z::uuid, m::uuid from core_tenant t join (values ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012'),('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000013'),('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000014')) x(z,m) on true join ven_zonas q on q.id=x.z::uuid and q.tenant_id=t.id;
    insert into ven_zona_miembros values ('00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000017');
    insert into app_config values ('pedidos_habilitados_brotes','true');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,costo_total,cantidad_por_unidad_venta,condicion_almacenamiento,descripcion) values
      ('00000000-0000-4000-8000-000000000031','Bao de prueba','T-BAO','Baos','un',12000,500,'Brotes Asiáticos',4000,12,'congelado','Producto ficticio de prueba'),('00000000-0000-4000-8000-000000000032','Mechada vegetal de prueba','T-MEC','Proteínas','kg',15000,80,'Brotes Asiáticos',6000,1,'congelado','Producto ficticio de prueba'),
      ('00000000-0000-4000-8000-000000000033','Gyoza de prueba','T-GYO','Gyozas','un',9000,0,'Brotes Asiáticos',3000,20,'congelado','Producto ficticio de prueba'),('00000000-0000-4000-8000-000000000034','Producto ajeno','X-1','Otros','un',5000,10,'Marca Ajena',1,1,'seco','');
    insert into products(id,nombre,sku,categoria,unidad,precio,stock_actual,marca,tipo_producto) values ('00000000-0000-4000-8000-000000000035','Harina insumo','I-1','Harinas','kg',900,10,'Brotes Asiáticos','materia_prima');
    insert into mayoristas(id,nombre,empresa,email,telefono,rut,marca,descuento_pct,direccion,comuna) values
      ('00000000-0000-4000-8000-000000000041','Ana Demo','Café Demo Viña','ana@prueba.local','+56911112222','76086428-5','Brotes Asiáticos',10,'Calle Demo 1','Viña del Mar'),
      ('00000000-0000-4000-8000-000000000042','Beto Demo','Restaurante Demo Ñuñoa','beto@prueba.local','+56933334444','77777777-7','Brotes Asiáticos',0,'Calle Demo 2','Ñuñoa'),
      ('00000000-0000-4000-8000-000000000043','Cata Demo','Ramen Demo Viña','cata@prueba.local','+56955556666','11111111-1','Brotes Asiáticos',0,'Calle Demo 3','Viña del Mar'),
      ('00000000-0000-4000-8000-000000000044','Ajeno','Cliente Ajeno','x@prueba.local','+56977778888','22222222-2','Marca Ajena',0,'Calle 4','Viña del Mar');
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select x.id::uuid, t.id, x.m::uuid, x.n, 'Contacto Demo', x.f, x.r, x.c, x.z::uuid, x.v::uuid, c.id from core_tenant t, (values
      ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000041','Café Demo Viña','+56911112222','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012','Cafeterías'),
      ('00000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000042','Restaurante Demo Ñuñoa','+56933334444','Metropolitana de Santiago','Ñuñoa','00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000013','Restaurantes'),
      ('00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000043','Ramen Demo Viña','+56955556666','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000012','Restaurantes asiáticos')) x(id,m,n,f,r,c,z,v,k)
      join ven_categorias c on c.nombre=x.k where t.slug='alma-libre-group' and c.tenant_id=t.id;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,telefono,region,comuna,zona_id,vendedor_id) values ('00000000-0000-4000-8000-000000000054','00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000044','Cliente Ajeno','+56977778888','Valparaíso','Viña del Mar','00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000017');
    insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values
      ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000041','MAY-PRUEBA-61','entregado','entregado',120000,22800,142800,now()-interval '15 days',now()-interval '14 days'),
      ('00000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000042','MAY-PRUEBA-62','pagado','pendiente',200000,38000,238000,now()-interval '2 days',now()-interval '2 days'),
      ('00000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000043','MAY-PRUEBA-63','asignado','en_ruta',150000,28500,178500,now()-interval '3 days',now()-interval '1 hour'),
      ('00000000-0000-4000-8000-000000000064','00000000-0000-4000-8000-000000000041','MAY-PRUEBA-64','cancelado','pendiente',999999,0,999999,now()-interval '1 day',now()-interval '1 day'),
      ('00000000-0000-4000-8000-000000000065','00000000-0000-4000-8000-000000000044','MAY-AJENO-65','pagado','pendiente',1,0,1,now(),now());
    insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) values ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000031','Bao de prueba','T-BAO',10,12000,12000),('00000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000032','Mechada vegetal de prueba','T-MEC',10,15000,15000);
    insert into pedido_estado_historial(pedido_id,estado_nuevo) values ('00000000-0000-4000-8000-000000000063','en_ruta');
    insert into ven_metas select tenant_id, id, date_trunc('month', now() at time zone 'America/Santiago')::date, 'visitas', 20 from ven_miembros where id='00000000-0000-4000-8000-000000000012';
insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000012','fidelizacion', least(now()+interval '1 hour', (date_trunc('day', now() at time zone 'America/Santiago') + interval '23 hours 59 minutes') at time zone 'America/Santiago') from ven_miembros where id='00000000-0000-4000-8000-000000000012';
  insert into ven_actividades(tenant_id,cliente_id,miembro_id,tipo,programada_para) select tenant_id,'00000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000012','seguimiento', now()-interval '1 day' from ven_miembros where id='00000000-0000-4000-8000-000000000012';

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000171','Contacto Demo','Sushi Marea Demo','demo71@prueba.local','+56900000071','Brotes Asiáticos','Calle Demo 71','Valparaíso') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000071', t.id, '00000000-0000-4000-8000-000000000171', 'Sushi Marea Demo', 'Contacto Demo', '+56900000071', 'Valparaíso', 'Valparaíso', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Restaurantes asiáticos') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007100','00000000-0000-4000-8000-000000000171','MAY-DEMO-710','entregado','entregado',90000,17100,107100,now()-interval '4 days',now()-interval '3 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007101','00000000-0000-4000-8000-000000000171','MAY-DEMO-711','entregado','entregado',150000,28500,178500,now()-interval '11 days',now()-interval '10 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007102','00000000-0000-4000-8000-000000000171','MAY-DEMO-712','entregado','entregado',90000,17100,107100,now()-interval '18 days',now()-interval '17 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007103','00000000-0000-4000-8000-000000000171','MAY-DEMO-713','entregado','entregado',150000,28500,178500,now()-interval '25 days',now()-interval '24 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007104','00000000-0000-4000-8000-000000000171','MAY-DEMO-714','entregado','entregado',90000,17100,107100,now()-interval '32 days',now()-interval '31 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007105','00000000-0000-4000-8000-000000000171','MAY-DEMO-715','entregado','entregado',150000,28500,178500,now()-interval '39 days',now()-interval '38 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000172','Contacto Demo','Almacén Cerro Demo','demo72@prueba.local','+56900000072','Brotes Asiáticos','Calle Demo 72','Valparaíso') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000072', t.id, '00000000-0000-4000-8000-000000000172', 'Almacén Cerro Demo', 'Contacto Demo', '+56900000072', 'Valparaíso', 'Valparaíso', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Minimarkets') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007200','00000000-0000-4000-8000-000000000172','MAY-DEMO-720','entregado','entregado',90000,17100,107100,now()-interval '8 days',now()-interval '7 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007201','00000000-0000-4000-8000-000000000172','MAY-DEMO-721','entregado','entregado',90000,17100,107100,now()-interval '22 days',now()-interval '21 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007202','00000000-0000-4000-8000-000000000172','MAY-DEMO-722','entregado','entregado',90000,17100,107100,now()-interval '36 days',now()-interval '35 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007203','00000000-0000-4000-8000-000000000172','MAY-DEMO-723','entregado','entregado',90000,17100,107100,now()-interval '50 days',now()-interval '49 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000173','Contacto Demo','Hotel Costa Demo','demo73@prueba.local','+56900000073','Brotes Asiáticos','Calle Demo 73','Concón') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000073', t.id, '00000000-0000-4000-8000-000000000173', 'Hotel Costa Demo', 'Contacto Demo', '+56900000073', 'Valparaíso', 'Concón', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Hoteles') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007300','00000000-0000-4000-8000-000000000173','MAY-DEMO-730','entregado','entregado',150000,28500,178500,now()-interval '25 days',now()-interval '24 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007301','00000000-0000-4000-8000-000000000173','MAY-DEMO-731','entregado','entregado',150000,28500,178500,now()-interval '55 days',now()-interval '54 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007302','00000000-0000-4000-8000-000000000173','MAY-DEMO-732','entregado','entregado',90000,17100,107100,now()-interval '86 days',now()-interval '85 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000174','Contacto Demo','Cafetería Plaza Demo','demo74@prueba.local','+56900000074','Brotes Asiáticos','Calle Demo 74','Quilpué') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000074', t.id, '00000000-0000-4000-8000-000000000174', 'Cafetería Plaza Demo', 'Contacto Demo', '+56900000074', 'Valparaíso', 'Quilpué', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Cafeterías') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007400','00000000-0000-4000-8000-000000000174','MAY-DEMO-740','entregado','entregado',150000,28500,178500,now()-interval '45 days',now()-interval '44 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000),('00000000-0000-4000-8000-000000000031'::uuid,'Bao de prueba','T-BAO',5,12000,12000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007401','00000000-0000-4000-8000-000000000174','MAY-DEMO-741','entregado','entregado',90000,17100,107100,now()-interval '52 days',now()-interval '51 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;
    with p as (insert into mayorista_pedidos(id,mayorista_id,numero_pedido,estado,estado_entrega,neto,iva,total,created_at,estado_updated_at) values ('00000000-0000-4000-8000-000000007402','00000000-0000-4000-8000-000000000174','MAY-DEMO-742','entregado','entregado',90000,17100,107100,now()-interval '60 days',now()-interval '59 days') on conflict do nothing returning id)
      insert into mayorista_pedido_items(pedido_id,producto_id,producto_nombre,producto_sku,cantidad,precio_lista,precio_final) select p.id, x.* from p, (values ('00000000-0000-4000-8000-000000000033'::uuid,'Gyoza de prueba','T-GYO',10,9000,9000)) x;

    insert into mayoristas(id,nombre,empresa,email,telefono,marca,direccion,comuna) values ('00000000-0000-4000-8000-000000000175','Contacto Demo','Bistró Sol Demo','demo75@prueba.local','+56900000075','Brotes Asiáticos','Calle Demo 75','Quilpué') on conflict do nothing;
    insert into ven_clientes(id,tenant_id,mayorista_id,nombre_comercial,contacto_nombre,telefono,region,comuna,zona_id,vendedor_id,categoria_id)
      select '00000000-0000-4000-8000-000000000075', t.id, '00000000-0000-4000-8000-000000000175', 'Bistró Sol Demo', 'Contacto Demo', '+56900000075', 'Valparaíso', 'Quilpué', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000012', (select c.id from ven_categorias c where c.tenant_id=t.id and c.nombre='Restaurantes') from core_tenant t where t.slug='alma-libre-group' on conflict do nothing;

commit;
