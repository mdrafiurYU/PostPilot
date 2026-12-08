'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { queryClient } from '@/lib/queryClient'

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
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="rounded-lg bg-white p-8 shadow text-center">
          <p className="text-red-600 mb-4">Failed to connect channel: {error}</p>
          <button
            onClick={() => router.push('/channels')}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Back to Channels
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <div className="mb-4 h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent mx-auto" />
        <p className="text-gray-600">Connecting your channel…</p>
      </div>
    </div>
  )
}
