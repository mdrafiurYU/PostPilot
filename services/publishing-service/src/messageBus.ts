// Publishing Service message bus
// Consumes: targeting.ready
// Produces: post.scheduled, post.published, post.failed

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({ consumes: [TOPICS.TARGETING_READY] })
