"use client"

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { createBatch } from '@/lib/api/batches'
import { createPost } from '@/lib/api/posts'
import { getAssets, assetsKeys } from '@/lib/api/assets'
import { getChannels, channelsKeys } from '@/lib/api/channels'
import { useBatchStatus } from '@/hooks/useBatchStatus'
import { validateBatchSize } from '@/lib/validation'

interface PostEntry {
  assetId: string
  channelId: string
  caption: string
  scheduledAt: string
}

function emptyPost(): PostEntry {
  return { assetId: '', channelId: '', caption: '', scheduledAt: '' }
}

function BatchStatusView({ batchId }: { batchId: string }) {
  const statusMap = useBatchStatus(batchId)
  return (
    <div className="mt-4 flex flex-col gap-1">
      {statusMap.size === 0 && (
        <p className="text-sm text-gray-500">Waiting for status updates…</p>
      )}
      {Array.from(statusMap.entries()).map(([postId, status]) => (
        <div key={postId} className="flex gap-2 text-sm">
          <span className="font-mono text-gray-500">{postId}</span>
          <span className="font-medium">{status}</span>
        </div>
      ))}
    </div>
  )
}

export function BatchComposer() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const [posts, setPosts] = useState<PostEntry[]>([emptyPost()])
  const [batchId, setBatchId] = useState<string | null>(null)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const { data: assets = [] } = useQuery({
    queryKey: assetsKeys.all,
    queryFn: async () => (await getAssets(creatorId!, { limit: 200 })).assets,
    enabled: !!creatorId,
  })

  const { data: channels = [] } = useQuery({
    queryKey: channelsKeys.all,
    queryFn: () => getChannels(creatorId!),
    enabled: !!creatorId,
  })

  function handleAddPost() {
    const validation = validateBatchSize(posts.length + 1)
    if (!validation.valid) { setBatchError(validation.error); return }
    setBatchError(null)
    setPosts((prev) => [...prev, emptyPost()])
  }

  function handleRemovePost(index: number) {
    setBatchError(null)
    setPosts((prev) => prev.filter((_, i) => i !== index))
  }

  function handleChange(index: number, field: keyof PostEntry, value: string) {
    setPosts((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    const validation = validateBatchSize(posts.length)
    if (!validation.valid) { setSubmitError(validation.error); return }
    if (!creatorId) { setSubmitError('You must be signed in to create a batch.'); return }
    try {
      // Create each post first, then group them into a batch.
      const postIds: string[] = []
      for (const p of posts) {
        const post = await createPost({
          creator_id: creatorId,
          channel_id: p.channelId,
          asset_id: p.assetId || undefined,
          caption: p.caption,
          scheduled_at: new Date(p.scheduledAt),
        })
        postIds.push(post.id)
      }

      const batch = await createBatch({
        creator_id: creatorId,
        name: `Batch ${new Date().toLocaleString()}`,
        post_ids: postIds,
      })
      setBatchId(batch.id)
      setSuccess(true)
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create batch.')
    }
  }

  if (success && batchId) {
    return (
      <div className="flex flex-col gap-4 max-w-2xl">
        <div className="rounded border border-green-300 bg-green-50 p-4 text-green-800 text-sm">
          Batch created successfully! Tracking status…
        </div>
        <BatchStatusView batchId={batchId} />
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Batch Composer</h2>
        <button type="button" onClick={handleAddPost}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700">
          Add Post
        </button>
      </div>

      {batchError && <p className="text-sm text-red-500" role="alert">{batchError}</p>}

      <div className="flex flex-col gap-4">
        {posts.map((post, index) => (
          <div key={index} className="rounded border border-gray-200 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">Post {index + 1}</span>
              <button type="button" onClick={() => handleRemovePost(index)}
                className="text-sm text-red-500 hover:text-red-700">
                Remove
              </button>
            </div>
            <select value={post.assetId}
              onChange={(e) => handleChange(index, 'assetId', e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm">
              <option value="">— choose an asset —</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>{a.filename}</option>
              ))}
            </select>
            <select value={post.channelId}
              onChange={(e) => handleChange(index, 'channelId', e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm">
              <option value="">— choose a channel —</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>{c.platform_username} ({c.platform})</option>
              ))}
            </select>
            <textarea value={post.caption}
              onChange={(e) => handleChange(index, 'caption', e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm" rows={2} placeholder="Caption…" />
            <input type="datetime-local" value={post.scheduledAt}
              onChange={(e) => handleChange(index, 'scheduledAt', e.target.value)}
              className="rounded border border-gray-300 p-2 text-sm" />
          </div>
        ))}
      </div>

      {submitError && <p className="text-sm text-red-500" role="alert">{submitError}</p>}

      <button type="submit"
        className="rounded bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 self-start">
        Create Batch
      </button>
    </form>
  )
}
