'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { ClipboardCheck, Copy, ExternalLink, XCircle } from 'lucide-react'
import {
  getApprovals,
  withdrawApproval,
  workspacesKeys,
  type ApprovalRequest,
} from '@/lib/api/workspaces'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

type StatusFilter = 'all' | ApprovalRequest['status']

const STATUS_VARIANTS: Record<
  ApprovalRequest['status'],
  'default' | 'success' | 'warning' | 'secondary'
> = {
  pending: 'default',
  approved: 'success',
  changes_requested: 'warning',
  withdrawn: 'secondary',
}

function formatStatus(status: ApprovalRequest['status']): string {
  return status.replace(/_/g, ' ')
}

export default function ApprovalsPage() {
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [filter, setFilter] = useState<StatusFilter>('all')

  const approvalsQuery = useQuery({
    queryKey: workspacesKeys.approvals,
    queryFn: getApprovals,
    enabled: !!session?.creatorId,
  })

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => withdrawApproval(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workspacesKeys.approvals })
      toast({ title: 'Approval request withdrawn', variant: 'success' })
    },
    onError: () => {
      toast({ title: 'Could not withdraw approval request', variant: 'error' })
    },
  })

  const approvals = approvalsQuery.data ?? []
  const filters: Array<{ value: StatusFilter; label: string; count: number }> = [
    { value: 'all', label: 'All', count: approvals.length },
    {
      value: 'pending',
      label: 'Pending',
      count: approvals.filter((a) => a.status === 'pending').length,
    },
    {
      value: 'changes_requested',
      label: 'Changes requested',
      count: approvals.filter((a) => a.status === 'changes_requested').length,
    },
    {
      value: 'approved',
      label: 'Approved',
      count: approvals.filter((a) => a.status === 'approved').length,
    },
  ]
  const visible =
    filter === 'all' ? approvals : approvals.filter((approval) => approval.status === filter)

  async function copyLink(token: string) {
    const link = `${window.location.origin}/approve/${token}`
    try {
      await navigator.clipboard?.writeText(link)
      toast({ title: 'Approval link copied', variant: 'success' })
    } catch {
      toast({ title: 'Could not copy link', variant: 'error' })
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Client approvals</h1>
          <p className="mt-1 text-sm text-gray-500">
            Track approval links, client feedback and publishing status.
          </p>
        </div>
        <Link
          href="/calendar"
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Request approval
        </Link>
      </div>

      {approvalsQuery.isLoading && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="space-y-3 p-5">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
      )}

      {approvalsQuery.isError && (
        <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>Failed to load approval requests.</span>
          <button
            type="button"
            onClick={() => void approvalsQuery.refetch()}
            className="underline"
          >
            Retry
          </button>
        </div>
      )}

      {!approvalsQuery.isLoading && !approvalsQuery.isError && approvals.length === 0 && (
        <EmptyState
          icon={ClipboardCheck}
          title="No approval requests yet"
          description="Open a post in the calendar and choose “Request client approval” to create a shareable review link."
          action={
            <Link
              href="/calendar"
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Go to calendar
            </Link>
          }
        />
      )}

      {!approvalsQuery.isLoading && !approvalsQuery.isError && approvals.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter approvals">
            {filters.map((option) => (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={filter === option.value}
                onClick={() => setFilter(option.value)}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                  filter === option.value
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50',
                )}
              >
                {option.label} ({option.count})
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="rounded-lg border border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-500">
              No approval requests with this status.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {visible.map((approval) => {
                const canWithdraw =
                  approval.status === 'pending' || approval.status === 'changes_requested'
                const isWithdrawing =
                  withdrawMutation.isPending && withdrawMutation.variables === approval.id
                return (
                  <li key={approval.id}>
                    <Card className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-base font-semibold text-gray-900">
                          {approval.title}
                        </h2>
                        <Badge
                          variant={STATUS_VARIANTS[approval.status] ?? 'secondary'}
                          className="capitalize"
                        >
                          {formatStatus(approval.status)}
                        </Badge>
                        {approval.platform && (
                          <Badge variant="secondary" className="capitalize">
                            {approval.platform}
                          </Badge>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-gray-500">
                        Requested {new Date(approval.created_at).toLocaleString()}
                        {approval.scheduled_at
                          ? ` · Scheduled ${new Date(approval.scheduled_at).toLocaleString()}`
                          : ''}
                        {approval.responded_at
                          ? ` · Responded ${new Date(approval.responded_at).toLocaleString()}`
                          : ''}
                      </p>

                      {approval.caption && (
                        <p className="mt-3 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                          {approval.caption}
                        </p>
                      )}

                      {approval.feedback && (
                        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                          <p className="font-medium">Client feedback</p>
                          <p className="mt-1 whitespace-pre-wrap">{approval.feedback}</p>
                        </div>
                      )}

                      {approval.status !== 'withdrawn' && (
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                          <button
                            type="button"
                            onClick={() => void copyLink(approval.token)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <Copy className="h-4 w-4" />
                            Copy link
                          </button>
                          <a
                            href={`/approve/${approval.token}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <ExternalLink className="h-4 w-4" />
                            Preview
                          </a>
                          {canWithdraw && (
                            <button
                              type="button"
                              onClick={() => withdrawMutation.mutate(approval.id)}
                              disabled={isWithdrawing}
                              className="inline-flex items-center gap-1.5 rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <XCircle className="h-4 w-4" />
                              {isWithdrawing ? 'Withdrawing…' : 'Withdraw'}
                            </button>
                          )}
                        </div>
                      )}
                    </Card>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
