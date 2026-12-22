'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { createBatch } from '@/lib/api/batches'
import { createPost } from '@/lib/api/posts'
import { getAssets, assetsKeys } from '@/lib/api/assets'
import { getChannels, channelsKeys } from '@/lib/api/channels'
import { useBatchStatus } from '@/hooks/useBatchStatus'
import { validateBatchSize } from '@/lib/validation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'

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
      {statusMap.size === 0 && <p className="text-sm text-gray-500">Waiting for status updates…</p>}
      {Array.from(statusMap.entries()).map(([postId, status]) => (
        <div key={postId} className="flex items-center gap-2 text-sm">
          <span className="font-mono text-gray-500">{postId}</span>
          <Badge variant="secondary">{status}</Badge>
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
  const { toast } = useToast()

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
    if (!validation.valid) {
      setBatchError(validation.error)
      return
    }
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
    if (!validation.valid) {
      setSubmitError(validation.error)
      return
    }
    if (!creatorId) {
      setSubmitError('You must be signed in to create a batch.')
      return
    }
    for (let index = 0; index < posts.length; index++) {
      const post = posts[index]
      if (!post.channelId) {
        setSubmitError(`Post ${index + 1}: choose a channel.`)
        return
      }
      if (!post.scheduledAt) {
        setSubmitError(`Post ${index + 1}: choose a scheduled time.`)
        return
      }
    }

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
      toast({ title: 'Batch created', variant: 'success' })
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create batch.')
    }
  }

  if (success && batchId) {
    return (
      <Card className="flex max-w-2xl flex-col gap-4 p-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Batch created successfully</h2>
          <p className="mt-1 text-sm text-gray-500">Tracking the status of each post…</p>
        </div>
        <BatchStatusView batchId={batchId} />
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            setSuccess(false)
            setBatchId(null)
            setPosts([emptyPost()])
          }}
        >
          Create another batch
        </Button>
      </Card>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-2xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Batch composer</h2>
          <p className="mt-0.5 text-sm text-gray-500">Queue several posts at once.</p>
        </div>
        <Button type="button" size="sm" onClick={handleAddPost}>
          <Plus className="h-4 w-4" />
          Add post
        </Button>
      </div>

      {batchError && (
        <p className="text-sm text-red-600" role="alert">
          {batchError}
        </p>
      )}

      <div className="flex flex-col gap-4">
        {posts.map((post, index) => (
          <Card key={index} className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">Post {index + 1}</span>
              {posts.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemovePost(index)}
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" />
                  Remove
                </Button>
              )}
            </div>

            <Select
              value={post.assetId}
              onChange={(e) => handleChange(index, 'assetId', e.target.value)}
              aria-label={`Asset for post ${index + 1}`}
            >
              <option value="">— choose an asset —</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.filename}
                </option>
              ))}
            </Select>

            <Select
              value={post.channelId}
              onChange={(e) => handleChange(index, 'channelId', e.target.value)}
              aria-label={`Channel for post ${index + 1}`}
            >
              <option value="">— choose a channel —</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.platform_username} ({c.platform})
                </option>
              ))}
            </Select>

            <Textarea
              value={post.caption}
              onChange={(e) => handleChange(index, 'caption', e.target.value)}
              className="min-h-[80px]"
              rows={2}
              placeholder="Caption…"
              aria-label={`Caption for post ${index + 1}`}
            />

            <Input
              type="datetime-local"
              value={post.scheduledAt}
              onChange={(e) => handleChange(index, 'scheduledAt', e.target.value)}
              aria-label={`Schedule for post ${index + 1}`}
            />
          </Card>
        ))}
      </div>

      {submitError && (
        <p className="text-sm text-red-600" role="alert">
          {submitError}
        </p>
      )}

      <Button type="submit" className="self-start">
        Create batch
      </Button>
    </form>
  )
}
