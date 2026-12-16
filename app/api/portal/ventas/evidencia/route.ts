import { NextRequest, NextResponse } from 'next/server'
import { createHash, randomUUID } from 'node:crypto'
import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const BUCKET = 'ven-evidencias'
const MAX = 3 * 1024 * 1024
const num = (v: FormDataEntryValue | null) => (v && Number.isFinite(Number(v)) ? Number(v) : null)

// POST → guarda la foto de una visita. El permiso lo decide la base con la sesión
// del vendedor; el service-role solo escribe el archivo ya autorizado.
export async function POST(req: NextRequest) {
  const fd = await req.formData().catch(() => null)
  const file = fd?.get('file'), actividad = String(fd?.get('actividad_id') || '')
  if (!fd || !(file instanceof Blob) || !actividad) return NextResponse.json({ error: 'Falta la fotografía' }, { status: 400 })
  if (file.size > MAX) return NextResponse.json({ error: 'La fotografía es demasiado pesada' }, { status: 413 })
  const bytes = Buffer.from(await file.arrayBuffer())
  if (bytes.length < 1000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return NextResponse.json({ error: 'El archivo no es una fotografía válida' }, { status: 400 })
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  const { data: ok, error } = await getServerSupabase().rpc('ven_evidencia_puede', { p_actividad: actividad, p_sha: sha256 })
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 409 })
  if (ok.repetida) return NextResponse.json({ ok: true, id: ok.evidencia_id, repetida: true })

  const db = createServerClient()
  const path = `${ok.tenant_id}/${actividad}/${randomUUID()}.jpg`
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg' })
  if (up.error) return NextResponse.json({ error: 'No se pudo guardar la fotografía. Reintenta.' }, { status: 502 })
  const cap = new Date(String(fd.get('capturada_at') || ''))
  const { data, error: e2 } = await db.from('ven_evidencias').insert({
    tenant_id: ok.tenant_id, actividad_id: actividad, cliente_id: ok.cliente_id, miembro_id: ok.miembro_id, path, sha256, mime: 'image/jpeg', bytes: bytes.length,
    metodo: fd.get('metodo') === 'camara_app' ? 'camara_app' : 'camara_sistema', capturada_at: isNaN(cap.getTime()) ? null : cap.toISOString(), lat: num(fd.get('lat')), lng: num(fd.get('lng')),
  }).select('id').single()
  if (e2) { await db.storage.from(BUCKET).remove([path]); return NextResponse.json({ error: 'No se pudo registrar la fotografía. Reintenta.' }, { status: 500 }) }
  return NextResponse.json({ ok: true, id: data.id })
}

// GET ?id= → entrega la imagen solo si el usuario puede ver a ese cliente.
export async function GET(req: NextRequest) {
  const { data: path, error } = await getServerSupabase().rpc('ven_evidencia', { p_id: req.nextUrl.searchParams.get('id') })
  if (error || !path) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  const { data } = await createServerClient().storage.from(BUCKET).download(path)
  if (!data) return NextResponse.json({ error: 'No encontrada' }, { status: 404 })
  return new NextResponse(await data.arrayBuffer(), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
}
