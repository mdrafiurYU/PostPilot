import Link from 'next/link'
import { BarChart3, CalendarDays, Sparkles, Wand2 } from 'lucide-react'

const HIGHLIGHTS = [
  { icon: Wand2, label: 'One upload, adapted for every platform' },
  { icon: Sparkles, label: 'AI captions, clips and insights' },
  { icon: CalendarDays, label: 'Schedule across all your channels' },
  { icon: BarChart3, label: 'Track performance in one place' },
]

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 lg:grid lg:grid-cols-2">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-[#0A051A] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-cyan-500/20 blur-[100px]" />
          <div className="absolute -right-24 top-10 h-80 w-80 rounded-full bg-purple-600/25 blur-[110px]" />
        </div>

        <Link href="/" className="relative flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="h-5 w-5 text-cyan-400" />
          <span className="bg-gradient-to-r from-white to-white/70 bg-clip-text text-transparent">
            PostPilot
          </span>
        </Link>

        <div className="relative max-w-sm">
          <h2 className="text-3xl font-bold leading-tight">
            Upload once.
            <br />
            Publish everywhere.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-gray-400">
            The AI-powered Creator OS that turns a single upload into optimized content for every
            platform.
          </p>

          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm text-gray-300">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-cyan-400">
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-gray-500">© 2026 PostPilot. All rights reserved.</p>
      </aside>

      {/* Form panel */}
      <main className="flex min-h-screen items-center justify-center px-4 py-10 lg:min-h-0">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  )
}
