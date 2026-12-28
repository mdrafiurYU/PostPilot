// Auth Service message bus
// Produces: channel.token_expired, approval.responded

import { createServiceMessageBus } from '@postpilot/queue'

export const { publishEvent, disconnect } = createServiceMessageBus({
  ensureQueuesOnProducer: true,
})
