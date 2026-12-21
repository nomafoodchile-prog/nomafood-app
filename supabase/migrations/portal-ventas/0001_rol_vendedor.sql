-- PORTAL DE VENTAS · 0001 — rol 'Vendedor' en profiles.role
-- NO APLICADA. Correr SOLA (ADD VALUE no puede usarse en la misma transacción).
-- El rol no entra en CENTRAL_ROLES: un vendedor nunca abre la Central.
-- Los permisos comerciales reales viven en ven_miembros, no en este valor.
-- Reversa: Postgres no permite quitar un valor de un enum; sin uso es inocuo.
alter type public.app_role add value if not exists 'Vendedor';
