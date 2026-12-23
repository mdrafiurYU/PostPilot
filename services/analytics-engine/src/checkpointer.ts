// Shared Postgres checkpointer for LangGraph agents (copilot, autopilot).

import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'

let checkpointerPromise: Promise<PostgresSaver> | null = null

export function getCheckpointer(): Promise<PostgresSaver> {
  if (!checkpointerPromise) {
    checkpointerPromise = (async () => {
      if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL is required for LangGraph checkpointing')
      }
      const checkpointer = PostgresSaver.fromConnString(process.env.DATABASE_URL)
      await checkpointer.setup()
      return checkpointer
    })()
  }
  return checkpointerPromise
}
