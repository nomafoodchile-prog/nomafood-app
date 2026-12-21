# COMPLETED — entregas con evidencia

## 2026-12-16 — Seguridad: nadie puede cambiar su propio rol (rama `fix/costos-productos-rol`)
- REEMPLAZADA: cerrado en producción con `seguridad-roles/` de `feature/portal-ventas`; no aplicar esta versión.
- Riesgo confirmado en producción. Migración, pasos y reversa: `supabase/migrations/profiles-rol/README.md`. No requiere desplegar código.
- Evidencia: `supabase/test/profiles-rol/pruebas.mjs` → 13/13.

## 2026-12-16 — Seguridad: costos y márgenes de productos (rama `fix/costos-productos-rol`, NO desplegada, SQL NO aplicado)
- Costos y márgenes de `products` fuera del alcance del navegador; la ficha se lee por `GET /api/central/productos` con control de rol. Detalle, orden de aplicación y reversa: `supabase/migrations/costos-productos/README.md`.
- Recetas: costos fuera del navegador y fórmulas cerradas a mayorista y chofer (`0002_restringir_recetas.sql`, ficha por `GET /api/central/recetas`).
- Evidencia: `supabase/test/costos-productos/pruebas.mjs`, `tsc` y `next build`.

## 2026-12-16 — Seguridad: accesos y precios mayoristas (rama `fix/seguridad-accesos-precios`, NO desplegada)
- `api/mayoristas/crear-cuenta` y `enviar-acceso` exigen sesión con rol interno (401/403). `reenviar-acceso` y `set-password` no cambian: son públicos a propósito y no entregan enlaces / exigen token de un uso.
- `api/portal/mayoristas/[token]/pedido`: precio, nombre, SKU y unidad salen de `products`; del navegador solo se usan `producto_id` y `cantidad`. Firma y respuesta iguales.
- Evidencia: `node supabase/test/seguridad-mayoristas/pruebas.mjs` → 48/48 (el código anterior: 15/48). `tsc` y `next build` sin errores. Compatible con `feature/portal-ventas` (unión probada).

## 2026-11-20 — Fase Cero SaaS (memoria + auditoría)
- **A/B** Comparación de ramas + fuente canónica (`feature/portal-chofer`). Evidencia: `git worktree list`, `git rev-list` (fresh 0↑/44↓). Detalle en `SESSION_HANDOFF.md`.
- **F** Capa de memoria creada: `CLAUDE.md`, `project/{ACTIVE_TASK,BACKLOG,BLOCKERS,SESSION_HANDOFF,COMPLETED}.md`. Conectada a los 64 docs sin duplicar.
- **C/D/E/G/H/I/J** redactados (en BACKLOG/BLOCKERS/SESSION_HANDOFF), apoyados en los docs maestros existentes (`docs/system`, `docs/security`, `docs/saas`).
- Síntesis de auditoría de los 38 docs (vía subagente Explore) incorporada a estos archivos.

## Sesión 2026-11-15 → 17 (previo a Fase Cero) — mejoras a la Central
Rama `feature/portal-chofer`, verificadas en vivo:
- Proyección de ventas + **detalle de deudas** desglosado (app_config).
- Fix bucket `comprobantes` (estaba privado → público); recuperado comprobante.
- Correo "pago confirmado" correcto al confirmar pago (antes mandaba "pedido recibido").
- Rename visible **"Aldea Vegetal" → "Brotes Asian Street"** (módulo + 3 locales).
- **Caja** alimentada por pedidos minoristas pagados (sincronizar) — 98 pedidos en caja.
- **#9** comprobante de pago del cliente → central (portal cuenta + Central Pedidos).
- **Dashboard real** (reemplazó datos demo) + eliminación de 4 pantallas demo huérfanas + 6 filas demo en BD (3 clientes, 1 receta, 2 pedidos).
- **Alerta de pedidos minorista** (badge+sonido) — colaboración con sesión "Fase A de Brotes": endpoint server-side (conteo) + RLS `minorista_pedidos_admin_all` + realtime (doble capa de seguridad). Verificado en vivo 0→1.
- Commits relevantes hasta `28b4f40` en origin/feature/portal-chofer.
