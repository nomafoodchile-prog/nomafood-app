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
