import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { DATOS_TRANSFERENCIA } from '@/lib/transferencia'

const ES_UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/
const TIPOS_INTERNOS = ['materia_prima', 'envase_insumo', 'preelaboracion']
const MAX_CANTIDAD = 100000

// POST /api/portal/mayoristas/[token]/pedido
// Crea un pedido y genera la preferencia de pago en Mercado Pago
export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } }
) {
  try {
    const supabase = createServerClient()
    const body = await req.json()
    // body.items = [{ producto_id, cantidad }] — cualquier precio, SKU o unidad que llegue se ignora
    // body.notas, body.fecha_entrega_req, body.direccion_entrega

    // Validar mayorista
    const { data: mayorista } = await supabase
      .from('mayoristas')
      .select('id, nombre, empresa, email, descuento_pct, marca')
      .eq('token', params.token)
      .eq('activo', true)
      .single()

    if (!mayorista) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Interruptor de pedidos POR MARCA (marcha blanca). Por defecto BLOQUEADO:
    // Brotes usa 'pedidos_habilitados_brotes', NOMMA 'pedidos_habilitados'.
    const claveSwitch = (mayorista as { marca?: string }).marca === 'Brotes Asiáticos'
      ? 'pedidos_habilitados_brotes' : 'pedidos_habilitados'
    const { data: cfgPed } = await supabase
      .from('app_config').select('valor').eq('clave', claveSwitch).maybeSingle()
    if (cfgPed?.valor !== 'true') {
      return NextResponse.json(
        { error: 'El portal aún no está habilitado para pedidos. ¡Muy pronto podrás comprar!' },
        { status: 403 }
      )
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'El carrito está vacío' }, { status: 400 })
    }

    // Del navegador solo se aceptan producto_id y cantidad. Un producto repetido
    // se suma en una sola línea (si no, cada línea pasaría la validación de stock).
    const cantidades = new Map<string, number>()
    const noDisponibles: string[] = []
    for (const it of body.items) {
      const cantidad = typeof it?.cantidad === 'string' ? Number(it.cantidad) : it?.cantidad
      if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_CANTIDAD) {
        return NextResponse.json({ error: 'Revisa las cantidades: deben ser números enteros mayores a cero.' }, { status: 400 })
      }
      const id = String(it.producto_id || '').toLowerCase()
      if (!ES_UUID.test(id)) { noDisponibles.push(String(it.producto_nombre || 'Producto').slice(0, 80)); continue }
      cantidades.set(id, (cantidades.get(id) || 0) + cantidad)
    }

    // Precio, nombre, SKU y unidad salen SIEMPRE de products, con las mismas reglas
    // del catálogo del portal (GET /api/portal/mayoristas/[token]).
    const { data: productos, error: prodErr } = await supabase
      .from('products')
      .select('id, nombre, sku, unidad, precio, stock_actual, modalidad_produccion, tipo_producto')
      .in('id', Array.from(cantidades.keys()))
      .eq('activo', true)
      .eq('visible_catalogo', true)
      .eq('marca', (mayorista as { marca?: string }).marca || 'NOMMA FOOD')
    if (prodErr) throw prodErr
    const vendibles = new Map((productos || [])
      .filter((p: any) => !TIPOS_INTERNOS.includes(String(p.tipo_producto)) && Number(p.precio) > 0)
      .map((p: any) => [String(p.id), p]))
    for (const it of body.items) {
      const id = String(it.producto_id || '').toLowerCase()
      if (cantidades.has(id) && !vendibles.has(id)) noDisponibles.push(String(it.producto_nombre || 'Producto').slice(0, 80))
    }
    if (noDisponibles.length) {
      return NextResponse.json(
        { error: `Ya no disponible en tu catálogo: ${Array.from(new Set(noDisponibles)).join(', ')}. Quítalo del carrito e intenta de nuevo.` },
        { status: 409 },
      )
    }

    // Validar stock disponible ANTES de crear el pedido (evita vender sin stock)
    const descPct = mayorista.descuento_pct || 0
    const faltantes: string[] = []
    const items = Array.from(cantidades, ([id, cantidad]) => {
      const p = vendibles.get(id)
      const disp = Number(p.stock_actual) || 0
      // Productos "contra pedido" se producen a pedido → no se limitan por stock.
      if (String(p.modalidad_produccion) !== 'contra_pedido' && disp < cantidad) {
        faltantes.push(`${p.nombre} (quedan ${Math.max(0, disp)})`)
      }
      const precio_lista = Number(p.precio)
      return {
        producto_id:     String(p.id),
        producto_nombre: String(p.nombre),
        producto_sku:    p.sku || null,
        unidad:          p.unidad || 'un',
        cantidad,
        precio_lista,
        precio_final:    Number((precio_lista * (1 - descPct / 100)).toFixed(2)),
      }
    })
    if (faltantes.length) {
      return NextResponse.json(
        { error: `Sin stock suficiente: ${faltantes.join(', ')}. Ajusta las cantidades e intenta de nuevo.` },
        { status: 409 },
      )
    }

    // Calcular totales
    const IVA_PCT = 19
    // Pedido mínimo por marca (neto de productos): Brotes $100.000, NOMMA $80.000
    const esBrotes = (mayorista as { marca?: string }).marca === 'Brotes Asiáticos'
    const MINIMO_NETO = esBrotes ? 100000 : 80000
    const DESPACHO    = 3500    // Costo de despacho RM (neto)
    const subtotal   = items.reduce((s: number, i: any) => s + i.precio_lista * i.cantidad, 0)
    const descuento  = items.reduce((s: number, i: any) => s + (i.precio_lista - i.precio_final) * i.cantidad, 0)
    const netoProd   = items.reduce((s: number, i: any) => s + i.precio_final * i.cantidad, 0)

    // Bloqueo de pedido mínimo (server-side: no se puede saltar desde el front)
    if (netoProd < MINIMO_NETO) {
      return NextResponse.json(
        { error: `El pedido mínimo es de $${MINIMO_NETO.toLocaleString('es-CL')} neto. Agrega más productos para continuar.` },
        { status: 400 }
      )
    }

    const despacho   = DESPACHO                            // $3.500 IVA incluido (monto fijo al total)
    const iva        = Math.round(netoProd * IVA_PCT / 100)  // IVA solo sobre productos
    const total      = Number((netoProd + iva + despacho).toFixed(2))  // + despacho = BRUTO a cobrar

    // Crear pedido en Supabase
    // Método de pago elegido en el checkout ('transferencia' o 'mercadopago')
    const metodoPago = body.metodo_pago === 'transferencia' ? 'transferencia' : 'mercadopago'

    // Si el checkout no trae dirección, HEREDA la del cliente (ficha mayorista o
    // su dirección guardada aprobada), para que el pedido no quede sin dirección.
    let dirCliente: string | null = null
    let telCliente: string | null = null
    {
      const { data: md } = await supabase.from('mayoristas').select('direccion, telefono').eq('id', mayorista.id).maybeSingle()
      dirCliente = (md as { direccion?: string } | null)?.direccion || null
      telCliente = (md as { telefono?: string } | null)?.telefono || null
    }
    if (!dirCliente) {
      const { data: dd } = await supabase.from('mayorista_direcciones')
        .select('direccion, telefono').eq('mayorista_id', mayorista.id).eq('estado', 'aprobada').eq('activo', true)
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (dd) { dirCliente = dirCliente || (dd as any).direccion || null; telCliente = telCliente || (dd as any).telefono || null }
    }
    const direccionFinal = (body.direccion_entrega && String(body.direccion_entrega).trim()) || dirCliente || null

    const pedidoBase = {
      mayorista_id:       mayorista.id,
      estado:             'pendiente_pago', // se confirma (pagado) al aprobar MP o al confirmar la transferencia
      subtotal:           Number(subtotal.toFixed(2)),
      descuento_monto:    Number(descuento.toFixed(2)),
      neto:               Number(netoProd.toFixed(2)),
      despacho:           despacho,
      iva:                iva,
      total:              total,
      notas:              body.notas || null,
      fecha_entrega_req:  body.fecha_entrega_req || null,
      direccion_entrega:  direccionFinal,
      telefono_entrega:   telCliente || null,
    }

    // Insert resiliente: si la columna metodo_pago aún no existe (SQL no corrido),
    // reintenta sin ella para no bloquear la compra.
    let { data: pedido, error: pErr } = await supabase
      .from('mayorista_pedidos')
      .insert({ ...pedidoBase, metodo_pago: metodoPago })
      .select()
      .single()
    if (pErr) {
      const retry = await supabase.from('mayorista_pedidos').insert(pedidoBase).select().single()
      pedido = retry.data; pErr = retry.error
    }

    if (pErr || !pedido) throw pErr || new Error('Error al crear pedido')

    // Insertar líneas
    const lineItems = items.map((item: any) => ({
      pedido_id:       pedido.id,
      producto_id:     item.producto_id || null,
      producto_nombre: item.producto_nombre,
      producto_sku:    item.producto_sku || null,
      unidad:          item.unidad || 'un',
      cantidad:        item.cantidad,
      precio_lista:    item.precio_lista,
      precio_final:    item.precio_final,
    }))

    await supabase.from('mayorista_pedido_items').insert(lineItems)

    // Transferencia bancaria: no se crea preferencia MP. El pedido queda
    // "pendiente_pago" hasta que NOMMA confirme la transferencia en el Central.
    if (metodoPago === 'transferencia') {
      return NextResponse.json({
        ok:            true,
        pedido_id:     pedido.id,
        numero:        pedido.numero_pedido,
        total:         pedido.total,
        metodo:        'transferencia',
        transferencia: DATOS_TRANSFERENCIA,
      })
    }

    // Crear preferencia Mercado Pago
    // Usamos el origen real de la petición para que el cliente vuelva al MISMO
    // despliegue desde el que compró (evita back_urls rotas). NEXT_PUBLIC_SITE_URL
    // solo manda si está explícitamente configurada (dominio de producción).
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin
    const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN || process.env.MERCADOPAGO_ACCESS_TOKEN

    if (accessToken) {
      try {
        const mpItems = items.map((item: any) => ({
          id:          item.producto_id || item.producto_sku || 'prod',
          title:       item.producto_nombre,
          quantity:    Number(item.cantidad),
          unit_price:  Number(item.precio_final),   // precio neto por unidad
          currency_id: 'CLP',
        }))
        // Línea de despacho (RM)
        if (despacho > 0) {
          mpItems.push({
            id:          'despacho',
            title:       'Despacho (RM)',
            quantity:    1,
            unit_price:  despacho,
            currency_id: 'CLP',
          })
        }
        // Línea de IVA para que el cobro total sea el BRUTO (neto + IVA 19%)
        if (iva > 0) {
          mpItems.push({
            id:          'iva-19',
            title:       'IVA 19%',
            quantity:    1,
            unit_price:  iva,
            currency_id: 'CLP',
          })
        }

        const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type':  'application/json',
          },
          body: JSON.stringify({
            items: mpItems,
            payer: {
              name:  mayorista.nombre,
              email: mayorista.email || '',
            },
            external_reference: pedido.id,
            statement_descriptor: 'BROTES ASIATICOS',
            back_urls: {
              success: `${baseUrl}/portal/mayoristas/${params.token}/confirmacion?pedido=${pedido.id}&status=success`,
              failure: `${baseUrl}/portal/mayoristas/${params.token}/confirmacion?pedido=${pedido.id}&status=failure`,
              pending: `${baseUrl}/portal/mayoristas/${params.token}/confirmacion?pedido=${pedido.id}&status=pending`,
            },
            auto_return: 'approved',
            notification_url: `${baseUrl}/api/portal/mayoristas/webhook`,
          }),
        })

        if (mpRes.ok) {
          const mpData = await mpRes.json()
          await supabase
            .from('mayorista_pedidos')
            .update({
              mp_preference_id: mpData.id,
              mp_init_point:    mpData.init_point,
            })
            .eq('id', pedido.id)

          return NextResponse.json({
            ok:         true,
            pedido_id:  pedido.id,
            numero:     pedido.numero_pedido,
            total:      pedido.total,
            init_point: mpData.init_point,
          })
        }
      } catch (mpErr) {
        console.error('[mayoristas/pedido] MP error:', mpErr)
        // Continúa sin pago — el pedido queda creado
      }
    }

    // Sin Mercado Pago configurado: retornar pedido sin link de pago
    return NextResponse.json({
      ok:        true,
      pedido_id: pedido.id,
      numero:    pedido.numero_pedido,
      total:     pedido.total,
      init_point: null,
    })
  } catch (e) {
    console.error('[portal/mayoristas/pedido] POST error:', e)
    return NextResponse.json({ error: 'Error al crear pedido' }, { status: 500 })
  }
}
