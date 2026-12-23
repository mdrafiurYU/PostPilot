// Live-model tool-routing evals. These call the real OpenRouter model, so
// they are opt-in and never run in CI:
//
//   OPENROUTER_API_KEY=... pnpm --filter @postpilot/analytics-engine eval:live
//
// Only the model's tool selection is scored; no tool is executed and no
// database is touched.

import { describe, expect, it } from 'vitest'
import { chatCompletion } from '@postpilot/ai'
import { getToolDefinitions } from './copilotTools.js'

const enabled = process.env.RUN_LIVE_EVALS === '1' && !!process.env.OPENROUTER_API_KEY
const describeLive = enabled ? describe : describe.skip

interface LiveCase {
  name: string
  question: string
  expected: string[]
}

const CASES: LiveCase[] = [
  {
    name: 'dashboard summary',
    question: 'How am I doing this month?',
    expected: ['get_dashboard_summary'],
  },
  {
    name: 'best posts',
    question: 'Which of my posts performed best?',
    expected: ['get_top_performing_posts', 'list_recent_posts'],
  },
  {
    name: 'connected channels',
    question: 'What channels do I have connected?',
    expected: ['list_channels'],
  },
  {
    name: 'cancel a post',
    question: 'Cancel post 11111111-1111-1111-1111-111111111111',
    expected: ['cancel_post'],
  },
  {
    name: 'schedule a post',
    question: 'Schedule a TikTok post for tomorrow at 9am saying "Big news!"',
    expected: ['schedule_post', 'list_channels'],
  },
  {
    name: 'explain a post',
    question: 'Why did post 11111111-1111-1111-1111-111111111111 do well?',
    expected: ['get_post_insight', 'get_post_metrics'],
  },
]

const SYSTEM_PROMPT =
  "You are PostPilot's analytics copilot. Pick the single best tool for the user's request. Do not answer directly when a tool fits."

describeLive('copilot live-model tool routing', () => {
  for (const testCase of CASES) {
    it(
      `routes: ${testCase.name}`,
      async () => {
        const result = await chatCompletion(
          [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: testCase.question },
          ],
          {
            tools: getToolDefinitions(),
            temperature: 0,
            maxTokens: 256,
          },
        )

        const names = (result.toolCalls ?? []).map((call) => call.name)
        console.log(`[live-eval] ${testCase.name}: ${names.join(', ') || '(no tool selected)'}`)

        expect(names.some((name) => testCase.expected.includes(name))).toBe(true)
      },
      60_000,
    )
  }
})
