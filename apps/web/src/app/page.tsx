import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Hash,
  Layers,
  Scissors,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { HeroPreview } from '@/components/marketing/HeroPreview'
import { MarketingNav } from '@/components/marketing/MarketingNav'

const PLATFORMS = ['TikTok', 'Instagram', 'YouTube', 'LinkedIn', 'Facebook']

const VALUE_PROPS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Upload,
    title: 'Upload once',
    body: 'Drop a single video or image and let the pipeline handle the rest.',
  },
  {
    icon: Layers,
    title: 'Adapt everywhere',
    body: 'Aspect ratios, captions and formats tailored to each platform.',
  },
  {
    icon: CalendarDays,
    title: 'Publish on schedule',
    body: 'Pick your channels, queue posts and manage everything from one calendar.',
  },
]

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Wand2,
    title: 'AI captions that fit',
    body: 'Generate platform-aware captions and hashtags from your clip transcript.',
  },
  {
    icon: Scissors,
    title: 'Smart clips',
    body: 'Find the strongest moments in long videos and turn them into short-form clips.',
  },
  {
    icon: Layers,
    title: 'Every format, one upload',
    body: 'Aspect ratios, durations and resolutions adapted for each platform.',
  },
  {
    icon: Hash,
    title: 'Targeting that learns',
    body: 'Hashtag suggestions, best-time-to-post and reach predictions from your data.',
  },
  {
    icon: CalendarDays,
    title: 'Schedule everything',
    body: 'Queue posts across channels and manage them from a single calendar.',
  },
  {
    icon: BarChart3,
    title: 'Insights that explain',
    body: 'Track performance and get AI-written explanations of what worked.',
  },
]

const STEPS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Upload,
    title: 'Upload your source',
    body: 'Add a video or image. PostPilot stores it and starts the processing pipeline.',
  },
  {
    icon: Cpu,
    title: 'Let the pipeline adapt',
    body: 'Clips, captions, aspect ratios and platform-ready variants are generated for you.',
  },
  {
    icon: Send,
    title: 'Review, schedule, publish',
    body: 'Pick channels, fine-tune the caption, and schedule from one place.',
  },
]

const FAQ: Array<{ question: string; answer: string }> = [
  {
    question: 'What is PostPilot?',
    answer:
      'PostPilot is a creator workspace that turns one upload into platform-ready posts. It handles repurposing, captions, targeting, scheduling and performance insights.',
  },
  {
    question: 'Which platforms can I publish to?',
    answer:
      'TikTok, Instagram, YouTube, LinkedIn and Facebook. Connect your channels from the Channels page and manage them all from one dashboard.',
  },
  {
    question: 'Do I have to edit every version manually?',
    answer:
      'No. PostPilot generates adaptations, clips and captions automatically. You review them, make any adjustments you want, and schedule the final versions.',
  },
  {
    question: 'How does scheduling work?',
    answer:
      'Choose a channel and a time in the composer, or manage queued posts from the calendar. You can reschedule or cancel posts before they publish.',
  },
  {
    question: 'Where is my content stored?',
    answer:
      'Media is stored in your deployment’s Google Cloud Storage bucket, channel tokens are kept in a managed vault, and application data lives in PostgreSQL.',
  },
  {
    question: 'How do I get started?',
    answer:
      'Create an account, connect a channel, and upload your first asset. The dashboard walks you through each step.',
  },
]

