import type { Adaptation } from '@/types'

// Frontend-enriched Adaptation — the API may return additional fields
// not present in the base @postpilot/types definition.
interface EnrichedAdaptation extends Adaptation {
  media_type?: 'video' | 'image'
  url?: string // short-lived signed URL resolved by asset-service
  failure_reason?: string
}

interface AdaptationCardProps {
  adaptation: EnrichedAdaptation
}

const VIDEO_EXTENSIONS = /\.(mp4|mov|webm|m4v)$/i

export function AdaptationCard({ adaptation }: AdaptationCardProps) {
  if (adaptation.status === 'pending') {
    return <div className="h-48 w-full animate-pulse rounded bg-gray-200" />
  }

  if (adaptation.status === 'failed') {
    return (
      <div className="rounded border border-red-200 bg-red-50 p-4 text-red-700">
        <p className="font-medium">Adaptation failed</p>
        {adaptation.failure_reason && (
          <p className="mt-1 text-sm">{adaptation.failure_reason}</p>
        )}
      </div>
    )
  }

  // Adaptations are usually videos; fall back to the key extension when the
  // API doesn't provide a media type.
  const isVideo = adaptation.media_type
    ? adaptation.media_type === 'video'
    : VIDEO_EXTENSIONS.test(adaptation.s3_key)

  return (
    <div className="space-y-2">
      {adaptation.url ? (
        isVideo ? (
          <video src={adaptation.url} controls className="w-full rounded" />
        ) : (
          <img src={adaptation.url} alt={adaptation.format_variant} className="w-full rounded" />
        )
      ) : (
        <div className="flex h-48 items-center justify-center rounded bg-gray-100 text-sm text-gray-500">
          Preview unavailable
        </div>
      )}
      <div className="space-y-1 text-sm text-gray-600">
        <p><span className="font-medium">Aspect ratio:</span> {adaptation.aspect_ratio}</p>
        <p><span className="font-medium">Codec:</span> {adaptation.codec}</p>
        <p><span className="font-medium">Format:</span> {adaptation.format_variant}</p>
      </div>
    </div>
  )
}
