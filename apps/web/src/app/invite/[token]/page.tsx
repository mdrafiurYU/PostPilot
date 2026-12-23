'use client'

import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { acceptWorkspaceInvite, getWorkspaceInvite } from '@/lib/api/workspaces'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export default function InvitePage() {
  const params = useParams()
  const token = String(params.token ?? '')
  const router = useRouter()
  const { status } = useSession()

  const inviteQuery = useQuery({
    queryKey: ['workspace-invite', token],
    queryFn: () => getWorkspaceInvite(token),
    enabled: !!token && status === 'authenticated',
    retry: false,
  })

  const acceptMutation = useMutation({
    mutationFn: () => acceptWorkspaceInvite(token),
    onSuccess: () => router.push('/settings'),
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 block text-center text-lg font-semibold text-indigo-600">
          PostPilot
        </Link>

        <Card className="p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-gray-900">Workspace invite</h1>

          {status === 'loading' && <Skeleton className="mt-4 h-20" />}

          {status === 'unauthenticated' && (
            <>
              <p className="mt-2 text-sm text-gray-500">
                Sign in to accept this invitation.
              </p>
              <Button asChild className="mt-4 w-full">
                <Link href={`/login`}>Sign in</Link>
              </Button>
            </>
          )}

          {status === 'authenticated' && inviteQuery.isLoading && (
            <Skeleton className="mt-4 h-20" />
          )}

          {status === 'authenticated' && inviteQuery.isError && (
            <p className="mt-2 text-sm text-red-600">
              This invite is invalid, expired, or was already used.
            </p>
          )}

          {status === 'authenticated' && inviteQuery.data && (
            <>
              <p className="mt-2 text-sm text-gray-500">
                You were invited to join <strong>{inviteQuery.data.workspace_name}</strong> as a{' '}
                {inviteQuery.data.role}.
              </p>
              {inviteQuery.data.status === 'pending' ? (
                <Button
                  className="mt-4 w-full"
                  onClick={() => acceptMutation.mutate()}
                  disabled={acceptMutation.isPending}
                >
                  {acceptMutation.isPending ? 'Accepting…' : 'Accept invite'}
                </Button>
              ) : (
                <p className="mt-4 rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-600">
                  This invite is {inviteQuery.data.status}.
                </p>
              )}
            </>
          )}

          {acceptMutation.isError && (
            <p className="mt-3 text-sm text-red-600">Could not accept the invite. Please try again.</p>
          )}
        </Card>
      </div>
    </div>
  )
}
