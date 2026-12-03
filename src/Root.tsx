// จุดครอบแอป: โหมด LAN จะแทนด้วยหน้าล็อกอิน (src/lan/Gate.tsx)
import type { ReactNode } from 'react'

export default function Root({ children }: { children: ReactNode }) {
  return <>{children}</>
}
