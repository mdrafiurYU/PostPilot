// Repurposing Engine message bus
// Consumes: asset.adapted
// Produces: asset.repurposed

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({
    consumes: [TOPICS.ASSET_ADAPTED],
    redisUrl: 'required',
    subscribeBeforeStart: 'buffer',
  })
