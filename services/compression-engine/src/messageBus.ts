import { createLogger } from '@postpilot/logger'
const logger = createLogger('compression-engine')

// Compression Engine message bus
// Consumes: asset.uploaded
// Produces: asset.compressed, asset.quality_shortfall

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const {
  publishEvent,
  subscribe,
  startConsuming,
  stopConsuming,
  disconnect,
  simulateEvent,
} = createServiceMessageBus({
  consumes: [TOPICS.ASSET_UPLOADED],
  redisUrl: 'required',
  subscribeBeforeStart: 'buffer',
  repeatedStart: 'warn',
  logger,
})
