'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { verifyEmail } from '@/lib/api/users'

type Status = 'verifying' | 'success' | 'error'

export default function VerifyEmailPage() {
  const [status, setStatus] = useState<Status>('verifying')
  const [message, setMessage] = useState('')
  const started = useRef(false)

  useEffect(() => {
    // Guard against the double effect invocation in React strict mode.
    if (started.current) return
    started.current = true

    const token = new URLSearchParams(window.location.search).get('token')
    if (!token) {
      setStatus('error')
      setMessage('This verification link is invalid or incomplete.')
      return
    }

    verifyEmail(token)
      .then(() => setStatus('success'))
      .catch(() => {
        setStatus('error')
        setMessage('This verification link is invalid or has expired.')
      })
  }, [])

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-lg bg-white p-8 text-center shadow">
        {status === 'verifying' && (
          <>
            <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <p className="text-sm text-gray-600">Verifying your email…</p>
          </>
        )}

        {status === 'success' && (
          <>
            <h1 className="mb-2 text-2xl font-semibold text-gray-900">Email verified</h1>
            <p className="mb-6 text-sm text-gray-500">
              Your email address is confirmed. You can now use PostPilot.
            </p>
            <Link
              href="/dashboard"
              className="inline-block rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Go to dashboard
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            <h1 className="mb-2 text-2xl font-semibold text-gray-900">Verification failed</h1>
            <p className="mb-6 text-sm text-gray-500">{message}</p>
            <Link href="/login" className="text-sm text-indigo-600 hover:underline">
              Back to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
