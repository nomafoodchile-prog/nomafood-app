# Contrato de datos del ORIGEN — Brotes CRM (motor de reparto 70/30)

> Pieza 1 del motor de origen. Este documento define **qué campos**, **en qué
> formato** y **dónde se inyecta** el origen de cada venta, para que el reparto
> 70/30 con el socio digital use datos reales (no heurística).
>
> El **lado RECEPTOR en la Central ya está implementado** (esta sesión del CRM).
> Lo que falta es que cada *fuente* (web retail y portal de ventas) **mande** el
> origen según este contrato. El portal de ventas de Vicente lo implementa su
> propia sesión; esta sesión NO lo toca.

---

## 1. Para qué sirve

El panel "Área Brotes / Socio" clasifica cada venta por **persona** (Alfonso /
Vicente / Naty / Orgánico) y por **canal** (Facebook / Instagram / Google /
TikTok / Terreno / Otro). Esa clasificación decide qué ventas de **clientes
nuevos** entran al 30% del socio. Hoy, sin origen, todo cae en
"Orgánico / Directo". Con este contrato, se llena solo.

## 2. Vocabulario canónico (lo que el clasificador reconoce)

El origen es **texto libre**, pero conviene usar estas palabras para que caiga
en el cubo correcto. El match es por *substring*, sin distinguir mayúsculas.

| Canal      | Palabras que lo activan                        |
|------------|------------------------------------------------|
| Facebook   | `facebook`, `fb`, `meta`                       |
| Instagram  | `instagram`, `ig`                              |
| Google     | `google`, `adwords`, `gads`, `gclid`           |
| TikTok     | `tiktok`                                        |
| Terreno    | `terreno`, `presencial`, `vendedor`, `feria`   |

| Persona    | Palabras que lo activan                         |
|------------|-------------------------------------------------|
| Alfonso    | `alfonso`; o pauta pagada: `facebook`/`fb`/`meta`/`google`/`ads`/`campa…` |
| Vicente    | `vicente`, `terreno`, `presencial`, `feria`     |
| Naty       | `naty`, `nataly`, `instagram`                   |
| Orgánico   | cualquier otra cosa / vacío                     |

**Formato recomendado:** `"<canal>:<persona>"`, p. ej. `terreno:vicente`,
`facebook:alfonso`, `instagram:naty`. Así quedan bien clasificados canal **y**
persona a la vez.

## 3. Fuente A — Retail (WooCommerce / brotesasiaticos.cl)  ✅ receptor listo

La web ya hace `POST /api/minorista/pedido`. Para atribuir, el payload debe
incluir **una** de estas tres formas (el receptor las acepta en este orden):

1. **WooCommerce Order Attribution nativo** (WooCommerce 8.5+): reenviar el
   `meta_data` del pedido tal cual. El receptor lee
   `_wc_order_attribution_utm_source`, `_wc_order_attribution_utm_campaign`, etc.
2. **Objeto `atribucion` explícito** en el body:
   ```json
   {
     "atribucion": {
       "source": "facebook", "medium": "paid", "campaign": "alfonso_dic",
       "content": "...", "term": "...", "source_type": "utm",
       "gclid": null, "fbclid": "...", "ctwa_clid": null, "visitor_id": "..."
     }
   }
   ```
3. **Campos `utm_*` sueltos** en el body: `utm_source`, `utm_medium`,
   `utm_campaign`, `utm_content`, `utm_term` (+ `gclid` / `fbclid` opcionales).

**Reglas que aplica el receptor (`lib/brotes/atribucion.ts` + `atribucion-store.ts`):**
- Solo cuenta como venta con **pago verificado** si el estado WooCommerce es
  `processing`/`completed`/`pagado`/`paid`. `cancelled`/`refunded`/`failed` → NO
  comisiona (riesgo "cancelado falso").
- Idempotente por `evento_key = wc:<order_id>:<estado>` (anti-duplicados).
- Pago verificado **sin** origen demostrable → `estado_atribucion = 'desconocida'`
  → **no** se atribuye al socio automáticamente (lo desconocido no se regala).
- Es **best-effort**: si las tablas `crm_*` aún no están aplicadas, el pedido se
  guarda igual y la atribución se omite con un warning (nunca rompe la web).

**Acción pendiente (no de esta sesión):** que la web/plugin (Masterwolf) reenvíe
el `meta_data` o los `utm_*`. Mientras tanto, los enlaces de campaña/bio deben
llevar `?utm_source=...&utm_campaign=...` para que WooCommerce los capture.

## 4. Fuente B — Portal de Ventas (Vicente / terreno)  → la implementa su sesión

Las ventas mayoristas toman el origen del **cliente**, no del pedido: la Central
ya lee `access_requests.origen` (campo existente) y lo clasifica con el
vocabulario de §2. El contrato para la sesión del portal de ventas es simple:

> **Al crear o aprobar un cliente/lead mayorista desde el portal de ventas,
> escribir `access_requests.origen` con un token canónico de §2.**

Ejemplos:
- Cliente captado por Vicente en terreno → `origen = "terreno:vicente"`.
- Cliente captado por Naty en Instagram → `origen = "instagram:naty"`.
- Cliente de una campaña de Alfonso → `origen = "facebook:alfonso"`.

No se requiere endpoint nuevo ni migración: el campo `access_requests.origen` ya
existe y el receptor (`lib/brotes/datos.ts`) ya lo lee. Si la sesión del portal
prefiere un endpoint dedicado para registrar origen de pedidos presenciales,
esta sesión del CRM puede exponer `POST /api/central/brotes/atribucion`
(a definir en conjunto); por ahora el campo del cliente es suficiente.

## 5. Override manual de gerencia (ya existe, no es parte del contrato)

Si gerencia necesita forzar/corregir la atribución de un pedido puntual, se usa
`crm_atribucion.atribuido_al_socio = true` (y opcionalmente `origen`). Eso tiene
prioridad y es auditable. Es el "escape hatch" humano, no el flujo normal.

---

### Resumen para coordinar

- **Mío (Central, HECHO):** recibir y guardar el origen minorista en
  `crm_atribucion` (idempotente, best-effort) + leer origen minorista/mayorista
  en `datos.ts` para encender los paneles por persona/canal.
- **Web retail (Masterwolf):** reenviar `meta_data`/`utm_*` a
  `/api/minorista/pedido`, o poner `utm_*` en los enlaces de campaña.
- **Portal de ventas (otra sesión):** escribir `access_requests.origen` con un
  token canónico de §2 al captar un cliente.
- **Requisito transversal:** aplicar las migraciones `crm_*` (0004/0006/0007)
  para que la escritura quede viva; hoy degrada con aviso.
