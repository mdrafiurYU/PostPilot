'use client'

import { useQuery } from '@tanstack/react-query'
import { assetsKeys, getClips } from '@/lib/api/assets'

function formatSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function ClipsViewer({ assetId }: { assetId: string }) {
  const { data: clips, isLoading, isError, refetch } = useQuery({
    queryKey: [...assetsKeys.detail(assetId), 'clips'],
    queryFn: () => getClips(assetId),
  })

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-6 w-32 animate-pulse rounded bg-gray-200" />
        <div className="h-40 w-full animate-pulse rounded bg-gray-200" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="rounded border border-red-200 bg-red-50 p-4 text-red-700">
        <p className="font-medium">Failed to load clips</p>
        <button onClick={() => refetch()} className="mt-2 text-sm underline hover:no-underline">
          Retry
        </button>
      </div>
    )
  }

  if (!clips || clips.length === 0) {
    return <p className="text-sm text-gray-500">No clips generated yet.</p>
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-900">Clips &amp; Captions</h2>
      {clips.map((clip) => (
        <div key={clip.id} className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-gray-700">
              <span className="font-medium">
                {formatSeconds(clip.start_seconds)}–{formatSeconds(clip.end_seconds)}
              </span>{' '}
              <span className="text-gray-400">({Math.round(clip.duration_seconds)}s)</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span>Engagement score: {clip.engagement_score.toFixed(2)}</span>
              {clip.subtitles_url && (
                <a href={clip.subtitles_url} className="text-indigo-600 hover:underline" download>
                  Download subtitles
                </a>
              )}
            </div>
          </div>

          {clip.url ? (
            <video src={clip.url} controls className="w-full max-w-md rounded" />
          ) : (
            <div className="flex h-32 items-center justify-center rounded bg-gray-100 text-sm text-gray-500">
              Preview unavailable
            </div>
          )}

          {clip.captions.length > 0 && (
            <ul className="space-y-2">
              {clip.captions.map((caption) => (
                <li key={caption.id} className="rounded bg-gray-50 p-3 text-sm text-gray-700">
                  <div className="mb-1 flex items-center gap-2 text-xs text-gray-500">
                    <span className="capitalize">{caption.platform}</span>
                    <span>{caption.character_count} chars</span>
                  </div>
                  <p>{caption.text}</p>
                  {caption.hashtags.length > 0 && (
                    <p className="mt-1 flex flex-wrap gap-1">
                      {caption.hashtags.map((tag) => (
                        <span key={tag} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
                          #{tag.replace(/^#/, '')}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
