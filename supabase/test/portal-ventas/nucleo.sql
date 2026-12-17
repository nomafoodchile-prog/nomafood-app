-- SOLO PRUEBA LOCAL. Réplica mínima de las tablas que ya existen en producción
-- (columnas tomadas de supabase/*.sql y del código). NUNCA aplicar a Supabase real.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
-- Supabase concede por defecto TODO lo nuevo a estos roles: se replica para probar los revoke.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub','')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create type app_role as enum ('SuperAdmin','Gerencia','Administracion','EncargadoProduccion','Operario','Armado','Chofer','Mayorista','Contador','Comercial');
create type solicitud_estado as enum ('nueva','en_revision','contactado','aprobado','rechazado','cuenta_creada');
create type estado_entrega as enum ('pendiente','cargado','en_ruta','llego_cliente','entregado','no_entregado','incidencia');
create table profiles (id uuid primary key, email text, full_name text, role app_role not null default 'Operario');
create table products (id uuid primary key default gen_random_uuid(), nombre text, sku text, descripcion text, categoria text, subcategoria text, unidad text, unidad_venta text,
  cantidad_por_unidad_venta numeric default 1, pedido_minimo numeric default 1, condicion_almacenamiento text, foto_oficial_url text, imagen_url text, precio numeric, stock_actual numeric default 0,
  modalidad_produccion text, tipo_producto text not null default 'terminado_fabricado', marca text not null, activo boolean default true, visible_catalogo boolean default true, costo_total numeric, margen_bruto numeric);
create table mayoristas (id uuid primary key default gen_random_uuid(), nombre text not null, empresa text, email text, telefono text, rut text, token text unique default md5(random()::text),
  descuento_pct numeric default 0, limite_credito numeric default 0, activo boolean default true, notas text, marca text, direccion text, comuna text, giro text, profile_id uuid, created_at timestamptz default now());
create table mayorista_direcciones (id uuid primary key default gen_random_uuid(), mayorista_id uuid not null, alias text, direccion text not null, comuna text, contacto text, telefono text, estado text not null default 'aprobada', created_at timestamptz not null default now());
create table access_requests (id uuid primary key default gen_random_uuid(), numero text unique default 'SOL-'||substr(md5(random()::text),1,8), nombre text not null, empresa text, rut text, giro text, comuna text, direccion text,
  telefono text, email text, cargo text, tipo_cliente text, volumen_estimado text, productos_interes text, horario_recepcion text, comentario text, consentimiento boolean not null default false, origen text,
  estado solicitud_estado not null default 'nueva', mayorista_id uuid references mayoristas(id), created_at timestamptz default now());
create table access_request_events (id uuid primary key default gen_random_uuid(), request_id uuid references access_requests(id), tipo text, estado solicitud_estado, canal text, mensaje text, autor uuid, created_at timestamptz default now());
create table mayorista_pedidos (id uuid primary key default gen_random_uuid(), mayorista_id uuid not null references mayoristas(id), numero_pedido text unique default 'MAY-'||to_char(now(),'YYYYMMDD')||'-'||floor(random()*9000000+1000)::text,
  estado text default 'borrador', estado_entrega estado_entrega not null default 'pendiente', subtotal numeric default 0, descuento_monto numeric default 0, neto numeric default 0, iva numeric default 0, despacho numeric default 0, total numeric default 0,
  notas text, fecha_entrega_req date, direccion_entrega text, telefono_entrega text, metodo_pago text, estado_updated_at timestamptz, mp_preference_id text, mp_init_point text, created_at timestamptz default now());
create table mayorista_pedido_items (id uuid primary key default gen_random_uuid(), pedido_id uuid not null references mayorista_pedidos(id) on delete cascade, producto_id uuid references products(id),
  producto_nombre text not null, producto_sku text, unidad text, cantidad numeric not null, precio_lista numeric not null, precio_final numeric not null);
create table pedido_estado_historial (id uuid primary key default gen_random_uuid(), pedido_id uuid, estado_anterior text, estado_nuevo text, changed_by uuid, origen text, lat numeric, lng numeric, created_at timestamptz default now());
create type incidencia_tipo as enum ('cliente_ausente','cliente_rechaza','direccion_incorrecta','producto_danado','vehiculo_averiado','problema_transito','no_entregado','otro','retraso','problema_pago');
create table incidencias (id uuid primary key default gen_random_uuid(), pedido_id uuid, driver_id uuid not null, tipo incidencia_tipo not null, comentario text, foto_url text, lat numeric, lng numeric, estado_resolucion text not null default 'abierta', resolved_by uuid, resolved_at timestamptz, created_at timestamptz not null default now(), respuesta_central text, respondido_by uuid);
create table app_config (clave text primary key, valor text);
