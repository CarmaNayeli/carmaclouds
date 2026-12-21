import type { Metadata } from 'next'
import './globals.css'
import CookieBanner from '@/components/CookieBanner'

export const metadata: Metadata = {
  metadataBase: new URL('https://carmaclouds.com'),
  title: 'CarmaClouds: DiceCloud characters on Roll20, Owlbear Rodeo and Foundry VTT',
  description: 'A free browser extension that brings your DiceCloud V2 characters to Roll20, Owlbear Rodeo and Foundry VTT.',
  openGraph: { images: '/carmaclouds-die.png' },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <CookieBanner />
      </body>
    </html>
  )
}
