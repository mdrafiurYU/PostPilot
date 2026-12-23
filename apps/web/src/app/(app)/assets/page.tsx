'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Video } from 'lucide-react'
import { getAssets, assetsKeys } from '@/lib/api/assets'
import { getAssetStatusDisplay } from '@/lib/validation'
import { UploadDropzone } from '@/components/upload/UploadDropzone'
import { UploadProgress } from '@/components/upload/UploadProgress'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import type { Asset } from '@/types'

const PAGE_SIZE = 20

const STATUS_OPTIONS = [
  'uploading',
  'uploaded',
  'compressing',
  'compressed',
  'adapting',
  'adapted',
  'repurposing',
  'ready',
  'failed',
]

function statusVariant(status: string): 'success' | 'destructive' | 'default' {
  if (status === 'ready') return 'success'
  if (status === 'failed') return 'destructive'
  return 'default'
}

function AssetListItem({ asset }: { asset: Asset }) {
  const { label } = getAssetStatusDisplay(asset.status)
  const date = new Date(asset.created_at).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  const isVideo = asset.media_type === 'video'

  return (
    <Link
      href={`/assets/${asset.id}`}
      className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
        {isVideo ? <Video className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{asset.filename}</span>
      <div className="ml-2 flex shrink-0 items-center gap-2 sm:gap-3">
        <Badge variant="secondary" className="hidden capitalize sm:inline-flex">
          {asset.media_type}
        </Badge>
        <span className="hidden text-xs text-gray-400 sm:inline">{date}</span>
        <Badge variant={statusVariant(asset.status)}>{label}</Badge>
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
  // Skip the initial run so it can't reset pagination right after mount.
  const searchInitialized = useRef(false)
  useEffect(() => {
    if (!searchInitialized.current) {
      searchInitialized.current = true
      return
    }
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
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Assets</h1>
        <p className="mt-1 text-sm text-gray-500">
          Upload media once and reuse it across every platform.
        </p>
      </div>

      <div className="mb-6">
        <UploadDropzone onUploadComplete={handleUploadComplete} onProgress={setUploadProgress} />
        {uploadProgress !== null && (
          <div className="mt-3">
            <UploadProgress progress={uploadProgress} />
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by filename…"
          aria-label="Search assets"
          className="flex-1"
        />
        <Select
          containerClassName="w-full sm:w-44"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            setOffset(0)
          }}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {getAssetStatusDisplay(status).label}
            </option>
          ))}
        </Select>
      </div>

      {isLoading && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[58px] rounded-lg" />
          ))}
        </div>
      )}

      {isError && (
        <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Failed to load assets.</span>
          <Button variant="link" size="sm" className="h-auto p-0 text-red-700" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="space-y-2">
          {assets.length === 0 && (
            <EmptyState
              icon={ImageIcon}
              title="No assets yet"
              description="Upload a video or image above to get started."
            />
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
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOffset((o) => Math.max(o - PAGE_SIZE, 0))}
              disabled={offset === 0 || isFetching}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              disabled={offset + PAGE_SIZE >= total || isFetching}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
