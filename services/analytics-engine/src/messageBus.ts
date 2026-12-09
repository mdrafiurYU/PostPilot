// Analytics Engine message bus
// Consumes: post.published
// Produces: (none — triggers internal metric ingestion jobs)

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({ consumes: [TOPICS.POST_PUBLISHED] })
