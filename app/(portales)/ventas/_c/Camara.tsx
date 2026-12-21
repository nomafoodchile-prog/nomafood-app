'use client'
import { useEffect, useRef, useState } from 'react'
import { Camera, RotateCcw } from 'lucide-react'
import { Aviso, boton, boton2 } from './ui'

const LADO = 1600
function aJpeg(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const e = Math.min(1, LADO / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * e); c.height = Math.round(h * e)
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)   // redibujar también elimina metadatos EXIF
  return new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('No se pudo procesar la foto')), 'image/jpeg', 0.78))
}
// Cámara dentro de la app: no pasa por la galería. Si el teléfono la bloquea, se usa
// la cámara del sistema y la evidencia queda marcada como "camara_sistema".
export function Camara({ foto, onFoto }: { foto?: Blob; onFoto: (b: Blob, m: 'camara_app' | 'camara_sistema') => void }) {
  const video = useRef<HTMLVideoElement>(null), flujo = useRef<MediaStream | null>(null), [activa, setActiva] = useState(false), [respaldo, setRespaldo] = useState(false), [error, setError] = useState(''), [url, setUrl] = useState('')
  const cerrar = () => { flujo.current?.getTracks().forEach(t => t.stop()); flujo.current = null; setActiva(false) }
  useEffect(() => cerrar, [])
  useEffect(() => { if (!foto) { setUrl(''); return } const u = URL.createObjectURL(foto); setUrl(u); return () => URL.revokeObjectURL(u) }, [foto])
  useEffect(() => { if (activa && video.current && flujo.current) { video.current.srcObject = flujo.current; video.current.play().catch(() => {}) } }, [activa])
  async function abrir() {
    setError('')
    try { flujo.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false }); setActiva(true) } catch { setRespaldo(true) }
  }
  async function tomar() { const v = video.current; if (!v?.videoWidth) return; try { onFoto(await aJpeg(v, v.videoWidth, v.videoHeight), 'camara_app'); cerrar() } catch (e) { setError((e as Error).message) } }
  async function delSistema(f?: File) {
    if (!f) return
    if (Date.now() - f.lastModified > 10 * 60000) return setError('Esa foto no es de este momento. Toma una nueva en el local.')
    try { const b = await createImageBitmap(f); onFoto(await aJpeg(b, b.width, b.height), 'camara_sistema'); setRespaldo(false); setError('') } catch { setError('No pudimos leer la foto. Intenta de nuevo.') }
  }
  return <div className="space-y-3">
    {activa && <><video ref={video} playsInline muted className="aspect-[3/4] w-full rounded-2xl bg-black object-cover" /><button type="button" className={boton} onClick={tomar}><Camera size={20} />Tomar fotografía</button></>}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {!activa && url && <img src={url} alt="Fotografía tomada" className="max-h-80 w-full rounded-2xl object-cover" />}
    {!activa && !respaldo && <button type="button" className={url ? boton2 : boton} onClick={abrir}>{url ? <><RotateCcw size={18} />Repetir fotografía</> : <><Camera size={20} />Abrir cámara</>}</button>}
    {!activa && respaldo && <><Aviso tono="ambar">No pudimos abrir la cámara dentro de la app. Revisa el permiso, o usa la cámara del teléfono.</Aviso><label className={boton}><Camera size={20} />Usar cámara del teléfono<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={e => delSistema(e.target.files?.[0])} /></label></>}
    <Aviso>{error}</Aviso></div>
}
