// Transcoder message bus
// Consumes: asset.compressed
// Produces: asset.adapted

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({
    consumes: [TOPICS.ASSET_COMPRESSED],
    redisUrl: 'required',
    subscribeBeforeStart: 'buffer',
  })
