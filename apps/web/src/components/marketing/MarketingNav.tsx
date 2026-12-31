'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Menu, Sparkles, X } from 'lucide-react'

const LINKS = [
  { href: '/#features', label: 'Features' },
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#faq', label: 'FAQ' },
]

export function MarketingNav() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0A051A]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-white">
          <Sparkles className="h-5 w-5 text-cyan-400" />
          PostPilot
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium text-gray-300 md:flex">
          {LINKS.map(({ href, label }) => (
            <a key={href} href={href} className="transition-colors hover:text-white">
              {label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/login"
            className="text-sm font-medium text-gray-300 transition-colors hover:text-white"
          >
            Login
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0A051A] transition-colors hover:bg-gray-200"
          >
            Get Started
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="marketing-mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="rounded-md p-2 text-gray-300 transition-colors hover:bg-white/10 hover:text-white md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div id="marketing-mobile-menu" className="border-t border-white/10 px-6 py-4 md:hidden">
          <nav className="flex flex-col gap-3 text-sm font-medium text-gray-300">
            {LINKS.map(({ href, label }) => (
              <a
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="transition-colors hover:text-white"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="mt-5 flex items-center gap-3">
            <Link
              href="/login"
              className="flex-1 rounded-full border border-white/20 px-4 py-2 text-center text-sm font-medium text-white"
            >
              Login
            </Link>
            <Link
              href="/signup"
              className="flex-1 rounded-full bg-white px-4 py-2 text-center text-sm font-semibold text-[#0A051A]"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  )
}
