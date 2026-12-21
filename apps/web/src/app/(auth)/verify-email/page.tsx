'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { verifyEmail } from '@/lib/api/users'
import { AuthCard } from '@/components/auth/AuthCard'
import { Button } from '@/components/ui/button'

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

  const title =
    status === 'success'
      ? 'Email verified'
      : status === 'error'
        ? 'Verification failed'
        : 'Verifying your email'

  return (
    <AuthCard
      title={title}
      description={
        status === 'verifying'
          ? 'Hang tight while we confirm your email address.'
          : status === 'success'
            ? 'Your email address is confirmed. You can now use PostPilot.'
            : message
      }
    >
      <div className="flex justify-center py-2">
        {status === 'verifying' && <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />}
        {status === 'success' && <CheckCircle2 className="h-10 w-10 text-green-500" />}
        {status === 'error' && <XCircle className="h-10 w-10 text-red-500" />}
      </div>

      {status === 'success' && (
        <Button asChild className="mt-2 w-full">
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      )}

      {status === 'error' && (
        <Button asChild variant="outline" className="mt-2 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      )}
    </AuthCard>
  )
}
