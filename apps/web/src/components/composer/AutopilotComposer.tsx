'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation } from '@tanstack/react-query'
import { CalendarDays, CheckCircle2, Sparkles } from 'lucide-react'
import {
  approveAutopilotPlan,
  createAutopilotPlan,
  type AutopilotResponse,
} from '@/lib/api/autopilot'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useToast } from '@/components/ui/toast'

const DAY_MS = 24 * 60 * 60 * 1000

function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function AutopilotComposer() {
  const [goal, setGoal] = useState('')
  const [cadence, setCadence] = useState(3)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [response, setResponse] = useState<AutopilotResponse | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    const now = new Date()
    setStartDate(toDateInput(now))
    setEndDate(toDateInput(new Date(now.getTime() + 7 * DAY_MS)))
  }, [])

  const planMutation = useMutation({
    mutationFn: () =>
      createAutopilotPlan({
        goal,
        cadencePerWeek: cadence,
        startDate,
        endDate,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    onSuccess: (data) => setResponse(data),
  })

  const approveMutation = useMutation({
    mutationFn: (approved: boolean) =>
      approveAutopilotPlan({
        threadId: response!.threadId,
        planId: response!.planId,
        approved,
      }),
    onSuccess: (data) => {
      setResponse(data)
      if (data.status === 'completed') {
        toast({
          title: data.scheduledPostIds?.length ? 'Posts scheduled' : 'Plan finished',
          description: data.answer,
          variant: data.scheduledPostIds?.length ? 'success' : 'info',
        })
      }
    },
  })

  function reset() {
    setResponse(null)
    setGoal('')
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card className="p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            planMutation.mutate()
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="autopilot-goal">Goal</Label>
            <Input
              id="autopilot-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Grow my TikTok audience with weekly behind-the-scenes clips"
              required
              minLength={3}
              maxLength={500}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="autopilot-cadence">Posts / week</Label>
              <Select
                id="autopilot-cadence"
                value={String(cadence)}
                onChange={(e) => setCadence(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="autopilot-start">Start</Label>
              <Input
                id="autopilot-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="autopilot-end">End</Label>
              <Input
                id="autopilot-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>

          <Button type="submit" className="self-start" disabled={planMutation.isPending}>
            <Sparkles className="h-4 w-4" />
            {planMutation.isPending ? 'Building plan…' : 'Build plan'}
          </Button>

          {planMutation.isError && (
            <p role="alert" className="text-sm text-red-600">
              Could not build a plan. Check that you have a connected channel and processed
              assets, then try again.
            </p>
          )}
        </form>
      </Card>

      {response && response.status === 'approval_required' && (
        <Card className="p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Review your plan</h2>
              <p className="mt-0.5 text-sm text-gray-500">
                {response.items?.length ?? 0} posts will be scheduled if you approve.
              </p>
            </div>
            <Badge variant="warning">Needs approval</Badge>
          </div>

          <ul className="mt-4 divide-y divide-gray-100">
            {(response.items ?? []).map((item, index) => (
              <li key={item.id ?? index} className="flex items-start gap-3 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-semibold text-indigo-600">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {new Date(item.scheduled_at).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                  <p className="text-xs text-gray-500">
                    {item.channel_label}
                    {item.asset_filename ? ` · ${item.asset_filename}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-gray-700">{item.caption}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex gap-2">
            <Button
              onClick={() => approveMutation.mutate(true)}
              disabled={approveMutation.isPending}
            >
              {approveMutation.isPending ? 'Scheduling…' : 'Approve & schedule'}
            </Button>
            <Button
              variant="outline"
              onClick={() => approveMutation.mutate(false)}
              disabled={approveMutation.isPending}
            >
              Decline
            </Button>
          </div>

          {approveMutation.isError && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              Could not apply the plan. Please try again.
            </p>
          )}
        </Card>
      )}

      {response && response.status === 'completed' && (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-green-600" />
            <div>
              <h2 className="text-base font-semibold text-gray-900">Autopilot finished</h2>
              <p className="mt-1 text-sm text-gray-500">{response.answer}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/calendar">
                <CalendarDays className="h-4 w-4" />
                View calendar
              </Link>
            </Button>
            <Button onClick={reset}>Plan another</Button>
          </div>
        </Card>
      )}
    </div>
  )
}
