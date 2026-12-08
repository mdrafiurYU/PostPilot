// Transcoder message bus
// Consumes: asset.compressed
// Produces: asset.adapted

import {
  createQueueClient,
  createProducer,
  createConsumer,
  ensureQueues,
  TOPICS,
  RedisIdempotencyStore,
  type TypedProducer,
  type TypedConsumer,
  type EventHandler,
  type TopicName,
} from '@postpilot/queue'
import type { PostPilotEvent } from '@postpilot/events'

const queueClient = createQueueClient()

let producer: TypedProducer | null = null
let consumer: TypedConsumer | null = null
const pendingSubscriptions: Array<{
  eventType: TopicName
  handler: EventHandler
}> = []

async function getProducer(): Promise<TypedProducer> {
  if (!producer) {
    producer = createProducer(queueClient)
  }
  return producer
}

export async function publishEvent(event: PostPilotEvent): Promise<void> {
  const p = await getProducer()
  await p.publish(event)
}

export function subscribe<T extends PostPilotEvent>(
  eventType: T['type'],
  handler: EventHandler<T>,
): void {
  if (consumer) {
    consumer.subscribe(eventType, handler)
    return
  }

  pendingSubscriptions.push({
    eventType,
    handler: handler as EventHandler,
  })
}

export async function startConsuming(): Promise<void> {
  if (consumer) {
    return
  }

  await ensureQueues(queueClient)

  const redisUrl = process.env.REDIS_URL

  if (!redisUrl) {
    throw new Error('REDIS_URL environment variable is required')
  }

  consumer = createConsumer(queueClient, {
    queues: [TOPICS.ASSET_COMPRESSED],
    idempotencyStore: new RedisIdempotencyStore(redisUrl),
  })

  // Register any subscriptions added before startup
  for (const subscription of pendingSubscriptions) {
    consumer.subscribe(
      subscription.eventType,
      subscription.handler,
    )
  }

  await consumer.start()
}

export async function stopConsuming(): Promise<void> {
  if (consumer) {
    await consumer.stop()
    consumer = null
  }
}

export async function disconnect(): Promise<void> {
  await stopConsuming()
  if (producer) {
    await producer.disconnect()
    producer = null
  }
}
