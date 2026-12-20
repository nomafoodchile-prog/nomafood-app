'use client'

import { useState, useEffect, useCallback, useMemo, type CSSProperties } from 'react'
import {
  ShoppingCart, Package, Plus, Minus, Trash2, CheckCircle2, AlertCircle, Clock,
  RefreshCw, CreditCard, ClipboardList, Search, MapPin, Loader2, Pencil, WifiOff,
  ChevronDown, ChevronUp, Star, X,
} from 'lucide-react'

/* ════════════════════════════════════════════════════════════
   IDENTIDAD "SELLO IMPERIAL" (mismo ADN del catálogo)
   Tipografía Archivo (display) + Inter (texto) + Noto Serif SC (hanzi).
   Paleta por marca. Para cambiar colores después del 31-dic:
   editar solo los tokens de PALETA[marca].
════════════════════════════════════════════════════════════ */
const PALETA = {
  brotes: {
    name: 'BROTES ASIÁTICOS', card: 'BROTES CARD', logo: '/logos/brotes-wordmark-crema.png',
    vars: {
      '--pm-pino': '#16311e', '--pm-pino2': '#21492c', '--pm-verde': '#2f7139',
      '--pm-oro': '#c9a24e', '--pm-oro2': '#e0c079',
      '--pm-beige': '#f3e6ca', '--pm-beige2': '#faf3e3', '--pm-beige3': '#e4d2ac',
      '--pm-tinta': '#14231a', '--pm-gris': '#58644f', '--pm-linea': '#e4d2ac',
    },
  },
  nomma: {
    name: 'NOMMA FOOD', card: 'NOMMA CARD', logo: '',
    vars: {
      '--pm-pino': '#16233f', '--pm-pino2': '#1f3355', '--pm-verde': '#2f5088',
      '--pm-oro': '#c9a24e', '--pm-oro2': '#e2ca8f',
      '--pm-beige': '#f3ece0', '--pm-beige2': '#faf5ec', '--pm-beige3': '#e3d6bd',
      '--pm-tinta': '#141a26', '--pm-gris': '#55607a', '--pm-linea': '#e3d6bd',
    },
  },
} as const

/* Categorías a destacar como "marca propia" (primero y con sello).
   Ajustable: agrega aquí los nombres EXACTOS de las categorías de producción propia. */
const MARCA_PROPIA = ['nuestra marca', 'marca propia', 'plant based', "chicken't", 'congelados brotes', 'producción propia']

interface Mayorista {
  id: string
  nombre: string
  marca?: string
  empresa: string
  email: string
  descuento_pct: number
  limite_credito: number
  puntos_disponibles?: number
  puntos_pendientes?: number
}

interface Producto {
  id: string
  nombre: string
  sku: string
  precio_lista: number
  precio_mayorista: number
  unidad: string
  categoria: string
  stock_actual: number
  modalidad_produccion?: string
  imagen_url?: string
  foto_oficial_url?: string
  descripcion?: string
  es_propio?: boolean
}

interface CartItem {
  producto_id: string
  producto_nombre: string
  producto_sku: string
  precio_lista: number
  precio_mayorista: number
  unidad: string
  cantidad: number
}

interface Pedido {
  id: string
  numero_pedido: string
  estado: string
  total: number
  created_at: string
  mp_status?: string
  mp_init_point?: string | null
  items: { producto_id?: string; producto_nombre: string; producto_sku?: string; cantidad: number; unidad: string; precio_lista?: number; precio_final: number }[]
}

/* ════════════════════════════════════════════════════════════
   HELPERS
════════════════════════════════════════════════════════════ */
const ESTADO_COLORS: Record<string, string> = {
  borrador:       'bg-gray-100 text-gray-600',
  pendiente_pago: 'bg-orange-100 text-orange-700',
  confirmado:     'bg-blue-100 text-blue-700',
  pagado:         'bg-emerald-100 text-emerald-700',
  en_preparacion: 'bg-amber-100 text-amber-700',
  despachado:     'bg-purple-100 text-purple-700',
  entregado:      'bg-green-100 text-green-700',
  cancelado:      'bg-red-100 text-red-700',
}
const ESTADO_LABELS: Record<string, string> = {
  borrador:       'Borrador',
  pendiente_pago: 'Pendiente de pago',
  confirmado:     'Confirmado',
  pagado:         'Pagado',
  en_preparacion: 'En preparación',
  despachado:     'Despachado',
  entregado:      'Entregado',
  cancelado:      'Cancelado',
}

function fmt(n: number) {
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n)
}
const esMarcaPropia = (cat: string) => MARCA_PROPIA.includes((cat || '').trim().toLowerCase())
// Producto propio: usa el flag del API (es_propio) y, si no viene, el nombre de categoría.
const esPropioProd = (p: Producto) => p.es_propio ?? esMarcaPropia(p.categoria)
// Categoría efectiva: si el producto no trae categoría, los propios caen en
// "Nuestra marca" (no en "Sin categoría") y el resto en "Otros productos".
const catOf = (p: Producto) => (p.categoria || '').trim() || (esPropioProd(p) ? 'Nuestra marca' : 'Otros productos')

