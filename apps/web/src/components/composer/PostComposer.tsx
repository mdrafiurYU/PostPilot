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
import { createAbTest } from '@/lib/api/abTests'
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
  const [abEnabled, setAbEnabled] = useState(false)
  const [variantBCaption, setVariantBCaption] = useState('')
  const [createdAbTest, setCreatedAbTest] = useState(false)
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
      const draft = JSON.parse(raw) as Partial<PostFormValues> & {
        abEnabled?: boolean
        variantBCaption?: string
      }
      if (draft.assetId) setValue('assetId', draft.assetId)
      if (draft.channelId) setValue('channelId', draft.channelId)
      if (draft.caption) setValue('caption', draft.caption)
      if (draft.scheduledAt) setValue('scheduledAt', draft.scheduledAt)
      if (draft.abEnabled) setAbEnabled(true)
      if (draft.variantBCaption) setVariantBCaption(draft.variantBCaption)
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
        JSON.stringify({
          assetId,
          channelId: selectedChannelId,
          caption: captionValue,
          scheduledAt,
          abEnabled,
          variantBCaption,
        }),
      )
    }, 500)
    return () => clearTimeout(timer)
  }, [assetId, selectedChannelId, captionValue, scheduledAt, abEnabled, variantBCaption, success])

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
      const scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : undefined
      const base = {
        creator_id: creatorId,
        asset_id: data.assetId || undefined,
        channel_id: data.channelId,
        scheduled_at: scheduledAt,
      }

      if (abEnabled) {
        if (!variantBCaption.trim()) {
          setSubmitError('Add a second caption for the A/B test.')
          return
        }
        const test = await createAbTest(`Caption test ${new Date().toLocaleDateString()}`)
        await createPost({ ...base, caption: data.caption, ab_test_id: test.id, variant_label: 'A' })
        await createPost({
          ...base,
          caption: variantBCaption,
          ab_test_id: test.id,
          variant_label: 'B',
          scheduled_at: scheduledAt
            ? new Date(scheduledAt.getTime() + 60 * 60 * 1000)
            : undefined,
        })
        setCreatedAbTest(true)
        toast({ title: 'A/B test scheduled', variant: 'success' })
      } else {
        await createPost({ ...base, caption: data.caption })
        toast({ title: 'Post scheduled', variant: 'success' })
      }

      await queryClient.invalidateQueries({ queryKey: ['posts'] })
      window.localStorage.removeItem(DRAFT_KEY)
      setSuccess(true)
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
            <h2 className="text-base font-semibold text-gray-900">
              {createdAbTest ? 'A/B test scheduled' : 'Post scheduled'}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {createdAbTest
                ? 'Variant A and variant B are queued an hour apart. Compare them in Analytics.'
                : 'Your post is queued and will publish at the scheduled time.'}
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
              setAbEnabled(false)
              setVariantBCaption('')
              setCreatedAbTest(false)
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

            <div className="rounded-lg border border-gray-200 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={abEnabled}
                  onChange={(e) => setAbEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                A/B test this caption
              </label>
              <p className="mt-1 text-xs text-gray-500">
                Variant B is scheduled one hour after variant A.
              </p>
              {abEnabled && (
                <div className="mt-3">
                  <CaptionEditor
                    value={variantBCaption}
                    onChange={setVariantBCaption}
                    platform={selectedChannel?.platform}
                  />
                </div>
              )}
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
