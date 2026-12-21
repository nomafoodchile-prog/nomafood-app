// Quita las columnas de costo/margen de una fila antes de enviarla a un rol que
// no debe verlas. Mismo patrón que supabase/migrations/costos-productos.
export function sinCostos(fila: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fila).filter(([col]) => !/cost|margen/i.test(col)))
}
