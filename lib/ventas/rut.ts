export function rutValido(v: string): boolean {
  const r = v.replace(/[^0-9kK]/g, '').toUpperCase()
  if (!/^\d{7,8}[\dK]$/.test(r)) return false
  let s = 0, f = 2
  for (let i = r.length - 2; i >= 0; i--) { s += Number(r[i]) * f; f = f === 7 ? 2 : f + 1 }
  const d = 11 - (s % 11)
  return r.slice(-1) === (d === 11 ? '0' : d === 10 ? 'K' : String(d))
}
export function rutFormato(v?: string | null): string {
  const r = (v || '').replace(/[^0-9kK]/g, '').toUpperCase()
  return r.length < 2 ? r : `${r.slice(0, -1).replace(/\B(?=(\d{3})+$)/g, '.')}-${r.slice(-1)}`
}
