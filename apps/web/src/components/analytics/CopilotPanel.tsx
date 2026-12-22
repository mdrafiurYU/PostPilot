'use client'

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, Bot, Send, Sparkles } from 'lucide-react'
import {
  approveCopilot,
  askCopilot,
  type CopilotAction,
  type CopilotResponse,
} from '@/lib/api/copilot'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface Message {
  role: 'user' | 'assistant'
  content: string
  toolCalls?: CopilotResponse['toolCalls']
}

const SUGGESTIONS = [
  'How am I doing this month?',
  'Which platform performs best?',
  'What should I post more of?',
]

export function CopilotPanel({ rangeDays }: { rangeDays: number }) {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [pending, setPending] = useState<{ threadId: string; action: CopilotAction } | null>(null)

  function handleResponse(data: CopilotResponse) {
    if (data.status === 'completed') {
      setPending(null)
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: data.answer, toolCalls: data.toolCalls },
      ])
    } else {
      setPending({ threadId: data.threadId, action: data.pendingAction })
    }
  }

  const askMutation = useMutation({
    mutationFn: (value: string) =>
      askCopilot({
        question: value,
        rangeDays,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    onSuccess: handleResponse,
  })

  const approveMutation = useMutation({
    mutationFn: (approved: boolean) => approveCopilot({ threadId: pending!.threadId, approved }),
    onSuccess: handleResponse,
  })

  function send(value: string) {
    const trimmed = value.trim()
    if (!trimmed || askMutation.isPending || pending) return
    setMessages((current) => [...current, { role: 'user', content: trimmed }])
    setQuestion('')
    askMutation.mutate(trimmed)
  }

  const busy = askMutation.isPending || approveMutation.isPending

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <Bot className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">Analytics copilot</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Ask about your performance. Answers are grounded in your data.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {messages.length === 0 && !pending && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => send(suggestion)}
                className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
          >
            <div
              className={cn(
                'max-w-[90%] rounded-2xl px-4 py-2 text-sm',
                message.role === 'user'
                  ? 'rounded-br-sm bg-indigo-600 text-white'
                  : 'rounded-bl-sm bg-gray-100 text-gray-800',
              )}
            >
              <p className="whitespace-pre-wrap">{message.content}</p>
              {message.toolCalls && message.toolCalls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {message.toolCalls.map((call, callIndex) => (
                    <span
                      key={callIndex}
                      className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-medium text-gray-500"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      {call.name.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {pending && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <AlertTriangle className="h-4 w-4" />
              Approval required
            </div>
            <p className="mt-1 text-sm text-amber-800">I can {pending.action.summary}.</p>
            <p className="mt-1 text-xs text-amber-700">
              This changes your account, so it needs your confirmation.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                onClick={() => approveMutation.mutate(true)}
                disabled={approveMutation.isPending}
              >
                {approveMutation.isPending ? 'Working…' : 'Approve'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => approveMutation.mutate(false)}
                disabled={approveMutation.isPending}
              >
                Decline
              </Button>
            </div>
            {approveMutation.isError && (
              <p role="alert" className="mt-2 text-xs text-red-600">
                That action could not be completed. Try again or use the regular page.
              </p>
            )}
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
            Thinking…
          </div>
        )}

        {askMutation.isError && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            The copilot could not answer that. Please try again.
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(question)
        }}
        className="mt-4 flex items-center gap-2"
      >
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={pending ? 'Approve or decline the action first…' : 'Ask about your analytics…'}
          aria-label="Ask the analytics copilot"
          disabled={busy || !!pending}
        />
        <Button
          type="submit"
          size="icon"
          disabled={!question.trim() || busy || !!pending}
          aria-label="Send question"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </Card>
  )
}