function FooterColumn({ title, links }: { title: string; links: Array<[string, string]> }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</p>
      <ul className="mt-3 space-y-2 text-sm">
        {links.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className="transition-colors hover:text-white">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function Home() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-[#0A051A] text-white">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute left-1/2 top-0 h-[500px] w-full -translate-x-1/2 bg-gradient-to-b from-purple-600/20 to-transparent blur-3xl" />
            <div className="absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-cyan-500/10 blur-[100px]" />
            <div className="absolute -right-24 top-1/4 h-80 w-80 rounded-full bg-purple-700/15 blur-[110px]" />
          </div>

          <div className="relative mx-auto grid max-w-6xl gap-12 px-6 pb-16 pt-16 lg:grid-cols-2 lg:items-center lg:gap-16 lg:pb-24 lg:pt-20">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-cyan-300">
                <Sparkles className="h-3 w-3" />
                AI Creator OS
              </span>

              <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Upload Once.
                <br />
                <span className="bg-gradient-to-r from-cyan-400 via-purple-400 to-purple-600 bg-clip-text text-transparent">
                  Publish Everywhere.
                </span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-gray-400 sm:text-lg">
                The AI-powered Creator OS that transforms a single input into optimized content for
                every platform. Save hours of editing and scheduling.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/signup"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-500 to-purple-600 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_0_30px_rgba(168,85,247,0.35)] transition-shadow hover:shadow-[0_0_40px_rgba(168,85,247,0.55)]"
                >
                  Start Creating Now
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-7 py-3.5 text-sm font-medium text-gray-300 transition-colors hover:border-white/30 hover:text-white"
                >
                  See how it works
                </a>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-gray-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                  AI captions & clips
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                  Multi-platform scheduling
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                  Performance insights
                </span>
              </div>
            </div>

            <HeroPreview />
          </div>

          <div className="relative border-t border-white/5">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-6 py-6 text-[11px] uppercase tracking-[0.2em] text-gray-400">
              <span>Publish to</span>
              {PLATFORMS.map((platform) => (
                <span key={platform} className="text-gray-400">
                  {platform}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Value props */}
        <section className="border-b border-gray-100 bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 sm:grid-cols-3">
            {VALUE_PROPS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-gray-500">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 bg-gray-50 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
                Features
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Everything you need to ship more content
              </h2>
              <p className="mt-4 text-base leading-relaxed text-gray-500">
                One workspace for repurposing, captions, targeting, scheduling and analytics.
              </p>
            </div>

            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-gray-900">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-20 bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
                How it works
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                From one upload to every channel
              </h2>
              <p className="mt-4 text-base leading-relaxed text-gray-500">
                Three steps. No timeline editing required.
              </p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map(({ icon: Icon, title, body }, index) => (
                <div
                  key={title}
                  className="relative rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-semibold text-gray-500">0{index + 1}</span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-gray-900">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{body}</p>
                </div>
              ))}
            </div>

            <div className="mt-10 text-center">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
              >
                Get started free
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Why PostPilot */}
        <section className="border-y border-gray-100 bg-gray-50 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
                Why PostPilot
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Built for the way creators actually work
              </h2>
              <p className="mt-4 text-base leading-relaxed text-gray-500">
                Stop juggling five tools and a spreadsheet. Keep the source, the variants, the
                schedule and the results together.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  'Reuse one source asset across every channel.',
                  'Keep captions, clips and the schedule in one place.',
                  'See what performed and why, in plain English.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-gray-600">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <div className="grid grid-cols-2 gap-4">
                {[
                  ['Assets', 'One source'],
                  ['Channels', 'Connected'],
                  ['Captions', 'AI generated'],
                  ['Schedule', 'Queued'],
                  ['Targeting', 'Data-driven'],
                  ['Analytics', 'Explained'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                      {label}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">{value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-700">
                <ShieldCheck className="h-4 w-4" />
                Your media stays in your own cloud storage bucket.
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-3xl px-6">
            <div className="text-center">
              <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">FAQ</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Frequently asked questions
              </h2>
            </div>

            <div className="mt-10 space-y-3">
              {FAQ.map(({ question, answer }) => (
                <details
                  key={question}
                  className="group rounded-xl border border-gray-200 bg-white p-5 open:shadow-sm [&_summary::-webkit-details-marker]:hidden"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-gray-900">
                    {question}
                    <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-gray-500">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden bg-[#0A051A] py-20 text-white sm:py-24">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute left-1/2 top-1/2 h-72 w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-purple-600/20 blur-[110px]" />
          </div>
          <div className="relative mx-auto max-w-3xl px-6 text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Ready to publish everywhere?
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-gray-400">
              Upload once. PostPilot handles the formats, captions and schedule.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/signup"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-500 to-purple-600 px-7 py-3.5 text-sm font-semibold text-white shadow-[0_0_30px_rgba(168,85,247,0.35)] transition-shadow hover:shadow-[0_0_40px_rgba(168,85,247,0.55)] sm:w-auto"
              >
                Create your account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-full border border-white/15 px-7 py-3.5 text-sm font-medium text-gray-300 transition-colors hover:border-white/30 hover:text-white sm:w-auto"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#070312] text-gray-400">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
            <div>
              <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-white">
                <Sparkles className="h-5 w-5 text-cyan-400" />
                PostPilot
              </Link>
              <p className="mt-3 max-w-xs text-sm leading-relaxed">
                The AI Creator OS for repurposing, scheduling and understanding your content.
              </p>
            </div>

            <FooterColumn
              title="Product"
              links={[
                ['Features', '/#features'],
                ['How it works', '/#how-it-works'],
                ['FAQ', '/#faq'],
              ]}
            />
            <FooterColumn
              title="App"
              links={[
                ['Dashboard', '/dashboard'],
                ['Compose', '/compose'],
                ['Assets', '/assets'],
                ['Calendar', '/calendar'],
              ]}
            />
            <FooterColumn
              title="Account"
              links={[
                ['Sign in', '/login'],
                ['Create account', '/signup'],
                ['Channels', '/channels'],
                ['Settings', '/settings'],
              ]}
            />
            <FooterColumn
              title="Legal"
              links={[
                ['Privacy Policy', '/privacy'],
                ['Terms of Service', '/terms'],
              ]}
            />
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs sm:flex-row">
            <p>© 2026 PostPilot. All rights reserved.</p>
            <p>Upload once. Publish everywhere.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
