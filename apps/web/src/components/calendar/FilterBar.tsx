'use client'

import type { Platform, Channel, PostStatus } from '@/types'

interface FilterBarProps {
  platforms: Platform[]
  channels: Channel[]
  statuses: PostStatus[]
  selectedPlatform?: Platform
  selectedChannelId?: string
  selectedStatus?: PostStatus
  onPlatformChange: (platform: Platform | undefined) => void
  onChannelChange: (channelId: string | undefined) => void
  onStatusChange: (status: PostStatus | undefined) => void
}

export default function FilterBar({
  platforms,
  channels,
  statuses,
  selectedPlatform,
  selectedChannelId,
  selectedStatus,
  onPlatformChange,
  onChannelChange,
  onStatusChange,
}: FilterBarProps) {
  return (
    <div className="flex flex-wrap gap-3">
      <select
        value={selectedPlatform ?? ''}
        onChange={(e) => onPlatformChange(e.target.value ? (e.target.value as Platform) : undefined)}
        className="border rounded px-3 py-1.5 text-sm"
        aria-label="Filter by platform"
      >
        <option value="">All Platforms</option>
        {platforms.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>

      <select
        value={selectedChannelId ?? ''}
        onChange={(e) => onChannelChange(e.target.value || undefined)}
        className="border rounded px-3 py-1.5 text-sm"
        aria-label="Filter by channel"
      >
        <option value="">All Channels</option>
        {channels.map((c) => (
          <option key={c.id} value={c.id}>
            {c.platform_username}
          </option>
        ))}
      </select>

      <select
        value={selectedStatus ?? ''}
        onChange={(e) => onStatusChange(e.target.value ? (e.target.value as PostStatus) : undefined)}
        className="border rounded px-3 py-1.5 text-sm"
        aria-label="Filter by status"
      >
        <option value="">All Statuses</option>
        {statuses.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </div>
  )
}
