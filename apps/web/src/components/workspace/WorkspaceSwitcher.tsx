'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { getWorkspaces, workspacesKeys } from '@/lib/api/workspaces'
import { Select } from '@/components/ui/select'

export function WorkspaceSwitcher() {
  const { data: session, update } = useSession()
  const queryClient = useQueryClient()
  const router = useRouter()
  const personalCreatorId = session?.personalCreatorId ?? session?.creatorId

  const { data: workspaces = [] } = useQuery({
    queryKey: workspacesKeys.all,
    queryFn: getWorkspaces,
    enabled: !!personalCreatorId,
  })

  async function handleChange(value: string) {
    await update({ workspaceId: value || null })
    // Drop cached data from the previous scope and re-render with the new one.
    queryClient.clear()
    router.refresh()
  }

  return (
    <Select
      containerClassName="w-full"
      value={session?.workspaceId ?? ''}
      onChange={(e) => void handleChange(e.target.value)}
      aria-label="Active workspace"
    >
      <option value="">Personal</option>
      {workspaces.map((workspace) => (
        <option key={workspace.id} value={workspace.id}>
          {workspace.name}
        </option>
      ))}
    </Select>
  )
}
