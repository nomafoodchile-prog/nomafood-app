import { Suspense } from 'react'
import { Sesion } from '../_c/Sesion'
export default function L({ children }: { children: React.ReactNode }) { return <Sesion><Suspense>{children}</Suspense></Sesion> }
