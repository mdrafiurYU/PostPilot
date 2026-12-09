// Auth Service message bus
// Produces: channel.token_expired

import { createServiceMessageBus } from '@postpilot/queue'

export const { publishEvent, disconnect } = createServiceMessageBus({
  ensureQueuesOnProducer: true,
})
