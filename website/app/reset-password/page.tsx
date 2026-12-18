import type { Metadata } from 'next'
import Link from 'next/link'
import Icon from '@/components/Icon'
import ResetPassword from '@/components/ResetPassword'

export const metadata: Metadata = {
  title: 'Reset your password | CarmaClouds',
  description: 'Choose a new password for your CarmaClouds account.',
  robots: { index: false },
}

export default function ResetPasswordPage() {
  return (
    <main className="min-h-screen p-8">
      <div className="max-w-md mx-auto">
        <Link href="/" className="inline-flex items-center gap-1.5 text-[#16a75a] hover:text-[#1ec96e] text-sm">
          <Icon name="arrow-left" /> Back to CarmaClouds
        </Link>
        <h1 className="text-3xl font-bold mt-6 mb-6 text-white">Reset your password</h1>
        <ResetPassword />
      </div>
    </main>
  )
}
