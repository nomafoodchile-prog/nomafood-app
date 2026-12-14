-- ============================================================================
-- MIGRACIÓN 0003 — Rol del socio digital (Brotes CRM)
-- ============================================================================
-- Agrega el valor 'SocioBrotes' al enum public.app_role.
--
-- SEGURIDAD: este rol NO se agrega a ningún arreglo CENTRAL_ROLES del código
-- (ni lib/central/guard.ts ni app/(central)/layout.tsx). Por diseño, el socio
-- nunca entra a la Central; solo accede a su portal /brotes con endpoints
-- dedicados de solo-lectura.
--
-- Idempotente (IF NOT EXISTS). Aditiva: no altera tablas ni datos.
--
-- IMPORTANTE: `ALTER TYPE ... ADD VALUE` NO debe correr dentro de una
-- transacción junto a sentencias que usen el valor nuevo. Por eso este archivo
-- NO abre `begin;`. Correr UNA vez en el SQL Editor de Supabase.
-- ============================================================================

alter type public.app_role add value if not exists 'SocioBrotes';
