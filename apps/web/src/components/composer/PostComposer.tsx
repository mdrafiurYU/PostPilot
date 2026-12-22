'use client'

import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Check, CheckCircle2 } from 'lucide-react'
import { getAssets, assetsKeys } from '@/lib/api/assets'
import { getChannels, channelsKeys } from '@/lib/api/channels'
import { createPost } from '@/lib/api/posts'
import { validateScheduledAt, appendHashtag } from '@/lib/validation'
import { CaptionEditor } from './CaptionEditor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const TargetingPanel = lazy(() =>
  import('@/components/targeting/TargetingPanel').then((m) => ({ default: m.TargetingPanel })),
)

interface PostFormValues {
  assetId: string
  channelId: string
  caption: string
  scheduledAt: string
}

const STEPS: Array<{ id: number; label: string; fields: Array<keyof PostFormValues> }> = [
  { id: 1, label: 'Asset', fields: ['assetId'] },
  { id: 2, label: 'Channel', fields: ['channelId'] },
  { id: 3, label: 'Schedule', fields: ['scheduledAt'] },
]
const TOTAL_STEPS = STEPS.length
const DRAFT_KEY = 'postpilot:compose-draft'

export function PostComposer() {
  const [step, setStep] = useState(1)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const restoredDraft = useRef(false)

  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const creatorId = session?.creatorId
  const { toast } = useToast()

  const { data: assets = [], isLoading: assetsLoading } = useQuery({
    queryKey: assetsKeys.all,
    queryFn: async () => (await getAssets(creatorId!, { limit: 200 })).assets,
    enabled: !!creatorId,
  })

  const { data: channels = [], isLoading: channelsLoading } = useQuery({
    queryKey: channelsKeys.all,
    queryFn: () => getChannels(creatorId!),
    enabled: !!creatorId,
  })

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PostFormValues>({
    defaultValues: { assetId: '', channelId: '', caption: '', scheduledAt: '' },
  })

  const assetId = watch('assetId')
  const captionValue = watch('caption')
  const selectedChannelId = watch('channelId')
  const scheduledAt = watch('scheduledAt')
  const selectedChannel = channels.find((c) => c.id === selectedChannelId)

  // Restore a draft once on mount.
  useEffect(() => {
    if (restoredDraft.current) return
    restoredDraft.current = true

    const raw = window.localStorage.getItem(DRAFT_KEY)
    if (!raw) return

    try {
      const draft = JSON.parse(raw) as Partial<PostFormValues>
      if (draft.assetId) setValue('assetId', draft.assetId)
      if (draft.channelId) setValue('channelId', draft.channelId)
      if (draft.caption) setValue('caption', draft.caption)
      if (draft.scheduledAt) setValue('scheduledAt', draft.scheduledAt)
      toast({ title: 'Draft restored', variant: 'info' })
    } catch {
      window.localStorage.removeItem(DRAFT_KEY)
    }
  }, [setValue, toast])

  // Persist the draft as the user types.
  useEffect(() => {
    if (success) return
    const timer = setTimeout(() => {
      window.localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ assetId, channelId: selectedChannelId, caption: captionValue, scheduledAt }),
      )
    }, 500)
    return () => clearTimeout(timer)
  }, [assetId, selectedChannelId, captionValue, scheduledAt, success])

  function handleScheduledAtChange(value: string) {
    setValue('scheduledAt', value)
    if (!value) {
      setScheduleError(null)
      return
    }
    const result = validateScheduledAt(new Date(value))
    setScheduleError(result.valid ? null : result.error)
  }

  async function goToStep(next: number) {
    if (next <= step) {
      setStep(next)
      return
    }
    const current = STEPS.find((s) => s.id === step)
    const valid = current ? await trigger(current.fields) : true
    if (valid) setStep(next)
  }

  /** Convert an ISO timestamp to the local value a datetime-local input expects. */
  function toDatetimeLocal(iso: string): string {
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  async function onSubmit(data: PostFormValues) {
    setSubmitError(null)
    if (!creatorId) {
      setSubmitError('You must be signed in to schedule a post.')
      return
    }
    try {
      await createPost({
        creator_id: creatorId,
        asset_id: data.assetId || undefined,
        channel_id: data.channelId,
        caption: data.caption,
        scheduled_at: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      })
      await queryClient.invalidateQueries({ queryKey: ['posts'] })
      window.localStorage.removeItem(DRAFT_KEY)
      setSuccess(true)
      toast({ title: 'Post scheduled', variant: 'success' })
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to schedule post.')
    }
  }

  if (success) {
    return (
      <Card className="max-w-lg p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-green-600" />
          <div>
            <h2 className="text-base font-semibold text-gray-900">Post scheduled</h2>
            <p className="mt-1 text-sm text-gray-500">
              Your post is queued and will publish at the scheduled time.
            </p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <Button asChild variant="outline">
            <Link href="/calendar">View calendar</Link>
          </Button>
          <Button
            onClick={() => {
              reset()
              setStep(1)
              setScheduleError(null)
              setSuccess(false)
            }}
          >
            Create another
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <Card className="max-w-lg p-6">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
        {/* Stepper */}
        <ol className="flex items-center gap-2">
          {STEPS.map((s, index) => {
            const isComplete = step > s.id
            const isActive = step === s.id
            return (
              <li
                key={s.id}
                className={cn('flex items-center gap-2', index === STEPS.length - 1 ? '' : 'flex-1')}
              >
                <button
                  type="button"
                  onClick={() => goToStep(s.id)}
                  aria-current={isActive ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-full px-1 py-1 text-sm font-medium transition-colors',
                    isActive
                      ? 'text-indigo-700'
                      : isComplete
                        ? 'text-gray-700'
                        : 'text-gray-400',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full border text-xs',
                      isActive
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : isComplete
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                          : 'border-gray-300 text-gray-400',
                    )}
                  >
                    {isComplete ? <Check className="h-3 w-3" /> : s.id}
                  </span>
                  <span className="hidden sm:inline">{s.label}</span>
                </button>
                {index < STEPS.length - 1 && <span className="h-px flex-1 bg-gray-200" />}
              </li>
            )
          })}
        </ol>

        {step === 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="assetId">Select asset</Label>
            {assetsLoading ? (
              <p className="text-sm text-gray-500">Loading assets…</p>
            ) : (
              <Select
                id="assetId"
                {...register('assetId', { required: 'Please select an asset.' })}
              >
                <option value="">— choose an asset —</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename}
                  </option>
                ))}
              </Select>
            )}
            {errors.assetId && (
              <p className="text-xs text-red-600" role="alert">
                {errors.assetId.message}
              </p>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-1.5">
            <Label htmlFor="channelId">Select channel</Label>
            {channelsLoading ? (
              <p className="text-sm text-gray-500">Loading channels…</p>
            ) : (
              <Select
                id="channelId"
                {...register('channelId', { required: 'Please select a channel.' })}
              >
                <option value="">— choose a channel —</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.platform_username} ({c.platform})
                  </option>
                ))}
              </Select>
            )}
            {errors.channelId && (
              <p className="text-xs text-red-600" role="alert">
                {errors.channelId.message}
              </p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label>Caption</Label>
              <CaptionEditor
                value={captionValue}
                onChange={(val) => setValue('caption', val)}
                platform={selectedChannel?.platform}
              />
            </div>

            {selectedChannel && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Badge variant="secondary" className="capitalize">
                    {selectedChannel.platform}
                  </Badge>
                  @{selectedChannel.platform_username}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-800">
                  {captionValue || 'Your caption preview will appear here.'}
                </p>
              </div>
            )}

            {selectedChannel && assetId && (
              <Suspense fallback={<p className="text-sm text-gray-500">Loading targeting panel…</p>}>
                <TargetingPanel
                  postId={assetId}
                  platform={selectedChannel.platform}
                  channelId={selectedChannel.id}
                  showPrediction={false}
                  onHashtagSelect={(hashtag) =>
                    setValue('caption', appendHashtag(captionValue, hashtag))
                  }
                  onApplyTiming={(iso) => handleScheduledAtChange(toDatetimeLocal(iso))}
                />
              </Suspense>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="scheduledAt">Schedule date &amp; time</Label>
              <Input
                id="scheduledAt"
                type="datetime-local"
                {...register('scheduledAt', { required: 'Please set a scheduled time.' })}
                onChange={(e) => handleScheduledAtChange(e.target.value)}
              />
              {errors.scheduledAt && (
                <p className="text-xs text-red-600" role="alert">
                  {errors.scheduledAt.message}
                </p>
              )}
              {scheduleError && (
                <p className="text-xs text-red-600" role="alert">
                  {scheduleError}
                </p>
              )}
            </div>

            {submitError && (
              <p className="text-xs text-red-600" role="alert">
                {submitError}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-2">
          {step > 1 && (
            <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
          )}
          {step < TOTAL_STEPS && (
            <Button type="button" onClick={() => goToStep(step + 1)}>
              Next
            </Button>
          )}
          {step === TOTAL_STEPS && (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Scheduling…' : 'Schedule post'}
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