/* CSS de la identidad (scoped bajo .pm). */
const PM_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Inter:wght@400;500;600;700;800&family=Noto+Serif+SC:wght@600;900&display=swap');
.pm{font-family:"Inter","Helvetica Neue",Arial,sans-serif;color:var(--pm-tinta);background:var(--pm-beige2);min-height:100vh;-webkit-font-smoothing:antialiased}
.pm *{box-sizing:border-box}
.pm .disp{font-family:"Archivo","Arial Narrow",sans-serif;font-weight:900;font-stretch:84%;text-transform:uppercase;letter-spacing:.01em}
.pm .han{font-family:"Noto Serif SC",serif}
.pm-top{position:sticky;top:0;z-index:40;background:linear-gradient(180deg,var(--pm-pino),var(--pm-pino2));color:var(--pm-beige);border-bottom:1px solid rgba(201,162,78,.5)}
.pm-top-in{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:11px max(16px,env(safe-area-inset-right)) 11px max(16px,env(safe-area-inset-left))}
.pm-brand{display:flex;align-items:center;gap:10px;min-width:0}
.pm-brand img{height:28px;width:auto;display:block}
.pm-brand .nm{font-family:"Archivo",sans-serif;font-weight:900;font-stretch:84%;text-transform:uppercase;color:var(--pm-oro2);font-size:18px;letter-spacing:.02em}
.pm-brand .tg{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--pm-oro2);font-weight:700;border-left:1px solid rgba(224,192,121,.45);padding-left:10px;white-space:nowrap}
.pm-sp{flex:1}
.pm-client{display:none;flex-direction:column;align-items:flex-end;font-size:11.5px;line-height:1.2;color:#e7dcbf}
.pm-client b{color:#fff;font-weight:700;font-size:12px}
.pm-ico{background:rgba(255,255,255,.08);border:none;color:var(--pm-beige);width:34px;height:34px;border-radius:10px;display:grid;place-items:center;cursor:pointer}
.pm-ico:hover{background:rgba(255,255,255,.16)}
.pm-pts{display:flex;align-items:center;gap:6px;background:rgba(201,162,78,.16);border:1px solid rgba(201,162,78,.55);color:var(--pm-oro2);padding:7px 11px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer}
.pm-cart-btn{position:relative;display:flex;align-items:center;gap:7px;background:var(--pm-oro);color:#2a1e06;border:none;padding:8px 14px;border-radius:999px;font-weight:800;font-size:13px;cursor:pointer}
.pm-cart-btn .ct{background:var(--pm-pino);color:var(--pm-oro2);min-width:20px;height:20px;border-radius:999px;display:grid;place-items:center;font-size:11px;padding:0 5px;font-weight:800}
.pm-benefit{background:var(--pm-papel,#fff);border-bottom:1px solid var(--pm-linea)}
.pm-benefit-in{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:9px max(16px,env(safe-area-inset-right)) 9px max(16px,env(safe-area-inset-left));font-size:12.5px;color:var(--pm-gris)}
.pm-benefit-in b{color:var(--pm-verde)}
.pm-bar{flex:1;min-width:140px;height:8px;border-radius:999px;background:var(--pm-beige);overflow:hidden;border:1px solid var(--pm-linea)}
.pm-bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--pm-verde),var(--pm-oro));transition:width .4s ease}
.pm-nav{position:sticky;top:60px;z-index:30;background:color-mix(in srgb,var(--pm-beige2) 93%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--pm-linea)}
.pm-nav-in{max-width:1180px;margin:0 auto;display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:10px max(16px,env(safe-area-inset-right)) 10px max(16px,env(safe-area-inset-left))}
.pm-nav-in::-webkit-scrollbar{display:none}
.pm-chip{white-space:nowrap;border:1px solid var(--pm-linea);background:#fff;color:var(--pm-gris);padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;transition:.15s;display:inline-flex;align-items:center;gap:6px}
.pm-chip:hover{border-color:var(--pm-oro)}
.pm-chip.on{background:var(--pm-pino);color:var(--pm-beige);border-color:var(--pm-pino)}
.pm-chip.propia{border-color:var(--pm-oro);color:var(--pm-verde)}
.pm-chip.propia.on{background:var(--pm-pino);color:var(--pm-oro2)}
.pm-chip .b{background:var(--pm-oro);color:#2a1e06;border-radius:999px;font-size:11px;font-weight:800;padding:0 6px;min-width:18px;text-align:center}
.pm-wrap{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:1fr;gap:22px;align-items:start;padding:20px max(16px,env(safe-area-inset-right)) 90px max(16px,env(safe-area-inset-left))}
.pm-main{min-width:0}
.pm-aside{display:none}
@media(min-width:1024px){
  .pm-wrap.with-cart{grid-template-columns:1fr 340px}
  .pm-aside{display:block}
  .pm-client{display:flex}
}
/* hero */
.pm-hero{position:relative;border-radius:16px;overflow:hidden;margin-bottom:20px;display:grid;grid-template-columns:1fr;background:var(--pm-pino);color:var(--pm-beige);border:1px solid var(--pm-oro);box-shadow:0 12px 34px -18px rgba(22,49,30,.5)}
@media(min-width:720px){.pm-hero.has-mosaic{grid-template-columns:1.05fr .95fr}}
.pm-hero .panel{position:relative;z-index:2;padding:26px 24px;display:flex;flex-direction:column;justify-content:center;gap:10px}
.pm-hero .wm{position:absolute;right:-6px;bottom:-24px;font-size:140px;line-height:1;color:rgba(243,230,202,.06);pointer-events:none;z-index:0}
.pm-hero .kick{font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:var(--pm-oro2);font-weight:700;margin:0;z-index:1}
.pm-hero h2{font-size:clamp(26px,3.6vw,38px);margin:0;color:#fff;line-height:1;z-index:1}
.pm-hero .lead{margin:0;max-width:44ch;color:#e3d8bd;font-size:13.5px;z-index:1}
.pm-search{display:flex;align-items:center;gap:9px;background:#fff;border-radius:999px;padding:10px 15px;max-width:430px;z-index:1}
.pm-search input{border:none;outline:none;flex:1;font:inherit;font-size:14px;color:var(--pm-tinta);background:none}
.pm-search svg{flex:none;color:var(--pm-verde)}
.pm-mosaic{position:relative;display:grid;grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr;gap:3px;background:var(--pm-pino2);min-height:200px}
.pm-mosaic .cell{position:relative;overflow:hidden;background:var(--pm-pino2)}
.pm-mosaic img{width:100%;height:100%;object-fit:cover;display:block}
.pm-mosaic::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,var(--pm-pino) 0%,rgba(22,49,30,.3) 22%,transparent 46%);pointer-events:none}
/* secciones */
.pm-sec{margin-bottom:26px;scroll-margin-top:120px}
.pm-sec-head{display:flex;align-items:baseline;gap:11px;margin:0 0 13px;flex-wrap:wrap}
.pm-sec-head h3{font-family:"Archivo",sans-serif;font-weight:900;font-stretch:84%;text-transform:uppercase;font-size:23px;margin:0;color:var(--pm-pino);letter-spacing:.01em}
.pm-sec-head .meta{margin-left:auto;font-size:12px;color:var(--pm-gris)}
.pm-ribbon{display:inline-flex;align-items:center;gap:6px;background:var(--pm-pino);color:var(--pm-oro2);font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:5px 11px;border-radius:999px}
.pm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
@media(max-width:460px){.pm-grid{grid-template-columns:repeat(2,1fr);gap:10px}}
.pm-card{background:#fff;border:1px solid var(--pm-linea);border-radius:15px;overflow:hidden;display:flex;flex-direction:column;transition:.18s;position:relative}
.pm-card:hover{transform:translateY(-2px);box-shadow:0 12px 30px -18px rgba(22,49,30,.5);border-color:var(--pm-oro)}
.pm-card.propia{border-color:rgba(201,162,78,.65);box-shadow:0 0 0 1px rgba(201,162,78,.28) inset}
.pm-card.off{opacity:.6}
.pm-ph{aspect-ratio:1/1;position:relative;background:#fff;display:grid;place-items:center;border-bottom:1px solid var(--pm-linea);padding:10px}
.pm-ph img{width:100%;height:100%;object-fit:contain;object-position:center}
.pm-ph.sinfoto{background:linear-gradient(160deg,var(--pm-beige2),#eef3e6)}
.pm-ph .noimg{text-align:center;color:var(--pm-gris);font-size:11px;padding:6px}
.pm-ph .noimg b{display:block;color:var(--pm-pino);font-size:11.5px;opacity:.75}
.pm-tagrow{position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;gap:6px;pointer-events:none;z-index:1}
.pm-tag{font-size:10px;font-weight:800;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,.92);color:var(--pm-gris);border:1px solid var(--pm-linea)}
.pm-tag.propia{background:var(--pm-pino);color:var(--pm-oro2);border-color:var(--pm-pino)}
.pm-tag.off{background:#fff;color:#b4422f;border-color:#f0cfc7}
.pm-body{padding:12px 13px 13px;display:flex;flex-direction:column;flex:1}
.pm-catk{font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:var(--pm-oro);font-weight:800;margin-bottom:3px}
.pm-name{font-weight:700;font-size:14px;line-height:1.25;margin:0 0 2px;color:var(--pm-tinta)}
.pm-sku{font-size:11px;color:var(--pm-gris);margin-bottom:8px}
.pm-price{margin-top:auto}
.pm-price .big{font-family:"Archivo",sans-serif;font-weight:900;font-stretch:88%;font-size:20px;color:var(--pm-pino);line-height:1;font-variant-numeric:tabular-nums}
.pm-price .u{font-size:11px;color:var(--pm-gris)}
.pm-price .lista{font-size:11.5px;color:var(--pm-gris);text-decoration:line-through;margin-top:2px}
.pm-price .iva{font-size:11px;color:var(--pm-gris);margin-top:2px}
.pm-desc-t{background:none;border:none;color:var(--pm-gris);font-size:11.5px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;margin-top:6px;padding:0}
.pm-desc{font-size:12px;color:#445046;margin-top:6px;line-height:1.45}
.pm-addrow{margin-top:11px}
.pm-addb{width:100%;background:var(--pm-pino);color:var(--pm-beige);border:none;border-radius:10px;padding:9px;font-weight:800;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px}
.pm-addb:hover{background:var(--pm-verde)}
.pm-step{display:flex;align-items:center;border:1px solid var(--pm-linea);border-radius:10px;overflow:hidden}
.pm-step button{width:38px;height:38px;background:var(--pm-beige2);border:none;color:var(--pm-verde);cursor:pointer;display:grid;place-items:center}
.pm-step b{flex:1;text-align:center;font-weight:800;font-size:13.5px;font-variant-numeric:tabular-nums}
/* carrito (aside desktop + drawer móvil) */
.pm-cart{background:#fff;border:1px solid var(--pm-linea);border-radius:16px;box-shadow:0 12px 34px -18px rgba(22,49,30,.45);display:flex;flex-direction:column;overflow:hidden}
.pm-aside .pm-cart{position:sticky;top:122px;max-height:calc(100vh - 140px)}
.pm-cart-h{padding:14px 15px 12px;border-bottom:1px solid var(--pm-linea);display:flex;align-items:center;gap:8px}
.pm-cart-h h3{font-family:"Archivo",sans-serif;font-weight:900;font-stretch:88%;text-transform:uppercase;font-size:17px;margin:0;color:var(--pm-pino)}
.pm-cart-h .x{margin-left:auto;background:none;border:none;color:var(--pm-gris);cursor:pointer;display:none}
.pm-cart-items{overflow-y:auto;padding:6px 10px;flex:1}
.pm-empty{text-align:center;color:var(--pm-gris);font-size:13px;padding:30px 16px}
.pm-empty .big{font-family:"Noto Serif SC",serif;font-size:38px;color:var(--pm-linea);display:block;margin-bottom:8px}
.pm-ci{display:flex;gap:9px;padding:10px 6px;border-bottom:1px solid var(--pm-beige)}
.pm-ci:last-child{border-bottom:none}
.pm-ci .info{flex:1;min-width:0}
.pm-ci .n{font-weight:700;font-size:12.5px;line-height:1.2;color:var(--pm-tinta)}
.pm-ci .p{font-size:11px;color:var(--pm-gris)}
.pm-ci .right{display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.pm-ci .lt{font-weight:800;font-size:12.5px;color:var(--pm-pino);font-variant-numeric:tabular-nums}
.pm-mini{display:flex;align-items:center;border:1px solid var(--pm-linea);border-radius:8px;overflow:hidden}
.pm-mini button{width:24px;height:24px;background:var(--pm-beige2);border:none;color:var(--pm-verde);cursor:pointer;display:grid;place-items:center}
.pm-mini b{min-width:24px;text-align:center;font-size:12px;font-weight:800;font-variant-numeric:tabular-nums}
.pm-trash{background:none;border:none;color:#c08;cursor:pointer;opacity:.6}
.pm-suggest{margin:4px 10px 10px;background:var(--pm-beige2);border:1px solid var(--pm-linea);border-radius:10px;padding:10px}
.pm-suggest .lab{font-size:10.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--pm-oro);font-weight:800;margin-bottom:7px}
.pm-suggest .row{display:flex;align-items:center;gap:9px}
.pm-suggest .row .n{flex:1;font-size:12px;font-weight:600;min-width:0}
.pm-suggest .row .pz{font-size:11.5px;color:var(--pm-gris)}
.pm-suggest button{background:var(--pm-pino);color:var(--pm-beige);border:none;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
.pm-totals{border-top:1px solid var(--pm-linea);padding:13px 15px 15px;background:var(--pm-beige2)}
.pm-tline{display:flex;justify-content:space-between;font-size:12.5px;color:var(--pm-gris);margin-bottom:5px}
.pm-tline.save span:last-child{color:var(--pm-verde);font-weight:800}
.pm-tline.grand{font-size:16px;color:var(--pm-pino);font-weight:800;margin-top:7px;padding-top:9px;border-top:1px dashed var(--pm-linea)}
.pm-tline.grand b{font-family:"Archivo",sans-serif;font-weight:900}
.pm-pts-earn{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--pm-oro);font-weight:700;margin:8px 0 2px}
.pm-co{width:100%;margin-top:10px;background:var(--pm-pino);color:var(--pm-beige);border:none;border-radius:11px;padding:13px;font-weight:800;font-size:15px;cursor:pointer}
.pm-co:hover{background:var(--pm-verde)}
.pm-co:disabled{opacity:.45;cursor:not-allowed}
.pm-note{font-size:11px;color:var(--pm-gris);text-align:center;margin-top:9px}
.pm-warn{margin:0 0 12px;background:#fdf6e6;border:1px solid var(--pm-beige3);color:#7a5a12;border-radius:12px;padding:12px 14px;font-size:13px;display:flex;gap:10px;align-items:flex-start}
/* paneles secundarios */
.pm-panel{background:#fff;border:1px solid var(--pm-linea);border-radius:16px;padding:18px}
.pm-h2{font-family:"Archivo",sans-serif;font-weight:900;font-stretch:84%;text-transform:uppercase;font-size:22px;color:var(--pm-pino);margin:0 0 14px}
/* drawer móvil */
.pm-scrim{position:fixed;inset:0;background:rgba(20,30,20,.45);z-index:50;opacity:0;pointer-events:none;transition:.25s}
.pm-scrim.on{opacity:1;pointer-events:auto}
.pm-mobabar{position:fixed;left:0;right:0;bottom:0;z-index:45;background:var(--pm-pino);color:var(--pm-beige);display:flex;align-items:center;gap:12px;border-top:1px solid var(--pm-oro);padding:12px max(16px,env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.pm-mobabar .mt{font-size:11.5px;color:var(--pm-oro2)}
.pm-mobabar .mt b{display:block;font-family:"Archivo",sans-serif;font-size:17px;color:#fff;font-weight:900}
.pm-mobabar button{margin-left:auto;background:var(--pm-oro);color:#2a1e06;border:none;border-radius:999px;padding:10px 18px;font-weight:800;cursor:pointer}
@media(max-width:1023px){
  .pm-drawer{position:fixed;top:0;right:0;bottom:0;width:min(400px,92%);z-index:60;transform:translateX(102%);transition:transform .28s ease;border-radius:0;max-height:none}
  .pm-drawer.open{transform:translateX(0)}
  .pm-drawer .x{display:block}
}
.pm-toast{position:fixed;left:50%;bottom:84px;transform:translateX(-50%) translateY(16px);opacity:0;pointer-events:none;background:var(--pm-pino);color:var(--pm-beige);padding:11px 18px;border-radius:999px;font-size:13px;font-weight:600;z-index:80;border:1px solid var(--pm-oro);transition:.3s}
.pm-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}
@media(max-width:600px){
  .pm-top-in{gap:9px}
  .pm-brand .tg{display:none}
  .pm-top .pm-ico{display:none}
  .pm-brand img{height:24px}
}
@media(max-width:440px){.pm-pts{display:none}}
`

/* ════════════════════════════════════════════════════════════
   COMPONENTE PRINCIPAL
════════════════════════════════════════════════════════════ */
export default function PortalMayoristas({ params }: { params: { token: string } }) {
  const { token } = params

  const [mayorista, setMayorista]   = useState<Mayorista | null>(null)
  const [catalogo, setCatalogo]     = useState<Producto[]>([])
  const [pedidos, setPedidos]       = useState<Pedido[]>([])
  const [loading, setLoading]       = useState(true)
  const [error, setError]           = useState<string | null>(null)
  const [online, setOnline]         = useState(true)

  // Vista activa + carrito
  type Vista = 'catalogo' | 'pedidos' | 'card' | 'direcciones'
  const [vista, setVista]           = useState<Vista>('catalogo')
  const [cart, setCart]             = useState<CartItem[]>([])
  const [showCart, setShowCart]     = useState(false)   // drawer móvil
  const [direcciones, setDirecciones] = useState<any[]>([])
  const [pedidosHabilitados, setPedidosHabilitados] = useState(false)
  const [beneficios, setBeneficios] = useState<{ cliente_nuevo: boolean; cupon_pct: number; meta_canje: number; puntos_disponibles: number } | null>(null)
  const [canjeOn, setCanjeOn] = useState(false)  // el cliente eligió canjear sus puntos

  // Filtros catálogo
  const [busqueda, setBusqueda]     = useState('')
  const [catFilter, setCatFilter]   = useState('todas')
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null)

  // Checkout
  const [showCheckout, setShowCheckout] = useState(false)
  const [checkoutNotas, setCheckoutNotas] = useState('')
  const [checkoutDir, setCheckoutDir]    = useState('')
  const [metodoPago, setMetodoPago]   = useState<'mercadopago' | 'transferencia'>('mercadopago')
  const [placing, setPlacing]         = useState(false)
  const [orderSuccess, setOrderSuccess] = useState<{ numero: string; total: number; init_point: string | null; metodo?: string; transferencia?: { titular: string; rut: string; banco: string; tipo_cuenta: string; numero_cuenta: string; email_comprobante: string } | null } | null>(null)
  const [pagandoId, setPagandoId]     = useState<string | null>(null)

  // Ir a pagar un pedido pendiente: si ya tiene link lo abre; si no, lo genera al vuelo.
  async function pagarPedido(pedido: Pedido) {
    if (pedido.mp_init_point) { window.location.href = pedido.mp_init_point; return }
    setPagandoId(pedido.id)
    try {
      const res = await fetch(`/api/portal/mayoristas/${token}/pagar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido_id: pedido.id }),
      })
      const d = await res.json()
      if (res.ok && d.init_point) { window.location.href = d.init_point }
      else alert(d.error || 'No se pudo abrir el pago. Intenta de nuevo.')
    } catch { alert('Sin conexión. Intenta de nuevo.') }
    setPagandoId(null)
  }

  const [modificandoId, setModificandoId] = useState<string | null>(null)
  // Modificar un pedido que aún NO se ha pagado: devuelve sus productos al carrito
  // (sumándolos a lo que ya haya) y borra el pedido pendiente para no duplicarlo.
  async function modificarPedido(pedido: Pedido) {
    setModificandoId(pedido.id)
    try {
      const reabiertos: CartItem[] = pedido.items.map(it => {
        const prod = catalogo.find(p => p.id === it.producto_id)
        if (prod) {
          return {
            producto_id: prod.id, producto_nombre: prod.nombre, producto_sku: prod.sku,
            precio_lista: prod.precio_lista, precio_mayorista: prod.precio_mayorista,
            unidad: prod.unidad, cantidad: it.cantidad,
          }
        }
        return {
          producto_id: it.producto_id || it.producto_nombre,
          producto_nombre: it.producto_nombre, producto_sku: it.producto_sku || '',
          precio_lista: it.precio_lista ?? it.precio_final, precio_mayorista: it.precio_final,
          unidad: it.unidad, cantidad: it.cantidad,
        }
      })
      const res = await fetch(`/api/portal/mayoristas/${token}/cancelar-pedido`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido_id: pedido.id }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'No se pudo modificar el pedido.') }
      setCart(prev => {
        const map = new Map<string, CartItem>(prev.map(i => [i.producto_id, { ...i }] as [string, CartItem]))
        for (const ni of reabiertos) {
          const ex = map.get(ni.producto_id)
          if (ex) ex.cantidad += ni.cantidad
          else map.set(ni.producto_id, ni)
        }
        return Array.from(map.values())
      })
      setVista('catalogo'); setShowCart(true)
      await loadData()
      showFeedback('Tu pedido se reabrió en el carrito. Agrega lo que falte y confírmalo de nuevo.')
    } catch (e: any) {
      alert(e?.message || 'No se pudo modificar el pedido.')
    } finally {
      setModificandoId(null)
    }
  }

  const [successMsg, setSuccessMsg]   = useState<string | null>(null)
  const [dirForm, setDirForm]         = useState({ alias: '', direccion: '', comuna: '', contacto: '', telefono: '' })
  const [dirSaving, setDirSaving]     = useState(false)
  const [dirShowForm, setDirShowForm] = useState(false)

  /* ── Carga de datos ── */
  const loadData = useCallback(async () => {
    try {
      setOnline(navigator.onLine)
      const res = await fetch(`/api/portal/mayoristas/${token}`, { cache: 'no-store' })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(d.error || 'Token inválido o expirado')
        setLoading(false)
        return
      }
      const data = await res.json()
      setMayorista(data.mayorista)
      setCatalogo(data.catalogo || [])
      setPedidos(data.pedidos || [])
      setDirecciones(data.direcciones || [])
      setPedidosHabilitados(data.pedidos_habilitados === true)
      setBeneficios(data.beneficios || null)
      setError(null)
    } catch {
      setOnline(false)
      setError('Sin conexión. Por favor revisa tu internet.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { loadData() }, [loadData])

  useEffect(() => {
    const onOnline  = () => { setOnline(true); loadData() }
    const onOffline = () => setOnline(false)
    window.addEventListener('online',  onOnline)
    window.addEventListener('offline', onOffline)
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline) }
  }, [loadData])

  /* ── Cart helpers ── */
  const addToCart = (prod: Producto, qty: number) => {
    setCart(prev => {
      const existing = prev.find(i => i.producto_id === prod.id)
      if (existing) {
        return prev.map(i => i.producto_id === prod.id ? { ...i, cantidad: i.cantidad + qty } : i)
      }
      return [...prev, {
        producto_id: prod.id, producto_nombre: prod.nombre, producto_sku: prod.sku,
        precio_lista: prod.precio_lista, precio_mayorista: prod.precio_mayorista,
        unidad: prod.unidad, cantidad: qty,
      }]
    })
    showFeedback(`✓ ${prod.nombre} agregado`)
  }

  const updateCartQty = (prodId: string, qty: number) => {
    if (qty <= 0) setCart(prev => prev.filter(i => i.producto_id !== prodId))
    else setCart(prev => prev.map(i => i.producto_id === prodId ? { ...i, cantidad: qty } : i))
  }

  async function agregarDireccion() {
    if (!dirForm.direccion.trim()) { setSuccessMsg('Escribe la dirección.'); return }
    setDirSaving(true)
    try {
      const res = await fetch(`/api/portal/mayoristas/${token}/direccion`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dirForm),
      })
      const d = await res.json()
      if (!res.ok || !d.ok) throw new Error(d.error || 'No se pudo guardar')
      setDirForm({ alias: '', direccion: '', comuna: '', contacto: '', telefono: '' })
      setDirShowForm(false)
      setSuccessMsg('Dirección guardada. Ya puedes elegirla al hacer tu pedido.')
      loadData()
    } catch (e: any) {
      setSuccessMsg(e?.message || 'Error al guardar la dirección')
    } finally {
      setDirSaving(false)
    }
  }

  const cartTotal    = cart.reduce((s, i) => s + i.precio_mayorista * i.cantidad, 0)  // neto productos
  const cartSubtotal = cart.reduce((s, i) => s + i.precio_lista     * i.cantidad, 0)
  const cartAhorro   = cartSubtotal - cartTotal
  const cartCount    = cart.reduce((s, i) => s + i.cantidad, 0)
  const IVA_PCT      = 19
  const MINIMO_NETO  = 80000
  const DESPACHO     = 3500
  const bajoMinimo   = cartCount > 0 && cartTotal < MINIMO_NETO
  const faltanteMin  = Math.max(0, MINIMO_NETO - cartTotal)
  const cartDespacho = cartCount > 0 ? DESPACHO : 0

  // ── Beneficios (reflejo visual; el servidor recalcula y manda en el checkout) ──
  const META_CANJE    = beneficios?.meta_canje ?? 10000
  const clienteNuevo  = beneficios?.cliente_nuevo === true
  const cuponPct      = beneficios?.cupon_pct ?? 10
  const canjeDispo    = beneficios?.puntos_disponibles ?? (mayorista?.puntos_disponibles || 0)
  const canjeElegible = !clienteNuevo && canjeDispo >= META_CANJE && cartCount > 0
  const canjeActivo   = canjeOn && canjeElegible
  // Cupón 1ª compra (si NO se canjea) o canje (si está activo). No combinables.
  const cuponMonto = (!canjeActivo && clienteNuevo && cartCount > 0) ? Math.round(cartTotal * cuponPct / 100) : 0
  const netoFinal  = cartTotal - cuponMonto
  const cartIva    = Math.round(netoFinal * IVA_PCT / 100)       // IVA sobre el neto (con cupón si aplica)
  const brutoPre   = netoFinal + cartIva + cartDespacho
  const canjeMonto = canjeActivo ? Math.min(canjeDispo, brutoPre) : 0
  const cartTotalIva = Math.max(0, brutoPre - canjeMonto)        // total final a pagar

  // BROTES CARD (fidelización)
  const ptsDisp    = mayorista?.puntos_disponibles || 0
  const ptsPend    = mayorista?.puntos_pendientes || 0
  const ptsFaltan  = Math.max(0, META_CANJE - ptsDisp)
  const ptsPct     = Math.min(100, Math.round((ptsDisp / META_CANJE) * 100))
  const nfmt       = (n: number) => new Intl.NumberFormat('es-CL').format(Math.round(n))

  /* ── Checkout ── */
  const submitOrder = async () => {
    if (cart.length === 0) return
    setPlacing(true)
    try {
      const res = await fetch(`/api/portal/mayoristas/${token}/pedido`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map(i => ({
            producto_id: i.producto_id, producto_nombre: i.producto_nombre, producto_sku: i.producto_sku,
            cantidad: i.cantidad, precio_lista: i.precio_lista, unidad: i.unidad,
          })),
          notas: checkoutNotas || null,
          fecha_entrega_req: null,
          direccion_entrega: checkoutDir || null,
          metodo_pago: metodoPago,
          canje_puntos: canjeActivo ? canjeMonto : 0,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || 'Error al crear pedido')
      setCart([])
      setCanjeOn(false)
      setShowCart(false)
      setShowCheckout(false)
      setOrderSuccess({ numero: data.numero, total: data.total, init_point: data.init_point ?? null, metodo: data.metodo, transferencia: data.transferencia ?? null })
      loadData()
    } catch (e: any) {
      showFeedback('Error: ' + (e.message || 'intente nuevamente'))
    } finally {
      setPlacing(false)
    }
  }

  function showFeedback(msg: string) {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 3000)
  }

  /* ── Filtrado + agrupación de catálogo ── */
  // Categorías que contienen producción propia (para ordenarlas primero y marcarlas).
  const catPropia = useMemo(() => {
    const s = new Set<string>()
    for (const p of catalogo) if (esPropioProd(p)) s.add(catOf(p))
    return s
  }, [catalogo])
  const esCatPropia = (c: string) => catPropia.has(c)

  const categorias = useMemo(() => {
    const cats = Array.from(new Set(catalogo.map(catOf).filter(Boolean)))
    // marca propia primero, resto alfabético
    return cats.sort((a, b) => {
      const pa = catPropia.has(a) ? 0 : 1, pb = catPropia.has(b) ? 0 : 1
      if (pa !== pb) return pa - pb
      return a.localeCompare(b, 'es')
    })
  }, [catalogo, catPropia])

  const catalogoFiltrado = useMemo(() => {
    return catalogo.filter(p => {
      const matchCat = catFilter === 'todas' || catOf(p) === catFilter
      const q = busqueda.toLowerCase()
      const matchBus = !q || p.nombre.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)
      return matchCat && matchBus
    })
  }, [catalogo, catFilter, busqueda])

  // Agrupado por categoría respetando el orden de `categorias`
  const grupos = useMemo(() => {
    const porCat = new Map<string, Producto[]>()
    for (const p of catalogoFiltrado) {
      const k = catOf(p)
      if (!porCat.has(k)) porCat.set(k, [])
      porCat.get(k)!.push(p)
    }
    const orden = [...categorias]
    for (const k of porCat.keys()) if (!orden.includes(k)) orden.push(k)
    return orden.filter(c => porCat.has(c)).map(c => ({ cat: c, items: porCat.get(c)! }))
  }, [catalogoFiltrado, categorias])

  // fotos para el hero: PRIMERO nuestros productos (bifecitos, pechuguitas, tutos…), luego el resto
  const heroFotos = useMemo(() => {
    const conFoto = catalogo.filter(p => p.foto_oficial_url)
    const propios = conFoto.filter(esPropioProd)
    const resto = conFoto.filter(p => !esPropioProd(p))
    return [...propios, ...resto].slice(0, 6)
  }, [catalogo])
  // sugerencia cruzada (no en carrito, con stock)
  const sugerido = useMemo(() =>
    catalogo.find(p => !cart.some(c => c.producto_id === p.id) && (p.stock_actual > 0 || p.modalidad_produccion === 'contra_pedido')),
    [catalogo, cart])

  /* ── Tema / vars ── */
  const pal = (mayorista?.marca === 'NOMMA FOOD') ? PALETA.nomma : PALETA.brotes
  const palVars = pal.vars as CSSProperties

  /* ════════════════════════════════════════════════════════════
     LOADING / ERROR
  ════════════════════════════════════════════════════════════ */
  if (loading) {
    return (
      <div className="pm" style={palVars}>
        <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div className="animate-spin" style={{ width: 44, height: 44, border: '4px solid var(--pm-oro)', borderTopColor: 'transparent', borderRadius: '50%', margin: '0 auto 14px' }} />
            <p style={{ color: 'var(--pm-gris)', fontSize: 14 }}>Cargando portal mayorista…</p>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="pm" style={palVars}>
        <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
          <div className="pm-panel" style={{ maxWidth: 360, textAlign: 'center' }}>
            <AlertCircle className="w-12 h-12" style={{ color: '#c0392b', margin: '0 auto 14px' }} />
            <h2 className="disp" style={{ fontSize: 20, color: 'var(--pm-pino)', margin: '0 0 6px' }}>Acceso denegado</h2>
            <p style={{ color: 'var(--pm-gris)', fontSize: 14 }}>{error}</p>
          </div>
        </div>
      </div>
    )
  }

  /* ════════════════════════════════════════════════════════════
     ORDER SUCCESS
  ════════════════════════════════════════════════════════════ */
  if (orderSuccess) {
    return (
      <div className="pm" style={palVars}>
        <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
          <div className="pm-panel" style={{ maxWidth: 400, textAlign: 'center' }}>
            <CheckCircle2 className="w-16 h-16" style={{ color: 'var(--pm-verde)', margin: '0 auto 14px' }} />
            <h2 className="disp" style={{ fontSize: 22, color: 'var(--pm-pino)', margin: '0 0 2px' }}>¡Pedido creado!</h2>
            <p style={{ color: 'var(--pm-gris)', fontSize: 13, margin: '0 0 2px' }}>Pedido {orderSuccess.numero}</p>
            <p style={{ fontSize: 26, fontWeight: 900, color: 'var(--pm-oro)', margin: '0 0 18px' }} className="disp">{fmt(orderSuccess.total)}</p>

            {orderSuccess.metodo === 'transferencia' && orderSuccess.transferencia ? (
              <>
                <p style={{ fontSize: 14, color: 'var(--pm-gris)', margin: '0 0 14px' }}>
                  Para confirmar tu pedido, realiza la <b>transferencia</b> por <b>{fmt(orderSuccess.total)}</b> a esta cuenta:
                </p>
                <div style={{ background: 'var(--pm-beige2)', border: '1px solid var(--pm-linea)', borderRadius: 12, padding: 14, textAlign: 'left', fontSize: 13, marginBottom: 12 }}>
                  {[['Titular', orderSuccess.transferencia.titular], ['RUT', orderSuccess.transferencia.rut], ['Banco', orderSuccess.transferencia.banco], ['Tipo de cuenta', orderSuccess.transferencia.tipo_cuenta], ['N° de cuenta', orderSuccess.transferencia.numero_cuenta]].map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
                      <span style={{ color: 'var(--pm-gris)' }}>{k}</span><span style={{ fontWeight: 700, color: 'var(--pm-pino)', textAlign: 'right' }}>{v}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, paddingTop: 6, borderTop: '1px solid var(--pm-linea)' }}>
                    <span style={{ color: 'var(--pm-gris)' }}>Enviar comprobante a</span>
                    <span style={{ fontWeight: 700, color: 'var(--pm-oro)', textAlign: 'right', wordBreak: 'break-all' }}>{orderSuccess.transferencia.email_comprobante}</span>
                  </div>
                </div>
                <p style={{ fontSize: 12, color: 'var(--pm-gris)', marginBottom: 12 }}>
                  Indica el <b>N° de pedido {orderSuccess.numero}</b> al enviar el comprobante. Confirmaremos tu pedido apenas recibamos la transferencia.
                </p>
              </>
            ) : orderSuccess.init_point ? (
              <>
                <p style={{ fontSize: 14, color: 'var(--pm-gris)', margin: '0 0 14px' }}>
                  Para confirmar tu pedido, <b>completa el pago con Mercado Pago</b>.
                </p>
                <a href={orderSuccess.init_point} style={{ display: 'block', width: '100%', background: '#009ee3', color: '#fff', fontWeight: 700, padding: '13px 20px', borderRadius: 12, marginBottom: 12, textDecoration: 'none' }}>
                  <CreditCard className="w-4 h-4 inline mr-2" /> Pagar con Mercado Pago
                </a>
              </>
            ) : (
              <p style={{ fontSize: 14, color: 'var(--pm-gris)', marginBottom: 14 }}>Tu pedido fue registrado. Te contactaremos para coordinar el pago.</p>
            )}

            <button onClick={() => setOrderSuccess(null)} style={{ width: '100%', border: '1px solid var(--pm-linea)', background: '#fff', color: 'var(--pm-gris)', fontWeight: 600, padding: '11px 16px', borderRadius: 12, cursor: 'pointer' }}>
              Seguir comprando
            </button>
          </div>
        </div>
      </div>
    )
  }

  /* ── Carrito (markup compartido: aside desktop + drawer móvil) ── */
  const CartPanel = ({ drawer }: { drawer?: boolean }) => (
    <aside className={`pm-cart ${drawer ? 'pm-drawer' : ''} ${drawer && showCart ? 'open' : ''}`} aria-label="Tu pedido">
      <div className="pm-cart-h">
        <ShoppingCart className="w-5 h-5" style={{ color: 'var(--pm-oro)' }} />
        <h3>Tu pedido</h3>
        <button className="x" onClick={() => setShowCart(false)} aria-label="Cerrar"><X className="w-5 h-5" /></button>
      </div>
      <div className="pm-cart-items">
        {cart.length === 0 ? (
          <div className="pm-empty"><span className="big han">空</span>Tu pedido está vacío.<br />Agrega cajas y arma tu despacho.</div>
        ) : cart.map(item => (
          <div key={item.producto_id} className="pm-ci">
            <div className="info">
              <div className="n">{item.producto_nombre}</div>
              <div className="p">{fmt(item.precio_mayorista)} /{item.unidad}</div>
            </div>
            <div className="right">
              <div className="lt">{fmt(item.precio_mayorista * item.cantidad)}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div className="pm-mini">
                  <button onClick={() => updateCartQty(item.producto_id, item.cantidad - 1)}><Minus className="w-3 h-3" /></button>
                  <b>{item.cantidad}</b>
                  <button onClick={() => updateCartQty(item.producto_id, item.cantidad + 1)}><Plus className="w-3 h-3" /></button>
                </div>
                <button className="pm-trash" onClick={() => updateCartQty(item.producto_id, 0)} aria-label="Quitar"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {cart.length > 0 && sugerido && (
        <div className="pm-suggest">
          <div className="lab">Va perfecto con tu pedido</div>
          <div className="row">
            <span className="n">{sugerido.nombre}</span>
            <span className="pz">{fmt(sugerido.precio_mayorista)}</span>
            <button onClick={() => addToCart(sugerido, 1)}>Agregar</button>
          </div>
        </div>
      )}

      <div className="pm-totals">
        {(mayorista?.descuento_pct || 0) > 0 && (
          <>
            <div className="pm-tline"><span>Subtotal (lista)</span><span>{fmt(cartSubtotal)}</span></div>
            <div className="pm-tline save"><span>Descuento {mayorista?.descuento_pct}%</span><span>-{fmt(cartAhorro)}</span></div>
          </>
        )}
        <div className="pm-tline"><span>Neto productos</span><span>{fmt(cartTotal)}</span></div>
        {cuponMonto > 0 && (
          <div className="pm-tline save"><span>🎁 Cupón 1ª compra −{cuponPct}%</span><span>-{fmt(cuponMonto)}</span></div>
        )}
        <div className="pm-tline"><span>IVA {IVA_PCT}%</span><span>{fmt(cartIva)}</span></div>
        <div className="pm-tline"><span>Despacho (RM · IVA incl.)</span><span>{cartDespacho ? fmt(cartDespacho) : '—'}</span></div>
        {canjeMonto > 0 && (
          <div className="pm-tline save"><span>★ Canje {nfmt(canjeMonto)} pts Brotes Card</span><span>-{fmt(canjeMonto)}</span></div>
        )}
        <div className="pm-tline grand"><span>Total a pagar</span><b>{fmt(cartTotalIva)}</b></div>
        {canjeElegible && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, margin: '10px 0 2px', fontSize: 12.5, color: 'var(--pm-pino)', cursor: 'pointer' }}>
            <input type="checkbox" checked={canjeOn} onChange={e => setCanjeOn(e.target.checked)} style={{ marginTop: 2, accentColor: 'var(--pm-verde)' }} />
            <span>Canjear mis <b>{nfmt(canjeDispo)} puntos</b> Brotes Card en este pedido (−{fmt(Math.min(canjeDispo, brutoPre))})</span>
          </label>
        )}
        {cuponMonto > 0 && (
          <div className="pm-note" style={{ marginTop: 8, color: '#1F4D27' }}>🎁 Tu <b>10% de primera compra</b> ya está aplicado.</div>
        )}
        {!canjeMonto && cuponMonto === 0 && (
          <div className="pm-pts-earn"><Star className="w-3.5 h-3.5" /> Acumulas {nfmt(Math.round(netoFinal * 0.015))} puntos Brotes Card</div>
        )}

        {!pedidosHabilitados && (
          <div className="pm-note" style={{ marginTop: 10, color: '#7a5a12' }}>Pedidos en marcha blanca — muy pronto podrás comprar. 🌱</div>
        )}
        {bajoMinimo && pedidosHabilitados && (
          <div className="pm-note" style={{ marginTop: 10 }}>Pedido mínimo {fmt(MINIMO_NETO)} neto · te faltan <b>{fmt(faltanteMin)}</b></div>
        )}
        <button className="pm-co" disabled={cart.length === 0 || bajoMinimo || !pedidosHabilitados}
          onClick={() => { setShowCart(false); setShowCheckout(true); setVista('catalogo') }}>
          {pedidosHabilitados ? 'Confirmar pedido →' : 'Pedidos muy pronto'}
        </button>
        <div className="pm-note">Precios netos · IVA aparte · Pago por transferencia o en línea</div>
      </div>
    </aside>
  )

  const switchVista = (v: Vista) => { setVista(v); setShowCheckout(false); setShowCart(false) }

  /* ════════════════════════════════════════════════════════════
     RENDER PRINCIPAL
  ════════════════════════════════════════════════════════════ */
  return (
    <div className="pm" style={palVars}>
      <style dangerouslySetInnerHTML={{ __html: PM_CSS }} />

      {/* Header */}
      <header className="pm-top">
        <div className="pm-top-in">
          <div className="pm-brand">
            {pal.logo
              ? /* eslint-disable-next-line @next/next/no-img-element */
                <img src={pal.logo} alt={pal.name} />
              : <span className="nm">{pal.name}</span>}
            <span className="tg">Portal mayorista</span>
          </div>
          <div className="pm-sp" />
          <div className="pm-client">
            <b>{mayorista?.nombre}</b>
            <span>{mayorista?.empresa || 'Mayorista'}{(mayorista?.descuento_pct || 0) > 0 ? ` · ${mayorista?.descuento_pct}% desc.` : ''}</span>
          </div>
          {!online && <WifiOff className="w-4 h-4" style={{ color: '#f0a' }} />}
          <button className="pm-ico" onClick={loadData} title="Actualizar"><RefreshCw className="w-4 h-4" /></button>
          <button className="pm-pts" onClick={() => switchVista('card')}><Star className="w-3.5 h-3.5" /> {nfmt(ptsDisp)} pts</button>
          <button className="pm-cart-btn" onClick={() => { setShowCart(true); setVista('catalogo'); setShowCheckout(false) }}>
            <ShoppingCart className="w-4 h-4" />
            {cartCount > 0 ? fmt(cartTotal) : 'Pedido'}
            <span className="ct">{cartCount}</span>
          </button>
        </div>
      </header>

      {/* Barra beneficio / progreso al mínimo */}
      <div className="pm-benefit">
        <div className="pm-benefit-in">
          {cartCount === 0
            ? <span>Pedido mínimo <b>{fmt(MINIMO_NETO)}</b> neto · despacho <b>{fmt(DESPACHO)}</b> (RM).</span>
            : bajoMinimo
              ? <span>Te faltan <b>{fmt(faltanteMin)}</b> para el pedido mínimo de <b>{fmt(MINIMO_NETO)}</b>.</span>
              : <span style={{ color: 'var(--pm-verde)', fontWeight: 700 }}>¡Pedido mínimo alcanzado! 🎉</span>}
          <span className="pm-bar"><i style={{ width: `${Math.min(100, Math.round(cartTotal / MINIMO_NETO * 100))}%` }} /></span>
        </div>
      </div>

      {/* Nav: vistas + categorías */}
      <nav className="pm-nav">
        <div className="pm-nav-in">
          <button className={`pm-chip ${vista === 'catalogo' ? 'on' : ''}`} onClick={() => switchVista('catalogo')}><Package className="w-3.5 h-3.5" /> Catálogo</button>
          <button className={`pm-chip ${vista === 'pedidos' ? 'on' : ''}`} onClick={() => switchVista('pedidos')}>
            <ClipboardList className="w-3.5 h-3.5" /> Pedidos {pedidos.length > 0 && <span className="b">{pedidos.length}</span>}
          </button>
          <button className={`pm-chip ${vista === 'card' ? 'on' : ''}`} onClick={() => switchVista('card')}><Star className="w-3.5 h-3.5" /> {pal.card}</button>
          <button className={`pm-chip ${vista === 'direcciones' ? 'on' : ''}`} onClick={() => switchVista('direcciones')}><MapPin className="w-3.5 h-3.5" /> Direcciones</button>
          {vista === 'catalogo' && !showCheckout && categorias.length > 0 && (
            <>
              <span style={{ width: 1, background: 'var(--pm-linea)', margin: '2px 4px' }} />
              <button className={`pm-chip ${catFilter === 'todas' ? 'on' : ''}`} onClick={() => setCatFilter('todas')}>Todas</button>
              {categorias.map(cat => (
                <button key={cat} className={`pm-chip ${esCatPropia(cat) ? 'propia' : ''} ${catFilter === cat ? 'on' : ''}`} onClick={() => setCatFilter(cat)}>{cat}</button>
              ))}
            </>
          )}
        </div>
      </nav>

      <div className={`pm-wrap ${vista === 'catalogo' && !showCheckout ? 'with-cart' : ''}`}>
        <main className="pm-main">

          {/* Marcha blanca */}
          {!pedidosHabilitados && (
            <div className="pm-warn">
              <Clock className="w-5 h-5" style={{ flex: 'none', color: '#b8860b' }} />
              <div><b>Portal en marcha blanca.</b> Puedes revisar el catálogo y armar tu carrito; los <b>pedidos se habilitan muy pronto</b>. 🌱</div>
            </div>
          )}

          {/* ── CHECKOUT ── */}
          {showCheckout ? (
            <div style={{ maxWidth: 640, margin: '0 auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h2 className="pm-h2" style={{ margin: 0 }}>Detalles del pedido</h2>
                <button onClick={() => setShowCheckout(false)} style={{ background: 'none', border: 'none', color: 'var(--pm-gris)', cursor: 'pointer', fontSize: 13 }}>← Volver</button>
              </div>

              <div className="pm-panel" style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--pm-gris)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Dirección de entrega (opcional)</label>
                {direcciones.filter((d: any) => d.estado === 'aprobada').length > 0 && (
                  <select onChange={e => setCheckoutDir(e.target.value)} defaultValue="" style={{ width: '100%', padding: 12, marginBottom: 8, border: '1px solid var(--pm-linea)', borderRadius: 11, fontSize: 14, background: '#fff' }}>
                    <option value="">Elige una de tus direcciones guardadas…</option>
                    {direcciones.filter((d: any) => d.estado === 'aprobada').map((d: any) => (
                      <option key={d.id} value={`${d.direccion}${d.comuna ? ', ' + d.comuna : ''}`}>{d.alias ? `${d.alias} — ` : ''}{d.direccion}{d.comuna ? `, ${d.comuna}` : ''}</option>
                    ))}
                  </select>
                )}
                <input type="text" value={checkoutDir} onChange={e => setCheckoutDir(e.target.value)} placeholder="…o escribe la dirección de entrega" style={{ width: '100%', padding: 12, border: '1px solid var(--pm-linea)', borderRadius: 11, fontSize: 14 }} />
                <p style={{ fontSize: 11, color: 'var(--pm-gris)', marginTop: 6 }}>Puedes guardar tus direcciones fijas en la pestaña “Direcciones”.</p>
              </div>

              <div className="pm-panel" style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--pm-gris)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Notas adicionales (opcional)</label>
                <textarea value={checkoutNotas} onChange={e => setCheckoutNotas(e.target.value)} rows={3} placeholder="Instrucciones especiales, horario de recepción…" style={{ width: '100%', padding: 12, border: '1px solid var(--pm-linea)', borderRadius: 11, fontSize: 14, resize: 'none' }} />
              </div>

              <div className="pm-panel" style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--pm-gris)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Método de pago</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button type="button" onClick={() => setMetodoPago('mercadopago')} style={{ padding: 12, borderRadius: 11, border: `1px solid ${metodoPago === 'mercadopago' ? 'var(--pm-oro)' : 'var(--pm-linea)'}`, background: metodoPago === 'mercadopago' ? 'var(--pm-beige2)' : '#fff', color: metodoPago === 'mercadopago' ? 'var(--pm-pino)' : 'var(--pm-gris)', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <CreditCard className="w-4 h-4" /> Mercado Pago
                  </button>
                  <button type="button" onClick={() => setMetodoPago('transferencia')} style={{ padding: 12, borderRadius: 11, border: `1px solid ${metodoPago === 'transferencia' ? 'var(--pm-oro)' : 'var(--pm-linea)'}`, background: metodoPago === 'transferencia' ? 'var(--pm-beige2)' : '#fff', color: metodoPago === 'transferencia' ? 'var(--pm-pino)' : 'var(--pm-gris)', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    🏦 Transferencia
                  </button>
                </div>
                {metodoPago === 'transferencia' && <p style={{ fontSize: 11, color: 'var(--pm-gris)', marginTop: 8 }}>Al confirmar te mostramos los datos bancarios. El pedido se activa cuando recibamos la transferencia.</p>}
              </div>

              <div style={{ background: 'var(--pm-pino)', color: '#fff', borderRadius: 16, padding: 16, marginBottom: 14 }}>
                <p style={{ fontSize: 11, color: 'var(--pm-oro2)', margin: '0 0 10px' }}>{cart.length} producto{cart.length !== 1 ? 's' : ''} · {cartCount} unidades</p>
                {(mayorista?.descuento_pct || 0) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 4 }}><span>Ahorro ({mayorista?.descuento_pct}%)</span><span style={{ color: '#7fd99a' }}>-{fmt(cartAhorro)}</span></div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 4 }}><span>Neto</span><span>{fmt(cartTotal)}</span></div>
                {cuponMonto > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 4 }}><span>🎁 Cupón 1ª compra (−{cuponPct}%)</span><span style={{ color: '#7fd99a' }}>-{fmt(cuponMonto)}</span></div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 4 }}><span>IVA ({IVA_PCT}%)</span><span>{fmt(cartIva)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 8 }}><span>Despacho</span><span>{fmt(cartDespacho)}</span></div>
                {canjeMonto > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cdd8cf', marginBottom: 8 }}><span>★ Canje {nfmt(canjeMonto)} pts</span><span style={{ color: '#7fd99a' }}>-{fmt(canjeMonto)}</span></div>}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 17, borderTop: '1px solid rgba(255,255,255,.12)', paddingTop: 8 }}><span>Total a pagar</span><span style={{ color: 'var(--pm-oro2)' }}>{fmt(cartTotalIva)}</span></div>
              </div>

              <button onClick={submitOrder} disabled={placing} className="pm-co" style={{ marginTop: 0 }}>
                {placing ? 'Procesando…' : (metodoPago === 'transferencia' ? 'Confirmar pedido' : `Confirmar y pagar ${fmt(cartTotalIva)}`)}
              </button>
            </div>
          ) : vista === 'catalogo' ? (
            <>
              {/* Hero */}
              <section className={`pm-hero ${heroFotos.length >= 3 ? 'has-mosaic' : ''}`}>
                <div className="panel">
                  <span className="wm han">菜</span>
                  <p className="kick">Mayoristas · Food service · Almacenes</p>
                  <h2 className="disp">Hola, {mayorista?.nombre?.split(' ')[0] || 'bienvenido'} 👋</h2>
                  <p className="lead">Tu catálogo mayorista {pal.name === 'NOMMA FOOD' ? '' : 'Brotes'}: marca propia e insumos importados, por caja cerrada y a precio mayorista.</p>
                  <label className="pm-search">
                    <Search className="w-4 h-4" />
                    <input value={busqueda} onChange={e => setBusqueda(e.target.value)} type="search" placeholder="Buscar producto o SKU…" aria-label="Buscar" />
                  </label>
                </div>
                {heroFotos.length >= 3 && (
                  <div className="pm-mosaic">
                    {heroFotos.map(p => (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <div key={p.id} className="cell"><img src={p.foto_oficial_url} alt={p.nombre} loading="lazy" /></div>
                    ))}
                  </div>
                )}
              </section>

              {/* Secciones por categoría */}
              {catalogoFiltrado.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--pm-gris)' }}>
                  <Package className="w-10 h-10" style={{ margin: '0 auto 8px', opacity: .3 }} />
                  <p style={{ fontSize: 14 }}>No hay productos{busqueda ? ` para “${busqueda}”` : ''}.</p>
                </div>
              ) : grupos.map(g => (
                <section key={g.cat} className="pm-sec">
                  <div className="pm-sec-head">
                    {esCatPropia(g.cat) && <span className="pm-ribbon"><Star className="w-3 h-3" /> Primero lo nuestro</span>}
                    <h3>{g.cat}</h3>
                    <span className="meta">{g.items.length} producto{g.items.length !== 1 ? 's' : ''}</span>
                  </div>
                  <div className="pm-grid">
                    {g.items.map(prod => {
                      const inCart = cart.find(i => i.producto_id === prod.id)
                      const isExpanded = expandedProduct === prod.id
                      const sinStock = prod.stock_actual <= 0 && prod.modalidad_produccion !== 'contra_pedido'
                      const propia = esPropioProd(prod)
                      return (
                        <article key={prod.id} className={`pm-card ${propia ? 'propia' : ''} ${sinStock ? 'off' : ''}`}>
                          <div className={`pm-ph ${prod.foto_oficial_url ? '' : 'sinfoto'}`}>
                            <div className="pm-tagrow">
                              {propia ? <span className="pm-tag propia">Nuestra marca</span> : <span />}
                              {sinStock ? <span className="pm-tag off">Sin stock</span> : <span />}
                            </div>
                            {prod.foto_oficial_url
                              ? /* eslint-disable-next-line @next/next/no-img-element */
                                <img src={prod.foto_oficial_url} alt={prod.nombre} loading="lazy" />
                              : <div className="noimg"><b>Formato HORECA · a granel</b>Sin foto</div>}
                          </div>
                          <div className="pm-body">
                            {prod.categoria && <div className="pm-catk">{prod.categoria}</div>}
                            <h4 className="pm-name">{prod.nombre}</h4>
                            {prod.sku && <div className="pm-sku">SKU: {prod.sku}</div>}
                            <div className="pm-price">
                              <span className="big">{fmt(prod.precio_mayorista)}</span> <span className="u">/{prod.unidad}</span>
                              {(mayorista?.descuento_pct || 0) > 0 && <div className="lista">{fmt(prod.precio_lista)}</div>}
                              <div className="iva">{fmt(Math.round(prod.precio_mayorista * (1 + IVA_PCT / 100)))} con IVA</div>
                            </div>
                            {prod.descripcion && (
                              <>
                                <button className="pm-desc-t" onClick={() => setExpandedProduct(isExpanded ? null : prod.id)}>
                                  {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />} {isExpanded ? 'Ocultar' : 'Ver descripción'}
                                </button>
                                {isExpanded && <p className="pm-desc">{prod.descripcion}</p>}
                              </>
                            )}
                            {!sinStock && (
                              <div className="pm-addrow">
                                {inCart ? (
                                  <div className="pm-step">
                                    <button onClick={() => updateCartQty(prod.id, inCart.cantidad - 1)}><Minus className="w-4 h-4" /></button>
                                    <b>{inCart.cantidad} {prod.unidad}</b>
                                    <button onClick={() => updateCartQty(prod.id, inCart.cantidad + 1)}><Plus className="w-4 h-4" /></button>
                                  </div>
                                ) : (
                                  <button className="pm-addb" onClick={() => addToCart(prod, 1)}><Plus className="w-4 h-4" /> Agregar</button>
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              ))}
            </>
          ) : vista === 'pedidos' ? (
            /* ── MIS PEDIDOS ── */
            <div>
              <h2 className="pm-h2">Mis pedidos</h2>
              {pedidos.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--pm-gris)' }}>
                  <ClipboardList className="w-12 h-12" style={{ margin: '0 auto 10px', opacity: .25 }} />
                  <p style={{ fontSize: 14 }}>No tienes pedidos aún.</p>
                </div>
              ) : (
                <div className="pm-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', alignItems: 'start' }}>
                  {pedidos.map(pedido => (
                    <div key={pedido.id} className="pm-panel" style={{ padding: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                        <div>
                          <p style={{ fontWeight: 700, fontSize: 14, color: 'var(--pm-pino)', margin: 0 }}>{pedido.numero_pedido}</p>
                          <p style={{ fontSize: 12, color: 'var(--pm-gris)', margin: 0 }}>{new Date(pedido.created_at).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <p style={{ fontWeight: 800, color: 'var(--pm-oro)', margin: 0 }}>{fmt(pedido.total)}</p>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${ESTADO_COLORS[pedido.estado] || 'bg-gray-100 text-gray-600'}`}>{ESTADO_LABELS[pedido.estado] || pedido.estado}</span>
                        </div>
                      </div>
                      {pedido.items?.length > 0 && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--pm-beige)' }}>
                          {pedido.items.slice(0, 3).map((item, i) => (
                            <p key={i} style={{ fontSize: 12, color: 'var(--pm-gris)', margin: '0 0 2px' }}>{item.cantidad} {item.unidad} {item.producto_nombre} · {fmt(item.precio_final * item.cantidad)}</p>
                          ))}
                          {pedido.items.length > 3 && <p style={{ fontSize: 12, color: 'var(--pm-gris)' }}>+{pedido.items.length - 3} más…</p>}
                        </div>
                      )}
                      {pedido.estado === 'pendiente_pago' && (
                        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                          <button onClick={() => pagarPedido(pedido)} disabled={pagandoId === pedido.id || modificandoId === pedido.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#009ee3', color: '#fff', fontWeight: 700, padding: '10px', borderRadius: 11, border: 'none', cursor: 'pointer' }}>
                            {pagandoId === pedido.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />} Pagar ahora
                          </button>
                          <button onClick={() => modificarPedido(pedido)} disabled={pagandoId === pedido.id || modificandoId === pedido.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#fff', color: 'var(--pm-pino)', border: '1px solid var(--pm-pino)', fontWeight: 700, padding: '10px', borderRadius: 11, cursor: 'pointer' }}>
                            {modificandoId === pedido.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />} Modificar pedido
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : vista === 'card' ? (
            /* ── BROTES CARD ── */
            <div style={{ maxWidth: 680, margin: '0 auto' }}>
              <h2 className="pm-h2">{pal.card}</h2>
              <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 22, padding: 24, color: '#fff', background: 'linear-gradient(135deg,var(--pm-pino2),var(--pm-pino) 55%,var(--pm-tinta))', border: '1px solid var(--pm-oro)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <p style={{ fontSize: 11, letterSpacing: '.18em', color: 'var(--pm-oro2)', margin: 0 }}>{pal.name}</p>
                    <h3 className="disp" style={{ fontSize: 22, margin: '2px 0 0', color: '#fff' }}>{pal.card}</h3>
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, background: 'rgba(201,162,78,.2)', color: 'var(--pm-oro2)', padding: '5px 10px', borderRadius: 999 }}>MEMBRESÍA MAYORISTA</span>
                </div>
                <div style={{ marginTop: 18 }}>
                  <p style={{ fontSize: 11, letterSpacing: '.18em', color: 'var(--pm-oro2)', margin: 0 }}>NEGOCIO</p>
                  <p style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{mayorista?.empresa || mayorista?.nombre}</p>
                </div>
                <div style={{ display: 'flex', gap: 40, marginTop: 18 }}>
                  <div><p style={{ fontSize: 11, letterSpacing: '.18em', color: 'var(--pm-oro2)', margin: 0 }}>DISPONIBLES</p><p className="disp" style={{ fontSize: 30, color: 'var(--pm-oro2)', margin: 0 }}>{nfmt(ptsDisp)}</p></div>
                  <div><p style={{ fontSize: 11, letterSpacing: '.18em', color: 'var(--pm-oro2)', margin: 0 }}>PENDIENTES</p><p className="disp" style={{ fontSize: 30, color: 'rgba(255,255,255,.9)', margin: 0 }}>{nfmt(ptsPend)}</p></div>
                </div>
                <div style={{ marginTop: 22 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'rgba(255,255,255,.8)', marginBottom: 6 }}><span>Hacia el canje mínimo</span><span style={{ fontWeight: 700 }}>{nfmt(ptsDisp)} / {nfmt(META_CANJE)}</span></div>
                  <div style={{ height: 10, borderRadius: 999, overflow: 'hidden', background: 'rgba(255,255,255,.12)' }}><div style={{ height: '100%', width: `${ptsPct}%`, background: 'linear-gradient(90deg,var(--pm-oro2),var(--pm-oro))' }} /></div>
                  <p style={{ fontSize: 11, color: 'rgba(255,255,255,.75)', marginTop: 8 }}>{ptsFaltan > 0 ? <>Canje disponible desde {nfmt(META_CANJE)} puntos · faltan <b style={{ color: '#fff' }}>{nfmt(ptsFaltan)}</b></> : <>¡Ya puedes canjear tus puntos! 🎉</>}</p>
                </div>
              </div>
              <div className="pm-panel" style={{ marginTop: 14 }}>
                <p style={{ fontWeight: 700, color: 'var(--pm-pino)', margin: '0 0 8px' }}>¿Cómo funciona tu {pal.card}?</p>
                <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--pm-gris)', fontSize: 13, display: 'grid', gap: 6 }}>
                  <li>Acumulas <b>1,5% del monto neto</b> de cada compra.</li>
                  <li>Los puntos pasan a <b>disponibles</b> cuando tu pedido se entrega con éxito.</li>
                  <li>Mientras el pedido está en curso, quedan <b>pendientes</b>.</li>
                  <li>Canjeas desde <b>{nfmt(META_CANJE)} puntos</b> por productos o descuentos.</li>
                </ul>
              </div>
            </div>
          ) : (
            /* ── DIRECCIONES ── */
            <div style={{ maxWidth: 680, margin: '0 auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <h2 className="pm-h2" style={{ margin: 0 }}>Mis direcciones de despacho</h2>
                <button onClick={() => setDirShowForm(v => !v)} style={{ background: 'none', border: 'none', color: 'var(--pm-oro)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}><Plus className="w-4 h-4" /> Agregar</button>
              </div>
              {dirShowForm && (
                <div className="pm-panel" style={{ marginBottom: 14, display: 'grid', gap: 10 }}>
                  <p style={{ fontSize: 12, color: 'var(--pm-gris)', margin: 0 }}>Queda guardada al instante y podrás <b>elegirla al hacer tu pedido</b>.</p>
                  {([['alias', 'Alias (ej: Sucursal Providencia)'], ['direccion', 'Dirección *'], ['comuna', 'Comuna'], ['contacto', 'Contacto en el local'], ['telefono', 'Teléfono']] as const).map(([k, ph]) => (
                    <input key={k} value={(dirForm as any)[k]} onChange={e => setDirForm({ ...dirForm, [k]: e.target.value })} placeholder={ph} style={{ width: '100%', padding: '10px 12px', borderRadius: 11, border: '1px solid var(--pm-linea)', fontSize: 14 }} />
                  ))}
                  <button onClick={agregarDireccion} disabled={dirSaving} className="pm-co" style={{ marginTop: 0 }}>{dirSaving ? 'Guardando…' : 'Guardar dirección'}</button>
                </div>
              )}
              {direcciones.length === 0 ? (
                <div className="pm-panel" style={{ textAlign: 'center', color: 'var(--pm-gris)', fontSize: 14 }}>
                  <MapPin className="w-8 h-8" style={{ margin: '0 auto 8px', opacity: .35 }} />
                  Aún no tienes direcciones guardadas. Agrega la de cada sucursal para despachar a distintos locales.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {direcciones.map((d: any) => (
                    <div key={d.id} className="pm-panel" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                      <div>
                        <p style={{ fontWeight: 700, color: 'var(--pm-pino)', margin: 0 }}>{d.alias || 'Dirección'}</p>
                        <p style={{ fontSize: 14, color: 'var(--pm-gris)', margin: 0 }}>{d.direccion}{d.comuna ? `, ${d.comuna}` : ''}</p>
                        {d.contacto && <p style={{ fontSize: 12, color: 'var(--pm-gris)', margin: 0 }}>{d.contacto}{d.telefono ? ` · ${d.telefono}` : ''}</p>}
                      </div>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full ${d.estado === 'aprobada' ? 'bg-green-100 text-green-700' : d.estado === 'rechazada' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`} style={{ flex: 'none', height: 'fit-content' }}>
                        {d.estado === 'aprobada' ? 'Aprobada' : d.estado === 'rechazada' ? 'Rechazada' : 'En revisión'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Carrito aside (desktop, solo en catálogo) */}
        {vista === 'catalogo' && !showCheckout && (
          <div className="pm-aside"><CartPanel /></div>
        )}
      </div>

      {/* Drawer móvil + barra inferior */}
      <div className={`pm-scrim ${showCart ? 'on' : ''}`} onClick={() => setShowCart(false)} />
      <CartPanel drawer />
      {cart.length > 0 && !showCart && !showCheckout && (
        <div className="pm-mobabar">
          <div className="mt">Tu pedido<b>{fmt(cartTotalIva)}</b></div>
          <button onClick={() => { setShowCart(true); setVista('catalogo') }}>Ver pedido ({cartCount})</button>
        </div>
      )}

      {successMsg && <div className="pm-toast on">{successMsg}</div>}
    </div>
  )
}
