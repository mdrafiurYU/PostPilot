'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getAssets, assetsKeys } from '@/lib/api/assets'
import { getAssetStatusDisplay } from '@/lib/validation'
import { UploadDropzone } from '@/components/upload/UploadDropzone'
import { UploadProgress } from '@/components/upload/UploadProgress'
import type { Asset } from '@/types'

const PAGE_SIZE = 20

function AssetListItem({ asset }: { asset: Asset }) {
  const { label } = getAssetStatusDisplay(asset.status)
  const date = new Date(asset.created_at).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <Link
      href={`/assets/${asset.id}`}
      className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 transition-colors"
    >
      <span className="font-medium text-gray-900 truncate">{asset.filename}</span>
      <div className="flex items-center gap-3 ml-4 shrink-0">
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
          {asset.media_type}
        </span>
        <span className="text-xs text-gray-400">{date}</span>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700">
          {label}
        </span>
      </div>
    </Link>
  )
}

export default function AssetsPage() {
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [offset, setOffset] = useState(0)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  // Debounce the search box so we don't hit the API on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: [...assetsKeys.all, { offset, q: debouncedSearch, status: statusFilter }],
    queryFn: () =>
      getAssets(creatorId!, {
        limit: PAGE_SIZE,
        offset,
        q: debouncedSearch || undefined,
        status: statusFilter || undefined,
      }),
    enabled: !!creatorId,
  })

  const assets = data?.assets ?? []
  const total = data?.total ?? 0

  function handleUploadComplete() {
    setUploadProgress(null)
    // New uploads appear first — jump back to the first page.
    setOffset(0)
    queryClient.invalidateQueries({ queryKey: assetsKeys.all })
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold text-gray-900">Assets</h1>

      <div className="mb-6">
        <UploadDropzone
          onUploadComplete={handleUploadComplete}
          onProgress={setUploadProgress}
        />
        {uploadProgress !== null && (
          <div className="mt-3">
            <UploadProgress progress={uploadProgress} />
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by filename…"
          aria-label="Search assets"
          className="min-w-[200px] flex-1 rounded border border-gray-300 px-3 py-1.5 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setOffset(0)
          }}
          aria-label="Filter by status"
          className="rounded border border-gray-300 px-3 py-1.5 text-sm"
        >
          <option value="">All statuses</option>
          {[
            'uploading',
            'uploaded',
            'compressing',
            'compressed',
            'adapting',
            'adapted',
            'repurposing',
            'ready',
            'failed',
          ].map((s) => (
            <option key={s} value={s}>
              {getAssetStatusDisplay(s).label}
            </option>
          ))}
        </select>
      </div>

      {isLoading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Failed to load assets.</span>
          <button onClick={() => refetch()} className="underline hover:no-underline">
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="space-y-2">
          {assets.length === 0 && (
            <p className="text-sm text-gray-500">No assets yet. Upload one above.</p>
          )}
          {assets.map((asset) => (
            <AssetListItem key={asset.id} asset={asset} />
          ))}
        </div>
      )}

      {total > 0 && (
        <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
          <span>
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setOffset((o) => Math.max(o - PAGE_SIZE, 0))}
              disabled={offset === 0 || isFetching}
              className="rounded border border-gray-300 px-3 py-1.5 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              disabled={offset + PAGE_SIZE >= total || isFetching}
              className="rounded border border-gray-300 px-3 py-1.5 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
