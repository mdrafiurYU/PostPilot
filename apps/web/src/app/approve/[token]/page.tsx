'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, MessageSquare } from 'lucide-react'
import {
  getApprovalPreview,
  getPublicApproval,
  respondToPublicApproval,
} from '@/lib/api/workspaces'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

export default function ApprovePage() {
  const params = useParams()
  const token = String(params.token ?? '')
  const [feedback, setFeedback] = useState('')

  const approvalQuery = useQuery({
    queryKey: ['public-approval', token],
    queryFn: () => getPublicApproval(token),
    enabled: !!token,
    retry: false,
  })

  const previewQuery = useQuery({
    queryKey: ['public-approval-preview', token],
    queryFn: () => getApprovalPreview(token),
    enabled: !!token && !!approvalQuery.data,
    retry: false,
  })

  const respondMutation = useMutation({
    mutationFn: (status: 'approved' | 'changes_requested') =>
      respondToPublicApproval(token, status, feedback.trim() || undefined),
  })

  const approval = approvalQuery.data
  const status = respondMutation.data?.status ?? approval?.status
  const feedbackText = respondMutation.data?.feedback ?? approval?.feedback

  return (
    <div className="flex min-h-screen justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-lg">
        <Link href="/" className="mb-6 block text-center text-lg font-semibold text-indigo-600">
          PostPilot
        </Link>

        <Card className="p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-gray-900">Client approval</h1>

          {approvalQuery.isLoading && (
            <div className="mt-4 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-24" />
            </div>
          )}

          {approvalQuery.isError && (
            <p className="mt-2 text-sm text-red-600">
              This approval link is invalid or has expired.
            </p>
          )}

          {approval && (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {approval.platform && (
                  <Badge variant="secondary" className="capitalize">
                    {approval.platform}
                  </Badge>
                )}
                <Badge
                  variant={
                    status === 'approved'
                      ? 'success'
                      : status === 'changes_requested'
                        ? 'warning'
                        : 'default'
                  }
                  className="capitalize"
                >
                  {status?.replace(/_/g, ' ')}
                </Badge>
                {approval.scheduled_at && (
                  <span className="text-xs text-gray-500">
                    {new Date(approval.scheduled_at).toLocaleString()}
                  </span>
                )}
              </div>

              {previewQuery.isLoading && <Skeleton className="mt-4 h-48 w-full" />}
              {previewQuery.data && (
                <div className="mt-4 overflow-hidden rounded-lg border border-gray-200 bg-black">
                  {previewQuery.data.media_type === 'image' ? (
                    <img
                      src={previewQuery.data.url}
                      alt={previewQuery.data.filename}
                      className="mx-auto max-h-96 w-full object-contain"
                    />
                  ) : (
                    <video
                      src={previewQuery.data.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-96 w-full"
                    />
                  )}
                </div>
              )}

              <h2 className="mt-5 text-base font-semibold text-gray-900">{approval.title}</h2>
              {approval.caption && (
                <p className="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                  {approval.caption}
                </p>
              )}

              {status === 'pending' ? (
                <div className="mt-5 flex flex-col gap-3">
                  <Textarea
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Optional feedback for the creator…"
                    className="min-h-[90px]"
                    maxLength={1000}
                    aria-label="Feedback"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => respondMutation.mutate('approved')}
                      disabled={respondMutation.isPending}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => respondMutation.mutate('changes_requested')}
                      disabled={respondMutation.isPending}
                    >
                      <MessageSquare className="h-4 w-4" />
                      Request changes
                    </Button>
                  </div>
                  {respondMutation.isError && (
                    <p className="text-sm text-red-600">
                      Could not submit your response. Please try again.
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-5 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
                  {status === 'approved'
                    ? 'This post was approved. Thanks!'
                    : 'Changes were requested. The creator will see your feedback.'}
                  {feedbackText && <p className="mt-2 text-gray-700">“{feedbackText}”</p>}
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
