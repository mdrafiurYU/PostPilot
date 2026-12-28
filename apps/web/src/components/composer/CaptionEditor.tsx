'use client'

import { useState } from 'react'
import axios from 'axios'
import { Loader2, Sparkles } from 'lucide-react'
import type { Platform } from '@/types'
import { appendHashtag } from '@/lib/validation'
import { rewriteCaption } from '@/lib/api/composer'
import type { ComposerRewriteMode } from '@/lib/api/composer'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

const CHAR_LIMITS: Record<string, number> = {
  tiktok: 2200,
  instagram: 2200,
  youtube: 5000,
  linkedin: 3000,
  facebook: 63206,
}

const DEFAULT_LIMIT = 2200

const REWRITE_MODE_OPTIONS: Array<{ value: ComposerRewriteMode; label: string }> = [
  { value: 'improve', label: 'Improve' },
  { value: 'shorten', label: 'Shorten' },
  { value: 'punchier', label: 'Stronger hook' },
  { value: 'professional', label: 'More professional' },
  { value: 'hashtags', label: 'Add hashtags' },
]

export interface CaptionEditorProps {
  value: string
  onChange: (value: string) => void
  platform?: Platform
  onHashtagAppend?: (hashtag: string) => void
}

export function appendHashtagToCaption(caption: string, hashtag: string): string {
  return appendHashtag(caption, hashtag)
}

function rewriteErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: unknown } | undefined
    if (typeof data?.error === 'string' && data.error) return data.error
    return 'AI rewrite is unavailable right now. Please try again.'
  }
  if (error instanceof Error && error.message) return error.message
  return 'AI rewrite is unavailable right now. Please try again.'
}

export function CaptionEditor({ value, onChange, platform }: CaptionEditorProps) {
  const [blurred, setBlurred] = useState(false)
  const [mode, setMode] = useState<ComposerRewriteMode>('improve')
  const [isRewriting, setIsRewriting] = useState(false)
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const [rewriteError, setRewriteError] = useState<string | null>(null)

  const limit = platform ? (CHAR_LIMITS[platform] ?? DEFAULT_LIMIT) : DEFAULT_LIMIT
  const isOverLimit = value.length > limit
  const canRewrite = !!platform && value.trim().length > 0 && !isRewriting

  function handleCaptionChange(next: string) {
    setSuggestion(null)
    setRewriteError(null)
    onChange(next)
  }

  async function handleRewrite() {
    if (!platform || !value.trim()) return
    setIsRewriting(true)
    setRewriteError(null)
    try {
      const result = await rewriteCaption({
        caption: value.trim(),
        platform,
        mode,
      })
      setSuggestion(result.caption)
    } catch (error) {
      setSuggestion(null)
      setRewriteError(rewriteErrorMessage(error))
    } finally {
      setIsRewriting(false)
    }
  }

  function acceptSuggestion() {
    if (suggestion == null) return
    setSuggestion(null)
    setRewriteError(null)
    onChange(suggestion)
  }

  return (
    <div className="flex flex-col gap-1">
      <Textarea
        value={value}
        onChange={(e) => handleCaptionChange(e.target.value)}
        onBlur={() => setBlurred(true)}
        placeholder="Write your caption..."
        aria-label="Caption"
        className="min-h-[120px] resize-y"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRewrite}
          disabled={!canRewrite}
        >
          {isRewriting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          )}
          {isRewriting ? 'Rewriting…' : 'Rewrite with AI'}
        </Button>
        <Select
          aria-label="Rewrite style"
          value={mode}
          onChange={(e) => setMode(e.target.value as ComposerRewriteMode)}
          disabled={isRewriting}
          containerClassName="w-40"
          className="h-8 text-xs"
        >
          {REWRITE_MODE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      {suggestion && (
        <div
          role="region"
          aria-label="AI suggestion"
          className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3"
        >
          <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            AI suggestion
            <span className="ml-auto font-normal text-indigo-500">
              {suggestion.length} / {limit}
            </span>
          </div>
          <p className="mt-1.5 whitespace-pre-wrap text-sm text-gray-900">{suggestion}</p>
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" onClick={acceptSuggestion}>
              Use suggestion
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSuggestion(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {rewriteError && (
        <p className="text-xs text-red-600" role="alert">
          {rewriteError}
        </p>
      )}

      <div className="flex items-center justify-between text-xs">
        <span className={isOverLimit ? 'font-medium text-red-600' : 'text-gray-500'}>
          {value.length} / {limit}
        </span>
        {platform && <span className="capitalize text-gray-400">{platform}</span>}
      </div>
      {blurred && isOverLimit && (
        <p className="text-xs text-red-600" role="alert">
          Caption exceeds the character limit{platform ? ` for ${platform}` : ''}
        </p>
      )}
    </div>
  )
}
