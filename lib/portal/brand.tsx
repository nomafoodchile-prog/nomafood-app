/* ════════════════════════════════════════════════════════════
   IDENTIDAD COMPARTIDA DEL PORTAL MAYORISTA (Brotes / NOMMA)
   Un solo hilo conductor para TODO el recorrido del cliente:
   login → cuenta → catálogo → carrito → pagos → Brotes Card → direcciones.
   Para recolorar una marca, editar solo los tokens de PALETA[marca].
════════════════════════════════════════════════════════════ */
import type { CSSProperties } from 'react'

export const PALETA = {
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

export type MarcaKey = keyof typeof PALETA

/* Devuelve los tokens de color de la marca, listos para el atributo style. */
export function pmVars(marca: MarcaKey): CSSProperties {
  return PALETA[marca].vars as CSSProperties
}

/* Detecta la marca por dominio / query / localStorage (cliente de Brotes nunca ve NOMMA). */
export function detectarMarca(): MarcaKey {
  try {
    if (window.location.hostname.includes('brotesasiaticos')) {
      localStorage.setItem('bma_portal_marca', 'brotes'); return 'brotes'
    }
    const q = new URLSearchParams(window.location.search).get('marca')
    if (q === 'brotes' || q === 'nomma') { localStorage.setItem('bma_portal_marca', q); return q }
    if (localStorage.getItem('bma_portal_marca') === 'nomma') return 'nomma'
  } catch { /* localStorage puede fallar en modo privado */ }
  return 'brotes'
}

/* CSS de la identidad (scoped bajo .pm). Incluye catálogo + login/cuenta + modal. */
export const PM_CSS = `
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

/* ── Acceso (login / cuenta / crear-clave / confirmación) ── mismo hilo conductor ── */
.pm-auth{min-height:100vh;display:grid;place-items:center;padding:24px max(16px,env(safe-area-inset-left));background:radial-gradient(1200px 500px at 50% -10%,var(--pm-pino2),var(--pm-pino) 60%)}
.pm-auth-card{width:100%;max-width:400px;background:#fff;border:1px solid var(--pm-oro);border-radius:20px;padding:30px 26px;box-shadow:0 26px 60px -28px rgba(0,0,0,.6)}
.pm-auth-logo{display:block;height:34px;width:auto;margin:0 auto 4px}
.pm-auth-brand{text-align:center;font-family:"Archivo",sans-serif;font-weight:900;font-stretch:84%;text-transform:uppercase;letter-spacing:.06em;color:var(--pm-pino);font-size:17px}
.pm-auth-sub{text-align:center;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:var(--pm-oro);font-weight:700;margin:2px 0 20px}
.pm-field-wrap{position:relative;display:flex;align-items:center}
.pm-field-wrap>svg{position:absolute;left:12px;color:var(--pm-gris);pointer-events:none}
.pm-field{width:100%;padding:12px 12px 12px 38px;border:1px solid var(--pm-linea);border-radius:12px;font-size:14px;color:var(--pm-tinta);background:#fff;font-family:inherit}
.pm-field:focus{outline:none;border-color:var(--pm-oro);box-shadow:0 0 0 3px rgba(201,162,78,.22)}
.pm-btn-gold{width:100%;background:var(--pm-oro);color:#2a1e06;border:none;border-radius:12px;padding:13px;font-weight:800;font-size:15px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;transition:.15s}
.pm-btn-gold:hover{background:var(--pm-oro2)}
.pm-btn-gold:disabled{opacity:.6;cursor:not-allowed}
.pm-link{background:none;border:none;color:var(--pm-verde);font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.pm-link:hover{text-decoration:underline}
.pm-err{font-size:13px;color:#b4422f}
/* modal (pop-up de bienvenida / cupón) */
.pm-modal-scrim{position:fixed;inset:0;z-index:95;background:rgba(20,30,20,.55);display:grid;place-items:center;padding:20px;animation:pmFade .2s ease}
.pm-modal{width:100%;max-width:380px;background:#fff;border:1px solid var(--pm-oro);border-radius:20px;overflow:hidden;box-shadow:0 30px 70px -30px rgba(0,0,0,.6);animation:pmPop .22s ease}
.pm-modal-head{background:linear-gradient(135deg,var(--pm-pino2),var(--pm-pino));color:#fff;padding:22px 22px 18px;text-align:center;position:relative}
.pm-modal-head .wm{position:absolute;right:10px;bottom:-6px;font-size:84px;line-height:1;color:rgba(224,192,121,.12);font-weight:900}
.pm-modal-badge{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--pm-oro2);font-weight:800;margin:0}
.pm-modal-big{font-family:"Archivo",sans-serif;font-weight:800;font-size:52px;color:#fff;margin:6px 0 0;line-height:1;letter-spacing:-.01em}
.pm-modal-sub{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--pm-oro2);font-weight:700;margin:4px 0 0}
.pm-modal-body{padding:20px 22px 22px;text-align:center}
.pm-modal-body p{color:var(--pm-gris);font-size:14px;line-height:1.5;margin:0 0 16px}
.pm-modal-x{position:absolute;top:10px;right:12px;background:rgba(255,255,255,.12);border:none;color:#fff;width:28px;height:28px;border-radius:999px;cursor:pointer;display:grid;place-items:center;z-index:2}
@keyframes pmFade{from{opacity:0}to{opacity:1}}
@keyframes pmPop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
/* botón flotante de WhatsApp → agente Brotes */
.pm-wa{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(86px + env(safe-area-inset-bottom));z-index:55;display:inline-flex;align-items:center;gap:9px;background:#25d366;color:#0b3d24;border:none;border-radius:999px;padding:11px 16px 11px 13px;font:inherit;font-weight:800;font-size:13.5px;cursor:pointer;text-decoration:none;box-shadow:0 10px 26px -10px rgba(7,61,36,.6)}
.pm-wa:hover{background:#1fbd5a}
.pm-wa .ico{display:grid;place-items:center;width:26px;height:26px;border-radius:999px;background:#fff;color:#25d366;flex:none}
.pm-wa .lb{max-width:200px;line-height:1.15}
@media(min-width:1024px){.pm-wa{bottom:calc(22px + env(safe-area-inset-bottom))}}
@media(max-width:380px){.pm-wa .lb{display:none}.pm-wa{padding:12px}}
`
