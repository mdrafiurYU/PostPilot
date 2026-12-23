'use client'

import { useState } from 'react'
import { PostComposer } from '@/components/composer/PostComposer'
import { BatchComposer } from '@/components/composer/BatchComposer'
import { AutopilotComposer } from '@/components/composer/AutopilotComposer'
import { SourceImporter } from '@/components/composer/SourceImporter'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type Mode = 'single' | 'batch' | 'import' | 'autopilot'

export default function ComposePage() {
  const [mode, setMode] = useState<Mode>('single')

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold text-gray-900">Compose</h1>

      <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
        <TabsList className="mb-6">
          <TabsTrigger value="single">Single post</TabsTrigger>
          <TabsTrigger value="batch">Batch</TabsTrigger>
          <TabsTrigger value="import">Import</TabsTrigger>
          <TabsTrigger value="autopilot">Autopilot</TabsTrigger>
        </TabsList>

        <TabsContent value="single">
          <PostComposer />
        </TabsContent>
        <TabsContent value="batch">
          <BatchComposer />
        </TabsContent>
        <TabsContent value="import">
          <SourceImporter />
        </TabsContent>
        <TabsContent value="autopilot">
          <AutopilotComposer />
        </TabsContent>
      </Tabs>
    </div>
  )
}
