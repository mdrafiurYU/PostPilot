// Notification Service message bus
// Consumes: post.published, post.failed, approval.responded,
//           asset.quality_shortfall, asset.adapted, channel.token_expired
// Produces: (none — delivers notifications to users)

import { createServiceMessageBus, TOPICS } from '@postpilot/queue'

export const { publishEvent, subscribe, startConsuming, stopConsuming, disconnect } =
  createServiceMessageBus({
    consumes: [
      TOPICS.POST_PUBLISHED,
      TOPICS.POST_FAILED,
      TOPICS.APPROVAL_RESPONDED,
      TOPICS.ASSET_QUALITY_SHORTFALL,
      TOPICS.ASSET_ADAPTED,
      TOPICS.CHANNEL_TOKEN_EXPIRED,
    ],
  })
