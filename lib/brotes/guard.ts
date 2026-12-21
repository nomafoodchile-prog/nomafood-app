import { getServerSupabase } from '@/lib/supabase/auth-server'
import { createServerClient } from '@/lib/supabase/server'
import { ROL_SOCIO, MARCA_BROTES_LIKE, esRolSocio, decidirAccesoSocio } from './guard-core'

// ════════════════════════════════════════════════════════════════════════
//  Candado del portal del SOCIO (Brotes CRM) — se fuerza EN EL SERVIDOR.
//
//  Patrón idéntico al del portal chofer (lib/central/guard.ts + los endpoints
//  /api/portal/chofer/*):
//    1) getServerSupabase().auth.getUser() con la anon key valida el token real.
//    2) createServerClient() (service-role) lee el rol del profile (bypass RLS,
//       nunca bloquea por permisos de tabla).
//
//  CLAVE DE SEGURIDAD: el rol 'SocioBrotes' NO pertenece a ningún CENTRAL_ROLES
//  (no se agrega a lib/central/guard.ts ni a app/(central)/layout.tsx), así que
//  el socio NUNCA entra a la Central. Y como las APIs usan service-role (ignora
//  RLS), el límite de lo que ve se fuerza a mano: solo endpoints /api/portal/
//  brotes/*, solo-lectura, que devuelven agregados autorizados.
// ════════════════════════════════════════════════════════════════════════

// La lógica PURA de autorización vive en ./guard-core (sin imports de app), para
// poder testearla con `node --test` sin resolver el alias '@/' ni una sesión real.
export { ROL_SOCIO, MARCA_BROTES_LIKE, esRolSocio, decidirAccesoSocio }

export interface SocioCtx {
  userId: string | null
  esSocio: boolean
  db: ReturnType<typeof createServerClient>
}

/**
 * Identifica y autoriza al socio. Devuelve `esSocio=false` si no hay sesión o el
 * rol no es exactamente 'SocioBrotes'. Los endpoints deben cortar con 401/403.
 */
export async function getSocioBrotes(): Promise<SocioCtx> {
  const { data: { user } } = await getServerSupabase().auth.getUser()
  const db = createServerClient()
  if (!user) return { userId: null, esSocio: false, db }
  const { data: profile } = await db
    .from('profiles').select('role').eq('id', user.id).maybeSingle()
  const { esSocio } = decidirAccesoSocio({ userId: user.id, role: profile?.role as string | null })
  return { userId: user.id, esSocio, db }
}
