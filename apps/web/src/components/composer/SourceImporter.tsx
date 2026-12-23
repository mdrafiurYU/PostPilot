'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Link2, Sparkles, Type } from 'lucide-react'
import { generateSourceDrafts, type SourceDraft } from '@/lib/api/sources'
import { createPost } from '@/lib/api/posts'
import { channelsKeys, getChannels } from '@/lib/api/channels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'

export function SourceImporter() {
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const [inputType, setInputType] = useState<'url' | 'text'>('text')
  const [value, setValue] = useState('')
  const [selectedDraft, setSelectedDraft] = useState<SourceDraft | null>(null)
  const [channelId, setChannelId] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')

  const { data: channels = [] } = useQuery({
    queryKey: channelsKeys.all,
    queryFn: () => getChannels(creatorId!),
    enabled: !!creatorId,
  })

  const generateMutation = useMutation({
    mutationFn: () => generateSourceDrafts({ inputType, value: value.trim() }),
    onSuccess: () => setSelectedDraft(null),
  })

  const scheduleMutation = useMutation({
    mutationFn: () => {
      const hashtags = selectedDraft!.hashtags.map((tag) => `#${tag}`).join(' ')
      return createPost({
        creator_id: creatorId,
        channel_id: channelId,
        caption: [selectedDraft!.caption, hashtags].filter(Boolean).join('\n\n'),
        scheduled_at: new Date(scheduledAt),
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['posts'] })
      toast({ title: 'Post scheduled', variant: 'success' })
      setSelectedDraft(null)
      setChannelId('')
      setScheduledAt('')
    },
  })

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-semibold text-gray-900">Import content</h2>
        </div>
        <p className="mt-1 text-sm text-gray-500">
          Paste a URL or some text and PostPilot will draft posts for every platform.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            generateMutation.mutate()
          }}
          className="mt-4 flex flex-col gap-3"
        >
          <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1 w-fit">
            <Button
              type="button"
              size="sm"
              variant={inputType === 'text' ? 'default' : 'ghost'}
              onClick={() => setInputType('text')}
            >
              <Type className="h-4 w-4" />
              Text
            </Button>
            <Button
              type="button"
              size="sm"
              variant={inputType === 'url' ? 'default' : 'ghost'}
              onClick={() => setInputType('url')}
            >
              <Link2 className="h-4 w-4" />
              URL
            </Button>
          </div>

          {inputType === 'url' ? (
            <Input
              type="url"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="https://example.com/blog-post"
              aria-label="Source URL"
              required
            />
          ) : (
            <Textarea
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Paste a blog post, newsletter, transcript or notes…"
              aria-label="Source text"
              className="min-h-[140px]"
              required
              minLength={20}
            />
          )}

          <Button
            type="submit"
            className="self-start"
            disabled={value.trim().length < 20 || generateMutation.isPending}
          >
            {generateMutation.isPending ? 'Generating…' : 'Generate drafts'}
          </Button>

          {generateMutation.isError && (
            <p role="alert" className="text-sm text-red-600">
              Could not generate drafts. Check the input and try again.
            </p>
          )}
        </form>
      </Card>

      {generateMutation.data && (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{generateMutation.data.title}</h2>
            {generateMutation.data.summary && (
              <p className="mt-1 text-sm text-gray-500">{generateMutation.data.summary}</p>
            )}
          </div>

          {generateMutation.data.drafts.map((draft, index) => (
            <Card key={`${draft.platform}-${index}`} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="secondary" className="capitalize">
                  {draft.platform}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => setSelectedDraft(draft)}>
                  Use this
                </Button>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-gray-800">{draft.caption}</p>
              {draft.hashtags.length > 0 && (
                <p className="mt-2 text-xs text-indigo-600">
                  {draft.hashtags.map((tag) => `#${tag}`).join(' ')}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {selectedDraft && (
        <Card className="border-indigo-100 bg-indigo-50/50 p-5">
          <h2 className="text-base font-semibold text-gray-900">Schedule this draft</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              scheduleMutation.mutate()
            }}
            className="mt-3 flex flex-col gap-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="import-channel">Channel</Label>
                <Select
                  id="import-channel"
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  required
                >
                  <option value="">— choose a channel —</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.platform_username} ({channel.platform})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="import-schedule">Schedule</Label>
                <Input
                  id="import-schedule"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="submit" disabled={!channelId || !scheduledAt || scheduleMutation.isPending}>
                {scheduleMutation.isPending ? 'Scheduling…' : 'Schedule post'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSelectedDraft(null)}>
                Cancel
              </Button>
            </div>

            {scheduleMutation.isError && (
              <p role="alert" className="text-sm text-red-600">
                Could not schedule this draft.
              </p>
            )}
          </form>
        </Card>
      )}
    </div>
  )
}
