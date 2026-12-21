'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { queryClient } from '@/lib/queryClient'
import { AuthCard } from '@/components/auth/AuthCard'
import { Button } from '@/components/ui/button'

export default function OAuthCallbackPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // auth-service performs the token exchange and redirects here with the result.
    const errorParam = searchParams.get('error')
    if (errorParam) {
      setError(errorParam)
      return
    }

    if (searchParams.get('connected') === '1') {
      queryClient.invalidateQueries({ queryKey: ['channels'] })
      router.replace('/channels')
    }
  }, [searchParams, router])

  if (error) {
    return (
      <AuthCard
        title="Couldn't connect channel"
        description={`We couldn't connect your channel: ${error}`}
      >
        <Button className="w-full" onClick={() => router.push('/channels')}>
          Back to Channels
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Connecting your channel" description="This only takes a moment.">
      <div className="flex justify-center py-2">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
      </div>
    </AuthCard>
  )
}
