import type { createServerClient } from '@/lib/supabase/server'

// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Resolución de deducciones económicas con ESTADOS (Bloque F).
//
//  Regla dura (gerencia): NO inventar costos. Un valor DESCONOCIDO ≠ 0.
//  Mientras una deducción OBLIGATORIA esté 'pendiente' (sin valor confirmado),
//  la liquidación del período es PROVISIONAL/INCOMPLETA: se puede ver, pero NO
//  aprobar ni pagar.
//
//  Estados por deducción: pendiente | no_aplicable | estimado | confirmado.
//  - pendiente    → valor desconocido (no suma; si es obligatoria → provisional)
//  - no_aplicable → el acuerdo declara que no corresponde (no suma, no bloquea)
//  - estimado     → valor provisional cargado a mano (suma, pero el período
//                   sigue PROVISIONAL si alguna obligatoria no está 'confirmado')
//  - confirmado   → valor definitivo (suma, no bloquea)
// ════════════════════════════════════════════════════════════════════════

type DB = ReturnType<typeof createServerClient>

export type EstadoDeduccion = 'pendiente' | 'no_aplicable' | 'estimado' | 'confirmado'

export interface TipoDeduccion {
  codigo: string
  nombre: string
  obligatoria: boolean
  modo: 'monto' | 'pct_ventas'
  orden: number
}

// Catálogo por defecto (refleja la migración 0005). Se usa si la tabla aún no
// existe, para que el cálculo funcione en revisión sin BD.
export const CATALOGO_DEDUCCIONES: TipoDeduccion[] = [
  { codigo: 'costo_producto',    nombre: 'Costo real de producto por venta (COGS)', obligatoria: true,  modo: 'monto',      orden: 10 },
  { codigo: 'cogs_historico',    nombre: 'Costo histórico de fabricación',           obligatoria: false, modo: 'monto',      orden: 20 },
  { codigo: 'comision_mp',       nombre: 'Comisión MercadoPago',                     obligatoria: true,  modo: 'pct_ventas', orden: 30 },
  { codigo: 'comision_pasarela', nombre: 'Comisión de otras pasarelas',              obligatoria: false, modo: 'pct_ventas', orden: 40 },
  { codigo: 'despacho_real',     nombre: 'Costo real de despacho',                   obligatoria: true,  modo: 'monto',      orden: 50 },
  { codigo: 'iva',               nombre: 'IVA según metodología aprobada',           obligatoria: false, modo: 'monto',      orden: 60 },
  { codigo: 'devolucion',        nombre: 'Devoluciones',                             obligatoria: false, modo: 'monto',      orden: 70 },
  { codigo: 'contracargo',       nombre: 'Contracargos',                             obligatoria: false, modo: 'monto',      orden: 80 },
  { codigo: 'otra',              nombre: 'Otra deducción autorizada',                obligatoria: false, modo: 'monto',      orden: 90 },
]

export interface LineaDeduccion {
  codigo: string
  nombre: string
  obligatoria: boolean
  estado: EstadoDeduccion
  montoCLP: number           // 0 si pendiente/no_aplicable
  bloquea: boolean           // obligatoria y sin confirmar/estimar/no_aplicar
}

export interface ResolucionDeducciones {
  lineas: LineaDeduccion[]
  totalConocido: number       // suma de estimado + confirmado (costos operativos)
  obligatoriasPendientes: string[]  // códigos que faltan por resolver
  provisional: boolean        // true si falta alguna obligatoria por confirmar
  completa: boolean           // todas las obligatorias en 'confirmado'
}

function calcMonto(modo: TipoDeduccion['modo'], valor: number, ventasElegibles: number): number {
  return modo === 'pct_ventas' ? Math.round(ventasElegibles * valor) : Math.round(valor)
}

/**
 * Resuelve las deducciones del período. Lee crm_deduccion_tipos + crm_deducciones
 * si existen; si no, usa el catálogo por defecto con todo en 'pendiente'.
 * NUNCA asume 0 para una obligatoria desconocida → la marca como bloqueante.
 */
export async function resolverDeducciones(
  db: DB,
  opts: { desde?: string | null; hasta?: string | null; ventasElegibles: number },
): Promise<ResolucionDeducciones> {
  // Catálogo
  let catalogo = CATALOGO_DEDUCCIONES
  try {
    const { data } = await db.from('crm_deduccion_tipos').select('codigo, nombre, obligatoria, modo, orden').eq('activo', true)
    if (data && data.length) {
      catalogo = data.map(d => ({ codigo: d.codigo, nombre: d.nombre, obligatoria: !!d.obligatoria, modo: (d.modo === 'pct_ventas' ? 'pct_ventas' : 'monto') as TipoDeduccion['modo'], orden: d.orden ?? 100 }))
        .sort((a, b) => a.orden - b.orden)
    }
  } catch { /* tabla no existe: usa default */ }

  // Valores cargados por período
  const porTipo = new Map<string, { estado: EstadoDeduccion; valor: number | null }>()
  try {
    let q = db.from('crm_deducciones').select('tipo, estado, valor, periodo_desde, periodo_hasta, created_at').order('created_at', { ascending: false })
    if (opts.desde) q = q.lte('periodo_desde', opts.hasta || opts.desde)
    const { data } = await q
    for (const row of data || []) {
      if (porTipo.has(row.tipo)) continue // ya tomamos la más reciente
      porTipo.set(row.tipo, { estado: (row.estado as EstadoDeduccion) || 'pendiente', valor: row.valor != null ? Number(row.valor) : null })
    }
  } catch { /* tabla no existe: todo pendiente */ }

  const lineas: LineaDeduccion[] = catalogo.map(t => {
    const r = porTipo.get(t.codigo)
    const estado: EstadoDeduccion = r?.estado || 'pendiente'
    const conocido = (estado === 'estimado' || estado === 'confirmado') && r?.valor != null
    const montoCLP = conocido ? calcMonto(t.modo, Number(r!.valor), opts.ventasElegibles) : 0
    const bloquea = t.obligatoria && estado !== 'confirmado' && estado !== 'estimado' && estado !== 'no_aplicable'
    return { codigo: t.codigo, nombre: t.nombre, obligatoria: t.obligatoria, estado, montoCLP, bloquea }
  })

  const totalConocido = lineas.reduce((a, l) => a + l.montoCLP, 0)
  const obligatoriasPendientes = lineas.filter(l => l.bloquea).map(l => l.codigo)
  const provisional = lineas.some(l => l.obligatoria && l.estado !== 'confirmado' && l.estado !== 'no_aplicable')
  const completa = lineas.filter(l => l.obligatoria).every(l => l.estado === 'confirmado' || l.estado === 'no_aplicable')

  return { lineas, totalConocido, obligatoriasPendientes, provisional, completa }
}
