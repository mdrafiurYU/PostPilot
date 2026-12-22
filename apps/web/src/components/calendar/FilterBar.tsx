'use client'

import type { Platform, Channel, PostStatus } from '@/types'
import { Select } from '@/components/ui/select'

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

function humanize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ')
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
    <div className="flex flex-wrap gap-2">
      <Select
        containerClassName="w-40"
        value={selectedPlatform ?? ''}
        onChange={(e) => onPlatformChange(e.target.value ? (e.target.value as Platform) : undefined)}
        aria-label="Filter by platform"
      >
        <option value="">All platforms</option>
        {platforms.map((p) => (
          <option key={p} value={p}>
            {humanize(p)}
          </option>
        ))}
      </Select>

      <Select
        containerClassName="w-44"
        value={selectedChannelId ?? ''}
        onChange={(e) => onChannelChange(e.target.value || undefined)}
        aria-label="Filter by channel"
      >
        <option value="">All channels</option>
        {channels.map((c) => (
          <option key={c.id} value={c.id}>
            {c.platform_username}
          </option>
        ))}
      </Select>

      <Select
        containerClassName="w-40"
        value={selectedStatus ?? ''}
        onChange={(e) => onStatusChange(e.target.value ? (e.target.value as PostStatus) : undefined)}
        aria-label="Filter by status"
      >
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s} value={s}>
            {humanize(s)}
          </option>
        ))}
      </Select>
    </div>
  )
}
