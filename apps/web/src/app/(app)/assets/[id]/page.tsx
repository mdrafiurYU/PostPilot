'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useMutation } from '@tanstack/react-query'
import { useAssetPolling } from '@/hooks/useAssetPolling'
import { deleteAsset } from '@/lib/api/assets'
import { getAssetStatusDisplay } from '@/lib/validation'
import { AdaptationViewer } from '@/components/adaptations/AdaptationViewer'
import { ClipsViewer } from '@/components/clips/ClipsViewer'

function statusBadgeClass(status: string): string {
  if (status === 'ready') return 'bg-green-100 text-green-700'
  if (status === 'failed') return 'bg-red-100 text-red-700'
  return 'bg-yellow-100 text-yellow-700'
}

export default function AssetDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: asset, isLoading, isError } = useAssetPolling(id)

  const deleteMutation = useMutation({
    mutationFn: () => deleteAsset(id),
    onSuccess: () => router.push('/assets'),
  })

  function handleDelete() {
    if (window.confirm('Delete this asset and all of its adaptations? This cannot be undone.')) {
      deleteMutation.mutate()
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 space-y-4">
        <div className="h-8 w-48 rounded bg-gray-200 animate-pulse" />
        <div className="h-6 w-24 rounded-full bg-gray-200 animate-pulse" />
        <div className="h-40 rounded-lg bg-gray-200 animate-pulse" />
      </div>
    )
  }

  if (isError || !asset) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load asset.
        </div>
      </div>
    )
  }

  const { label } = getAssetStatusDisplay(asset.status)

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-semibold text-gray-900 truncate">{asset.filename}</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${statusBadgeClass(asset.status)}`}>
          {label}
        </span>
        <button
          onClick={handleDelete}
          disabled={deleteMutation.isPending}
          className="ml-auto rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
        </button>
      </div>

      {deleteMutation.isError && (
        <p className="text-sm text-red-600">Failed to delete asset. Please try again.</p>
      )}

      {asset.status === 'failed' && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 space-y-2">
          {asset.failure_reason && (
            <p className="text-sm text-red-700">{asset.failure_reason}</p>
          )}
          <Link
            href="/assets"
            className="inline-block rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700 transition-colors"
          >
            Re-upload
          </Link>
        </div>
      )}

      <AdaptationViewer assetId={id} />
      <ClipsViewer assetId={id} />
    </div>
  )
}
