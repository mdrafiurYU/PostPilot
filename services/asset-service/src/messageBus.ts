// Asset Service message bus — produces asset.uploaded

import { createServiceMessageBus } from '@postpilot/queue'

export const { publishEvent, disconnect } = createServiceMessageBus({
  ensureQueuesOnProducer: true,
})
