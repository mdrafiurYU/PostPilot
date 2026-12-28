'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import type { Post } from '@/types'
import { canCancelOrReschedule } from '@/lib/posts'
import { createApprovalRequest } from '@/lib/api/workspaces'
import { useToast } from '@/components/ui/toast'

interface PostDetailDrawerProps {
  post: Post | null
  onClose: () => void
  onCancel: (id: string) => void
  onRetry: (id: string) => void
  onReschedule: (id: string, newDate: string) => void
}

function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs uppercase tracking-wide text-gray-400">{label}</dt>
      <dd className="text-sm text-gray-800">{value ?? '—'}</dd>
    </div>
  )
}

export default function PostDetailDrawer({
  post,
  onClose,
  onCancel,
  onRetry,
  onReschedule,
}: PostDetailDrawerProps) {
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [approvalLink, setApprovalLink] = useState<string | null>(null)
  const { data: session } = useSession()
  const { toast } = useToast()

  const approvalMutation = useMutation({
    mutationFn: () =>
      createApprovalRequest({
        workspaceId: session?.workspaceId ?? null,
        resourceType: 'post',
        resourceId: post!.id,
        title: post!.channel ? `${post!.channel.platform} post approval` : 'Post approval',
        caption: post!.caption ?? null,
        platform: post!.channel?.platform ?? null,
        scheduledAt: new Date(post!.scheduled_at).toISOString(),
      }),
    onSuccess: (approval) => {
      const link = `${window.location.origin}/approve/${approval.token}`
      setApprovalLink(link)
      void navigator.clipboard?.writeText(link)
      toast({ title: 'Approval link copied', variant: 'success' })
    },
  })

  if (!post) return null

  const actionable = canCancelOrReschedule(post.status)

  function run(action: () => void) {
    action()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Post details">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col gap-5 overflow-y-auto bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Post details</h2>
            <p className="mt-1 text-xs text-gray-400">{post.id}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close details"
            className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"
          >
            ✕
          </button>
        </div>

        <span className="w-fit rounded-full bg-gray-100 px-3 py-1 text-xs font-medium capitalize text-gray-700">
          {post.status}
        </span>

        <dl className="flex flex-col gap-4">
          <Field
            label="Channel"
            value={
              post.channel
                ? `${post.channel.platform_username} (${post.channel.platform})`
                : post.channel_id
            }
          />
          <Field label="Scheduled for" value={new Date(post.scheduled_at).toLocaleString()} />
          <Field label="Caption" value={post.caption} />
          <Field
            label="Published at"
            value={post.published_at ? new Date(post.published_at).toLocaleString() : undefined}
          />
          <Field label="Platform post id" value={post.platform_post_id} />
          <Field label="Retry count" value={post.retry_count} />
          <Field label="Last error" value={post.last_error} />
          <Field label="Asset" value={post.asset_id} />
          <Field label="Clip" value={post.clip_id} />
          <Field label="Batch" value={post.batch_id} />
        </dl>

        {post.last_error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {post.last_error}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-gray-100 pt-4">
          {actionable && (
            <>
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="flex-1 rounded border border-gray-300 px-2 py-1.5 text-sm"
                  aria-label="New schedule"
                />
                <button
                  onClick={() => rescheduleDate && run(() => onReschedule(post.id, rescheduleDate))}
                  disabled={!rescheduleDate}
                  className="rounded border border-blue-300 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 disabled:opacity-40"
                >
                  Reschedule
                </button>
              </div>
              <button
                onClick={() => run(() => onCancel(post.id))}
                className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
              >
                Cancel post
              </button>
            </>
          )}

          {post.status === 'failed' && (
            <button
              onClick={() => run(() => onRetry(post.id))}
              className="rounded border border-amber-300 px-3 py-1.5 text-sm text-amber-700 hover:bg-amber-50"
            >
              Retry now
            </button>
          )}

          <div className="flex flex-col gap-2">
            {approvalLink ? (
              <div className="rounded-md border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-700">
                <p className="font-medium">Approval link ready and copied</p>
                <p className="mt-1 break-all">{approvalLink}</p>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(approvalLink)}
                  className="mt-2 underline"
                >
                  Copy again
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => approvalMutation.mutate()}
                disabled={approvalMutation.isPending}
                className="self-start rounded border border-indigo-300 px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50 disabled:opacity-40"
              >
                {approvalMutation.isPending ? 'Creating link…' : 'Request client approval'}
              </button>
            )}
            {approvalMutation.isError && (
              <p className="text-xs text-red-600">Could not create an approval link.</p>
            )}
          </div>

          <Link
            href={`/analytics/posts/${post.id}`}
            className="text-sm text-indigo-600 hover:underline"
            onClick={onClose}
          >
            View analytics →
          </Link>
        </div>
      </aside>
    </div>
  )
}
