// Catálogo de INSUMOS mayoristas de Brotes Asiáticos (importados, de reventa).
// Fuente: catálogo mayorista Brotes 2026 (planilla "IMP MAYORISTA"). Precios
// NETOS (sin IVA), venta por caja cerrada. Estos productos se publican SOLO en
// el portal mayorista de Brotes: marca 'Brotes Asiáticos', tipo 'reventa',
// visibles en catálogo. La FOTO de cada uno la carga el equipo después, en
// Comercial › Productos (campo "Foto del producto (URL)"); este import no la toca.
//
// NOTA: la "Carne de soya texturizada 9 kg" NO va aquí porque ya existe como
// producto propio de Brotes (no es reventa importada).

export type InsumoCatalogo = {
  nombre: string
  categoria: string          // grupo del catálogo → sección en el portal
  marcaFabrica: string | null
  formato: string | null
  undCaja: number
  netoUnidad: number         // referencia (no se publica como precio)
  netoCaja: number           // precio de venta publicado (caja cerrada)
}

export const CATALOGO_INSUMOS_BROTES: InsumoCatalogo[] = [
  // ── Salsas ──
  { nombre: 'Salsa de soya chica', categoria: 'Salsas', marcaFabrica: 'Dong Gu', formato: '150 ml', undCaja: 24, netoUnidad: 690, netoCaja: 16560 },
  { nombre: 'Salsa de soya oscura', categoria: 'Salsas', marcaFabrica: 'Dong Gu', formato: '500 ml', undCaja: 12, netoUnidad: 1390, netoCaja: 16680 },
  { nombre: 'Salsa de soya clara', categoria: 'Salsas', marcaFabrica: 'Dong Gu', formato: '500 ml', undCaja: 12, netoUnidad: 1390, netoCaja: 16680 },
  { nombre: 'Salsa de soya todo uso', categoria: 'Salsas', marcaFabrica: 'Haday', formato: '1,9 L', undCaja: 6, netoUnidad: 5990, netoCaja: 35940 },
  { nombre: 'Salsa de soya clara bidón', categoria: 'Salsas', marcaFabrica: 'Dong Gu', formato: '15 L', undCaja: 2, netoUnidad: 22990, netoCaja: 45980 },
  { nombre: 'Salsa de soya oscura bidón', categoria: 'Salsas', marcaFabrica: 'Dong Gu', formato: '15 L', undCaja: 2, netoUnidad: 22990, netoCaja: 45980 },
  { nombre: 'Wasabi', categoria: 'Salsas', marcaFabrica: null, formato: '43 g', undCaja: 20, netoUnidad: 1290, netoCaja: 25800 },
  // ── Aceites ──
  { nombre: 'Aceite de sésamo premium', categoria: 'Aceites', marcaFabrica: 'Yinlongyu', formato: '410 ml', undCaja: 12, netoUnidad: 7290, netoCaja: 87480 },
  { nombre: 'Aceite de sésamo', categoria: 'Aceites', marcaFabrica: 'Hung Hei', formato: '5 L', undCaja: 4, netoUnidad: 26990, netoCaja: 107960 },
  // ── Fideos ──
  { nombre: 'Fideos de ramen delgado', categoria: 'Fideos', marcaFabrica: 'Jin Jue Shi', formato: '1,75 kg', undCaja: 1, netoUnidad: 6590, netoCaja: 6590 },
  { nombre: 'Fideos de ramen grueso', categoria: 'Fideos', marcaFabrica: 'En Xin Le Chu', formato: '4,2 kg', undCaja: 1, netoUnidad: 11990, netoCaja: 11990 },
  { nombre: 'Fideos udon', categoria: 'Fideos', marcaFabrica: 'Dondon', formato: '200 g', undCaja: 30, netoUnidad: 1090, netoCaja: 32700 },
  { nombre: 'Fideos de arroz delgado', categoria: 'Fideos', marcaFabrica: 'Kuishu', formato: '454 g', undCaja: 30, netoUnidad: 1390, netoCaja: 41700 },
  { nombre: 'Fideos de arroz grueso', categoria: 'Fideos', marcaFabrica: 'Kuishu', formato: '250 g', undCaja: 40, netoUnidad: 1090, netoCaja: 43600 },
  { nombre: 'Fideos de camote', categoria: 'Fideos', marcaFabrica: 'Jinfa', formato: '368 g', undCaja: 20, netoUnidad: 2190, netoCaja: 43800 },
  { nombre: 'Fideos de poroto verde', categoria: 'Fideos', marcaFabrica: 'Mung Fansi', formato: '180 g', undCaja: 60, netoUnidad: 1090, netoCaja: 65400 },
  // ── Harinas y condimentos ──
  { nombre: 'Harina de arroz', categoria: 'Harinas y condimentos', marcaFabrica: 'Er Wan', formato: '500 g', undCaja: 20, netoUnidad: 2490, netoCaja: 49800 },
  { nombre: 'Harina de arroz glutinoso', categoria: 'Harinas y condimentos', marcaFabrica: 'Er Wan', formato: '500 g', undCaja: 20, netoUnidad: 2690, netoCaja: 53800 },
  { nombre: 'Almidón de papa', categoria: 'Harinas y condimentos', marcaFabrica: 'Feng Xiao Che', formato: '25 kg', undCaja: 1, netoUnidad: 53990, netoCaja: 53990 },
  { nombre: 'Ajinomoto delgado', categoria: 'Harinas y condimentos', marcaFabrica: 'Meihua', formato: '25 kg', undCaja: 1, netoUnidad: 58990, netoCaja: 58990 },
  { nombre: 'Ajinomoto grueso', categoria: 'Harinas y condimentos', marcaFabrica: 'Meihua', formato: '25 kg', undCaja: 1, netoUnidad: 58990, netoCaja: 58990 },
  { nombre: 'Polvo 5 especias', categoria: 'Harinas y condimentos', marcaFabrica: 'Guang Wei Yuan', formato: '434 g', undCaja: 20, netoUnidad: 2890, netoCaja: 57800 },
  { nombre: 'Polvo 13 especias', categoria: 'Harinas y condimentos', marcaFabrica: 'Wang Shou Yi', formato: '45 g', undCaja: 30, netoUnidad: 1190, netoCaja: 35700 },
  { nombre: 'Pimienta china', categoria: 'Harinas y condimentos', marcaFabrica: 'Guang Wei Yuan', formato: null, undCaja: 20, netoUnidad: 2590, netoCaja: 51800 },
  { nombre: 'Sazonador cebolla spicy', categoria: 'Harinas y condimentos', marcaFabrica: null, formato: '1 kg', undCaja: 20, netoUnidad: 9990, netoCaja: 199800 },
  // ── Proteínas ──
  { nombre: 'Gluten de trigo', categoria: 'Proteínas', marcaFabrica: 'Golden Mountain', formato: '25 kg', undCaja: 1, netoUnidad: 79990, netoCaja: 79990 },
  // ── Conservas y hongos ──
  { nombre: 'Hongo negro', categoria: 'Conservas y hongos', marcaFabrica: 'Yun Er', formato: '1 kg', undCaja: 1, netoUnidad: 24990, netoCaja: 24990 },
  { nombre: 'Shiitake seco', categoria: 'Conservas y hongos', marcaFabrica: null, formato: '1 kg', undCaja: 1, netoUnidad: 28990, netoCaja: 28990 },
  { nombre: 'Bambú', categoria: 'Conservas y hongos', marcaFabrica: null, formato: '1 kg', undCaja: 10, netoUnidad: 4990, netoCaja: 49900 },
  { nombre: 'Encurtido de verduras picante', categoria: 'Conservas y hongos', marcaFabrica: null, formato: '100 g', undCaja: 100, netoUnidad: 590, netoCaja: 59000 },
  { nombre: 'Encurtido de verduras', categoria: 'Conservas y hongos', marcaFabrica: null, formato: '100 g', undCaja: 100, netoUnidad: 590, netoCaja: 59000 },
  // ── Para tu local ──
  { nombre: 'Palillos chinos', categoria: 'Para tu local', marcaFabrica: null, formato: null, undCaja: 50, netoUnidad: 1290, netoCaja: 64500 },
  { nombre: 'Lavaloza industrial', categoria: 'Para tu local', marcaFabrica: null, formato: '20 L', undCaja: 1, netoUnidad: 33990, netoCaja: 33990 },
]

export const MARCA_PORTAL_BROTES = 'Brotes Asiáticos'

export type InsumoPreparado = {
  nombre: string
  categoria: string
  descripcion: string
  unidadVenta: 'caja' | 'unidad'
  cantidadPorUnidadVenta: number
  precioNeto: number         // precio publicado en el portal (por caja cerrada)
}

// Deriva los campos que se guardan en `products` a partir de la fila del catálogo.
// Fuente única usada por la página (preview) y por el endpoint (import real).
export function prepararInsumo(i: InsumoCatalogo): InsumoPreparado {
  const porCaja = i.undCaja > 1
  const partes = [
    i.marcaFabrica,
    i.formato,
    porCaja ? `Caja cerrada de ${i.undCaja} un.` : 'Venta por unidad',
    'Importado directo desde Asia',
  ].filter((p): p is string => Boolean(p))
  return {
    nombre: i.nombre,
    categoria: i.categoria,
    descripcion: partes.join(' · '),
    unidadVenta: porCaja ? 'caja' : 'unidad',
    cantidadPorUnidadVenta: i.undCaja,
    precioNeto: i.netoCaja,
  }
}
