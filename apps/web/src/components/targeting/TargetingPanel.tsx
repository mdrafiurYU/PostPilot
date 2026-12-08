"use client"

import { useState } from 'react'
import type { Platform } from '@/types'
import { HashtagPanel } from './HashtagPanel'
import { TimingPanel } from './TimingPanel'
import { TrendsPanel } from './TrendsPanel'
import { PredictionPanel } from './PredictionPanel'

interface TargetingPanelProps {
  postId: string
  platform: Platform
  channelId: string
  onHashtagSelect: (hashtag: string) => void
  /** Called when the creator accepts a recommended time slot. */
  onApplyTiming?: (scheduledAtIso: string) => void
  /** Predictions require a persisted post; hide during composing. */
  showPrediction?: boolean
}

const TREND_CATEGORIES = [
  'general',
  'education',
  'entertainment',
  'lifestyle',
  'tech',
  'fitness',
  'food',
  'travel',
  'beauty',
  'gaming',
]

export function TargetingPanel({
  postId,
  platform,
  channelId,
  onHashtagSelect,
  onApplyTiming,
  showPrediction = true,
}: TargetingPanelProps) {
  const [category, setCategory] = useState('general')

  return (
    <div className="flex flex-col gap-6">
      <HashtagPanel postId={postId} platform={platform} onHashtagSelect={onHashtagSelect} />
      <TimingPanel channelId={channelId} onApplySlot={onApplyTiming} />

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <label htmlFor="trend-category" className="text-sm font-medium text-gray-700">
            Trend category
          </label>
          <select
            id="trend-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          >
            {TREND_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <TrendsPanel platform={platform} category={category} />
      </div>

      {showPrediction && <PredictionPanel postId={postId} platform={platform} />}
    </div>
  )
}
