'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import type { PostStatus } from '@/types'

/**
 * Subscribes to the publishing-service SSE stream for a batch and returns a
 * map of post id → latest status. SSE is read via fetch so the JWT can be
 * sent in the Authorization header (EventSource cannot set headers).
 */
export function useBatchStatus(batchId: string): Map<string, PostStatus> {
  const [statusMap, setStatusMap] = useState<Map<string, PostStatus>>(new Map())
  const { data: session } = useSession()
  const token = session?.accessToken

  useEffect(() => {
    if (!batchId || !token) return

    const controller = new AbortController()
    const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000'

    async function connect() {
      try {
        const res = await fetch(`${baseUrl}/batches/${batchId}/stream`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (!res.ok || !res.body) return

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let done = false

        while (!done) {
          const result = await reader.read()
          done = result.done
          if (done || !result.value) break
          buffer += decoder.decode(result.value, { stream: true })

          const events = buffer.split('\n\n')
          buffer = events.pop() ?? ''

          for (const event of events) {
            const dataLine = event
              .split('\n')
              .find((line) => line.startsWith('data:'))
            if (!dataLine) continue
            try {
              const msg = JSON.parse(dataLine.slice(5).trim()) as {
                postId: string
                status: PostStatus
              }
              setStatusMap((prev) => new Map(prev).set(msg.postId, msg.status))
            } catch {
              // ignore malformed events
            }
          }
        }
      } catch {
        // aborted or network error — nothing to clean up
      }
    }

    connect()

    return () => controller.abort()
  }, [batchId, token])

  return statusMap
}
