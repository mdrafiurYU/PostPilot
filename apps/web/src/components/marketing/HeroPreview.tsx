'use client'

import { motion } from 'framer-motion'
import {
  BarChart3,
  Briefcase,
  CalendarDays,
  Camera,
  Image as ImageIcon,
  LayoutDashboard,
  Link2,
  Music2,
  PenSquare,
  Play,
  Sparkles,
  Video,
  Wand2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const NAV_ITEMS: Array<{ icon: LucideIcon; label: string; active?: boolean }> = [
  { icon: LayoutDashboard, label: 'Dashboard' },
  { icon: PenSquare, label: 'Compose', active: true },
  { icon: ImageIcon, label: 'Assets' },
  { icon: CalendarDays, label: 'Calendar' },
  { icon: BarChart3, label: 'Analytics' },
  { icon: Link2, label: 'Channels' },
]

const PLATFORMS: Array<{ icon: LucideIcon; label: string; tone: string }> = [
  { icon: Music2, label: 'TikTok', tone: 'text-white' },
  { icon: Camera, label: 'Instagram', tone: 'text-pink-400' },
  { icon: Video, label: 'YouTube', tone: 'text-red-400' },
  { icon: Briefcase, label: 'LinkedIn', tone: 'text-sky-400' },
]

export function HeroPreview() {
  return (
    <motion.div
      aria-hidden="true"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: 'easeOut', delay: 0.15 }}
      className="relative mx-auto w-full max-w-xl"
    >
      {/* Ambient glow */}
      <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-tr from-cyan-500/10 via-purple-500/10 to-transparent blur-2xl" />

      {/* Product window */}
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0D0820]/90 shadow-2xl backdrop-blur-xl">
        {/* Title bar */}
        <div className="flex items-center gap-1.5 border-b border-white/5 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400/70" />
          <span className="ml-3 rounded-md bg-white/5 px-2 py-0.5 text-[10px] text-gray-500">
            app.postpilot.ai
          </span>
        </div>

        <div className="grid grid-cols-[104px_1fr] sm:grid-cols-[132px_1fr]">
          {/* Sidebar */}
          <div className="border-r border-white/5 p-2 sm:p-3">
            <div className="mb-3 flex items-center gap-1.5 px-1.5 text-[11px] font-semibold text-indigo-300">
              <Sparkles className="h-3 w-3" />
              PostPilot
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.map(({ icon: Icon, label, active }) => (
                <div
                  key={label}
                  className={`flex items-center gap-1.5 rounded-md px-1.5 py-1.5 text-[10px] ${
                    active ? 'bg-indigo-500/15 text-indigo-200' : 'text-gray-500'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Main panel */}
          <div className="min-w-0 p-3 sm:p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-white">New post</p>
                <p className="text-[9px] text-gray-500">One upload · every platform</p>
              </div>
              <span className="shrink-0 rounded-full bg-cyan-400/10 px-2 py-0.5 text-[9px] font-medium text-cyan-300">
                AI ready
              </span>
            </div>

            {/* Video preview */}
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg border border-white/5 bg-gradient-to-br from-cyan-500/15 via-indigo-500/15 to-purple-500/20">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(34,211,238,0.16),transparent_45%),radial-gradient(circle_at_70%_80%,rgba(168,85,247,0.18),transparent_45%)]" />
              <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
                <Play className="ml-0.5 h-3.5 w-3.5 fill-white text-white" />
              </div>
              <span className="absolute bottom-2 left-2 rounded bg-black/40 px-1.5 py-0.5 text-[9px] text-gray-300">
                weekly-vlog.mp4 · 12:05
              </span>
            </div>

            {/* Platform chips */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PLATFORMS.map(({ icon: Icon, label, tone }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-gray-300"
                >
                  <Icon className={`h-2.5 w-2.5 ${tone}`} />
                  {label}
                </span>
              ))}
            </div>

            {/* Caption skeleton */}
            <div className="mt-2.5 rounded-md border border-white/5 bg-black/20 p-2">
              <div className="mb-1 flex items-center gap-1 text-[9px] font-medium text-cyan-300">
                <Wand2 className="h-2.5 w-2.5" />
                AI caption
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded bg-white/10" />
                <div className="h-1.5 w-4/5 rounded bg-white/10" />
                <div className="h-1.5 w-2/3 rounded bg-white/5" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating badges */}
      <motion.div
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.7 }}
        className="absolute -right-3 top-16 hidden items-center gap-1.5 rounded-xl border border-white/10 bg-[#140B2E]/90 px-3 py-2 text-[10px] text-gray-300 shadow-xl backdrop-blur sm:flex"
      >
        <CalendarDays className="h-3 w-3 text-cyan-400" />
        Scheduled · 9:00 AM
      </motion.div>

      <motion.div
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.9 }}
        className="absolute -left-4 bottom-10 hidden items-center gap-1.5 rounded-xl border border-white/10 bg-[#140B2E]/90 px-3 py-2 text-[10px] text-gray-300 shadow-xl backdrop-blur sm:flex"
      >
        <Sparkles className="h-3 w-3 text-purple-400" />
        4 platforms adapted
      </motion.div>
    </motion.div>
  )
}
