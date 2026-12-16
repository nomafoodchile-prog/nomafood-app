import type { Metadata, Viewport } from 'next'
export const metadata: Metadata = { title: { absolute: 'Brotes Ventas' }, manifest: '/ventas.webmanifest', robots: { index: false, follow: false }, appleWebApp: { capable: true, title: 'Brotes Ventas', statusBarStyle: 'black-translucent' }, icons: { apple: '/logos/ventas-192.png' } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#1F4D27' }
export default function L({ children }: { children: React.ReactNode }) { return children }
