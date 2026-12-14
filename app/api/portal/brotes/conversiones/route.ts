import { NextRequest, NextResponse } from 'next/server'
import { getSocioBrotes } from '@/lib/brotes/guard'
import { leerAcuerdoVigente, reunirVentasBrotes } from '@/lib/brotes/datos'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Enmascara el nombre del cliente para no exponer PII completa al socio.
function enmascarar(nombre: string | null): string {
  const n = String(nombre || '').trim()
  if (!n) return 'Cliente'
  const partes = n.split(/\s+/)
  const primero = partes[0]
  const inicial = partes.length > 1 ? partes[partes.length - 1][0] + '.' : ''
  return `${primero} ${inicial}`.trim()
}

// GET /api/portal/brotes/conversiones?desde&hasta
// Ventas verificadas atribuidas a clientes NUEVOS (1ª compra). SOLO-LECTURA.
export async function GET(req: NextRequest) {
  const { esSocio, db } = await getSocioBrotes()
  if (!esSocio) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')

  const acuerdo = await leerAcuerdoVigente(db)
  const agg = await reunirVentasBrotes(db, { desde, hasta, acuerdo })

  const conversiones = agg.conversiones
    .slice()
    .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
    .map(v => ({
      fuente: v.fuente,
      numero: v.numero,
      fecha: v.fecha ? v.fecha.slice(0, 10) : null,
      cliente: enmascarar(v.clienteNombre),
      canal: v.origen || 'sin dato',
      monto: v.monto,
    }))

  return NextResponse.json({
    ok: true,
    periodo: { desde, hasta },
    total: conversiones.length,
    montoTotal: agg.ventasElegiblesMonto,
    conversiones,
  })
}
