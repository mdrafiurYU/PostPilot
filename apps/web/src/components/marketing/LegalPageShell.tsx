import type { ReactNode } from 'react'
import Link from 'next/link'
import { MarketingNav } from './MarketingNav'

interface LegalPageShellProps {
  title: string
  lastUpdated: string
  children: ReactNode
}

export function LegalPageShell({ title, lastUpdated, children }: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />

      <main>
        <section className="relative overflow-hidden bg-[#0A051A] text-white">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute left-1/2 top-0 h-72 w-full -translate-x-1/2 bg-gradient-to-b from-purple-600/20 to-transparent blur-3xl" />
            <div className="absolute -right-24 top-1/2 h-64 w-64 rounded-full bg-cyan-500/10 blur-[100px]" />
          </div>
          <div className="relative mx-auto max-w-3xl px-6 py-14 sm:py-20">
            <p className="text-sm font-semibold uppercase tracking-wider text-cyan-300">Legal</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-4 text-sm text-gray-400">Last updated: {lastUpdated}</p>
          </div>
        </section>

        <section className="mx-auto max-w-3xl space-y-9 px-6 py-12 sm:py-16">{children}</section>
      </main>

      <footer className="border-t border-gray-200 bg-gray-50">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-8 text-sm text-gray-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 PostPilot. All rights reserved.</p>
          <nav className="flex flex-wrap items-center gap-5">
            <Link href="/" className="transition-colors hover:text-gray-900">
              Home
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-gray-900">
              Privacy Policy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-gray-900">
              Terms of Service
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}

interface LegalSectionProps {
  title: string
  children: ReactNode
}

export function LegalSection({ title, children }: LegalSectionProps) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-gray-600">{children}</div>
    </section>
  )
}

export function LegalContactLink() {
  return (
    <a
      href="https://github.com/mdrafiurYU/PostPilot/issues"
      target="_blank"
      rel="noreferrer"
      className="font-medium text-indigo-600 hover:underline"
    >
      PostPilot support
    </a>
  )
}
