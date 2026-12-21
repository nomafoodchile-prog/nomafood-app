-- Motor de beneficios del portal mayorista Brotes
-- Agrega el registro del cupón de primera compra y del canje de puntos por pedido.
-- Aditivo y seguro (default 0). Habilita el CANJE (el código lo exige para
-- descontar puntos de forma segura, a prueba de doble gasto).

ALTER TABLE mayorista_pedidos
  ADD COLUMN IF NOT EXISTS cupon_monto      numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS puntos_canjeados integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN mayorista_pedidos.cupon_monto      IS 'Descuento aplicado por el cupón de primera compra (CLP).';
COMMENT ON COLUMN mayorista_pedidos.puntos_canjeados IS 'Puntos Brotes Card canjeados en este pedido (1 punto = $1).';
