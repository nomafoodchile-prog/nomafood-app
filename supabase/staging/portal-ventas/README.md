# Ensayo del Portal de Ventas en un Supabase separado

Nunca usar el proyecto de producción. `1-base.sql` se niega a correr si el proyecto ya tiene tablas, `3` y `4` exigen la marca de ensayo, y `ensayo.mjs` rechaza las claves de producción.

| Paso | Dónde | Qué |
|---|---|---|
| 0 | **Producción**, SQL Editor | `0-comparar-produccion.sql`. Un solo SELECT: diferencias de estructura y si los costos son legibles. No muestra datos de clientes |
| 1 | Supabase | Crear un proyecto nuevo y vacío: `ventas-ensayo` |
| 2 | Ensayo, SQL Editor | `1-base.sql`, `2-rol.sql`, `3-portal.sql`, `4-datos-ficticios.sql`, uno por uno |
| 3 | Este computador | Completar `.env.ensayo.local` (no se sube a Git) |
| 4 | Este computador | `node supabase/staging/portal-ventas/ensayo.mjs usuarios` y luego `… probar` (necesita `PUPPETEER` y `CHROME`) |
| 5 | Teléfonos reales | Publicar la app de ensayo con HTTPS en un proyecto de Vercel **separado**, con las claves de ensayo |

Cuidado en el paso 5: subir esta rama al repo actual puede crear una vista previa de Vercel con las variables que el proyecto tenga configuradas. Revisarlas antes de hacer push.

Si el paso 0 muestra diferencias, corregir `supabase/test/portal-ventas/nucleo.sql`, correr `generar.mjs` y repetir las pruebas antes de seguir. `1-base.sql` cubre solo las tablas que usa el portal: otras pantallas de la Central no funcionarán en el ensayo.

`probar` crea visitas y pedidos: está pensado para correr una vez por instalación. Para repetirlo, usar un proyecto limpio.
