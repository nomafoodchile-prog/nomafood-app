// ════════════════════════════════════════════════════════════════════════
//  Brotes CRM — Núcleo PURO del candado del socio (sin I/O, sin imports de app).
//  Separado para poder testear la decisión de autorización con node --test sin
//  resolver el alias '@/' ni una sesión real (Bloque A).
// ════════════════════════════════════════════════════════════════════════

/** Rol del socio digital. Deliberadamente fuera de CENTRAL_ROLES. */
export const ROL_SOCIO = 'SocioBrotes'

/** Alcance de marca del socio: solo productos/ventas de las marcas Brotes. */
export const MARCA_BROTES_LIKE = 'Brotes%'

/** ¿El rol es EXACTAMENTE el del socio? (sensible a mayúsculas, sin trim). */
export function esRolSocio(role: string | null | undefined): boolean {
  return String(role ?? '') === ROL_SOCIO
}

/** Decisión de acceso: requiere sesión (userId) + rol socio exacto. */
export function decidirAccesoSocio(input: { userId: string | null; role: string | null | undefined }): { esSocio: boolean } {
  return { esSocio: input.userId != null && esRolSocio(input.role) }
}
