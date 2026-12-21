-- Revierte el motor de beneficios (quita las columnas agregadas).
ALTER TABLE mayorista_pedidos
  DROP COLUMN IF EXISTS cupon_monto,
  DROP COLUMN IF EXISTS puntos_canjeados;
