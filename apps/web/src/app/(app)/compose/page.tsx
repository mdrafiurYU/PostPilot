'use client'

import { useState } from 'react'
import { PostComposer } from '@/components/composer/PostComposer'
import { BatchComposer } from '@/components/composer/BatchComposer'

type Mode = 'single' | 'batch'

export default function ComposePage() {
  const [mode, setMode] = useState<Mode>('single')

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold text-gray-900">Compose</h1>

      <div className="mb-6 flex gap-1 rounded-lg border border-gray-200 bg-white p-1 w-fit">
        {(
          [
            { key: 'single', label: 'Single post' },
            { key: 'batch', label: 'Batch' },
          ] as const
        ).map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setMode(key)}
            className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
              mode === key ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'single' ? <PostComposer /> : <BatchComposer />}
    </div>
  )
}
