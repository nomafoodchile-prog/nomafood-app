'use client'
// Almacén temporal del teléfono (IndexedDB): borradores de visita con su foto y la
// última lectura de pantallas clave. Se separa por usuario y se borra al salir.
export interface Borrador {
  clave: string; usuario: string; cliente_id: string; cliente: string; actividad_id?: string; tipo?: string; iniciada_at: string
  lat?: number; lng?: number; precision_m?: number; foto?: Blob; foto_metodo?: 'camara_app' | 'camara_sistema'; foto_at?: string
  ofrecidos: string[]; interes: string[]; muestras: string[]; objeciones: string; observaciones: string; resultado: string; prox_tipo: string; prox_fecha: string
  listo: boolean; error?: string
}
let abierta: Promise<IDBDatabase> | null = null
const abrir = () => abierta ??= new Promise((ok, mal) => {
  const r = indexedDB.open('brotes-ventas', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('borradores', { keyPath: 'clave' }); r.result.createObjectStore('lecturas') }
  r.onsuccess = () => ok(r.result); r.onerror = () => { abierta = null; mal(r.error) }
})
async function op<T>(t: string, modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise((ok, mal) => { const tx = db.transaction(t, modo), r = f(tx.objectStore(t)); tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => mal(tx.error) })
}
export const guardarBorrador = (b: Borrador) => op('borradores', 'readwrite', s => s.put(b))
export const leerBorrador = (k: string) => op<Borrador | undefined>('borradores', 'readonly', s => s.get(k))
export const borrarBorrador = (k: string) => op('borradores', 'readwrite', s => s.delete(k))
export const borradores = async (u: string) => (await op<Borrador[]>('borradores', 'readonly', s => s.getAll())).filter(b => b.usuario === u)
export const guardarLectura = (k: string, v: unknown) => op('lecturas', 'readwrite', s => s.put(v, k)).catch(() => {})
export const leerLectura = (k: string) => op<unknown>('lecturas', 'readonly', s => s.get(k)).catch(() => undefined)
export async function limpiarTodo() { await op('borradores', 'readwrite', s => s.clear()); await op('lecturas', 'readwrite', s => s.clear()) }
