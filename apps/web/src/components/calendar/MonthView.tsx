'use client'

import { useState } from 'react'
import type { Post } from '@/types'
import { Button } from '@/components/ui/button'

interface MonthViewProps {
  posts: Post[]
  month: Date
  onMonthChange: (month: Date) => void
  onReschedulePost: (postId: string, newDate: string) => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function dateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function toDatetimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function statusColor(status: Post['status']): string {
  switch (status) {
    case 'published':
      return 'bg-green-100 text-green-700'
    case 'failed':
      return 'bg-red-100 text-red-700'
    case 'publishing':
      return 'bg-amber-100 text-amber-700'
    case 'cancelled':
      return 'bg-gray-100 text-gray-500 line-through'
    default:
      return 'bg-indigo-100 text-indigo-700'
  }
}

export default function MonthView({
  posts,
  month,
  onMonthChange,
  onReschedulePost,
}: MonthViewProps) {
  const [dragOver, setDragOver] = useState<string | null>(null)

  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const firstWeekday = new Date(year, monthIndex, 1).getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()

  const postsByDay = new Map<string, Post[]>()
  for (const post of posts) {
    const key = dateKey(new Date(post.scheduled_at))
    const list = postsByDay.get(key) ?? []
    list.push(post)
    postsByDay.set(key, list)
  }

  const cells: Array<Date | null> = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, monthIndex, day))
  while (cells.length % 7 !== 0) cells.push(null)

  function handleDrop(e: React.DragEvent, cellDate: Date) {
    e.preventDefault()
    setDragOver(null)
    const postId = e.dataTransfer.getData('text/plain')
    const post = posts.find((p) => p.id === postId)
    if (!post) return

    // Keep the original time of day, change the date.
    const original = new Date(post.scheduled_at)
    const target = new Date(cellDate)
    target.setHours(original.getHours(), original.getMinutes(), 0, 0)
    onReschedulePost(postId, toDatetimeLocal(target))
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
          aria-label="Previous month"
        >
          ←
        </Button>
        <h2 className="text-sm font-semibold text-gray-700">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))}
          aria-label="Next month"
        >
          →
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-gray-500">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((cellDate, index) => {
          if (!cellDate) return <div key={`empty-${index}`} className="min-h-[72px] sm:min-h-[92px] rounded bg-gray-50" />

          const key = dateKey(cellDate)
          const dayPosts = postsByDay.get(key) ?? []
          const isToday = key === dateKey(new Date())

          return (
            <div
              key={key}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(key)
              }}
              onDragLeave={() => setDragOver((current) => (current === key ? null : current))}
              onDrop={(e) => handleDrop(e, cellDate)}
              className={`min-h-[72px] sm:min-h-[92px] rounded border p-1 text-left transition-colors ${
                dragOver === key
                  ? 'border-indigo-400 bg-indigo-50'
                  : 'border-gray-200 bg-white'
              }`}
            >
              <div
                className={`mb-1 flex h-5 w-5 items-center justify-center rounded-full text-xs ${
                  isToday ? 'bg-indigo-600 font-semibold text-white' : 'text-gray-500'
                }`}
              >
                {cellDate.getDate()}
              </div>

              <div className="flex flex-col gap-1">
                {dayPosts.slice(0, 3).map((post) => (
                  <div
                    key={post.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', post.id)}
                    className={`cursor-grab truncate rounded px-1 py-0.5 text-[11px] ${statusColor(post.status)}`}
                    title={`${post.channel?.platform_username ?? post.channel_id} — ${post.status}`}
                  >
                    {new Date(post.scheduled_at).toLocaleTimeString(undefined, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    {post.channel?.platform_username ?? post.channel_id}
                  </div>
                ))}
                {dayPosts.length > 3 && (
                  <span className="px-1 text-[10px] text-gray-400">
                    +{dayPosts.length - 3} more
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
        {[
          { label: 'Scheduled', dot: 'bg-indigo-400' },
          { label: 'Published', dot: 'bg-green-400' },
          { label: 'Failed', dot: 'bg-red-400' },
          { label: 'Cancelled', dot: 'bg-gray-400' },
        ].map(({ label, dot }) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
            {label}
          </span>
        ))}
      </div>

      <p className="text-xs text-gray-500">
        Tip: drag a post onto another day to reschedule it (the time of day is kept).
      </p>
    </div>
  )
}
