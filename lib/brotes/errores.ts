// Helper compartido para los endpoints de escritura del Brotes CRM.
// Detecta el caso "la tabla crm_* todavía no existe en la base" (migraciones
// 0004–0008 sin aplicar) para degradar con un aviso claro en vez de un 500.

export function tablaFaltante(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  // 42P01 = undefined_table (Postgres) · PGRST205 = tabla ausente en el schema cache
  return code === '42P01' || code === 'PGRST205' ||
    /does not exist|could not find the table|schema cache/.test(msg)
}

export const MSG_PENDIENTE_MIGRACION =
  'Las tablas del CRM todavía no están habilitadas en la base. Aplica las migraciones 0005–0008 (con tu OK) para activar esta acción.'
