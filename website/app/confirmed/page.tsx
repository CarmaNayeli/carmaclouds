import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import EmailConfirmed from '@/components/EmailConfirmed'

export const metadata: Metadata = {
  title: 'Confirm your email | CarmaClouds',
  description: 'Confirm the email address of your CarmaClouds account.',
  robots: { index: false },
}

export default function ConfirmedPage() {
  return (
    <main className="min-h-screen p-8">
      <div className="max-w-md mx-auto">
        <Link href="/" className="inline-flex items-center gap-1.5 text-[#16a75a] hover:text-[#1ec96e] text-sm">
          <Icon name="arrow-left" /> Back to CarmaClouds
        </Link>
        <EmailConfirmed />
      </div>
    </main>
  )
}
