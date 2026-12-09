// Targeting Engine message bus
// Consumes: asset.repurposed
// Produces: targeting.ready

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({ consumes: [TOPICS.ASSET_REPURPOSED] })
