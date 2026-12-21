import { createServerClient } from '@/lib/supabase/server'

// Motor de beneficios del portal mayorista Brotes.
// Reglas (confirmadas con la dueña):
//  - Cupón de PRIMERA COMPRA: 10% automático, SOLO clientes nuevos (sin ningún
//    pedido pagado/en ruta/entregado). Se aplica sobre el neto de productos.
//  - CANJE de puntos Brotes Card: 1 punto = $1, desde 10.000 pts. Reduce el total.
//  - NO combinables: un solo beneficio por pedido (el canje tiene prioridad si
//    el cliente lo pide; si no pide canje y es nuevo, se aplica el cupón).

type DB = ReturnType<typeof createServerClient>

export const CUPON_PRIMERA_COMPRA_PCT = 10
export const META_CANJE = 10000          // mínimo de puntos para poder canjear
export const PUNTOS_RATE = 0.01          // se acumula 1% del neto (bono de recompra)
export const VALOR_PUNTO = 1             // 1 punto = $1

// Estados que cuentan como "el cliente YA compró" (deja de ser nuevo).
const ESTADOS_COMPRA = ['pagado', 'en_ruta', 'entregado']

// ¿El cliente no tiene ninguna compra real todavía? → elegible al cupón.
export async function esClienteNuevo(db: DB, mayoristaId: string): Promise<boolean> {
  const { data } = await db
    .from('mayorista_pedidos')
    .select('id')
    .eq('mayorista_id', mayoristaId)
    .in('estado', ESTADOS_COMPRA)
    .limit(1)
  return !data || data.length === 0
}

// Puntos disponibles (entregados) y pendientes (en curso), ya descontando lo canjeado.
// `puntos_canjeados` puede no existir aún como columna: PostgREST devuelve [] en
// silencio → canjeados = 0 (seguro: el canje en el checkout es a prueba de fallos).
export async function calcularPuntos(
  db: DB,
  mayoristaId: string,
): Promise<{ disponibles: number; pendientes: number; canjeados: number }> {
  const { data: pts } = await db
    .from('mayorista_pedidos')
    .select('estado, neto, total')
    .eq('mayorista_id', mayoristaId)
    .neq('estado', 'borrador')
    .neq('estado', 'cancelado')

  let ganadosDisp = 0
  let pendientes = 0
  for (const p of pts || []) {
    const base = Number((p as { neto?: number }).neto) || Number((p as { total?: number }).total) || 0
    const v = Math.floor(base * PUNTOS_RATE)
    if ((p as { estado?: string }).estado === 'entregado') ganadosDisp += v
    else pendientes += v
  }

  const { data: cj } = await db
    .from('mayorista_pedidos')
    .select('puntos_canjeados')
    .eq('mayorista_id', mayoristaId)
    .neq('estado', 'cancelado')
  let canjeados = 0
  for (const r of cj || []) canjeados += Number((r as { puntos_canjeados?: number }).puntos_canjeados) || 0

  return { disponibles: Math.max(0, ganadosDisp - canjeados), pendientes, canjeados }
}
