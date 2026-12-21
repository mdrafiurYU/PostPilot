import Link from 'next/link'
import {
  BarChart3,
  CalendarDays,
  Image as ImageIcon,
  Link2,
  PenSquare,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'

interface SummaryCard {
  title: string
  description: string
  href: string
  icon: LucideIcon
}

const CARDS: SummaryCard[] = [
  {
    title: 'Compose',
    description: 'Create a post or a batch, pick a channel, and schedule it for any platform.',
    href: '/compose',
    icon: PenSquare,
  },
  {
    title: 'Assets',
    description:
      'Upload and manage your media files. Track processing status and view platform adaptations.',
    href: '/assets',
    icon: ImageIcon,
  },
  {
    title: 'Calendar',
    description:
      'View and manage your scheduled posts across all channels. Filter by platform or channel.',
    href: '/calendar',
    icon: CalendarDays,
  },
  {
    title: 'Analytics',
    description: 'Monitor performance metrics and AI-generated insights for your published content.',
    href: '/analytics',
    icon: BarChart3,
  },
  {
    title: 'Channels',
    description:
      'Connect and manage your social media accounts on TikTok, Instagram, YouTube, and more.',
    href: '/channels',
    icon: Link2,
  },
]

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">
          Welcome to PostPilot. Jump into any section below.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map(({ title, description, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <Card className="h-full p-6 transition-shadow group-hover:shadow-md">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="mb-1.5 text-base font-semibold text-gray-900 transition-colors group-hover:text-indigo-600">
                {title}
              </h2>
              <p className="text-sm leading-relaxed text-gray-500">{description}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
