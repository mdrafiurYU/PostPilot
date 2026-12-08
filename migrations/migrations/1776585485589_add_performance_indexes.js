/**
 * Performance indexes for the hot query paths:
 * - analytics dashboard range queries (post_metrics.ingested_at)
 * - published post lookups per creator/channel (posts)
 * - notification feeds (notifications)
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createIndex('post_metrics', 'ingested_at', {
    name: 'post_metrics_ingested_at_idx',
  })

  // Analytics dashboard + "do more like this" read published posts per creator.
  pgm.createIndex('posts', ['creator_id', 'published_at'], {
    name: 'posts_published_creator_idx',
    where: "status = 'published'",
  })

  // Per-channel published history (timing recommendations, recommendations).
  pgm.createIndex('posts', ['channel_id', 'status', 'published_at'], {
    name: 'posts_channel_status_published_idx',
  })

  // Notification feed: newest first per creator.
  pgm.sql(
    'CREATE INDEX IF NOT EXISTS notifications_creator_created_idx ' +
      'ON notifications (creator_id, created_at DESC)',
  )
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropIndex('notifications', [], { name: 'notifications_creator_created_idx' })
  pgm.dropIndex('posts', [], { name: 'posts_channel_status_published_idx' })
  pgm.dropIndex('posts', [], { name: 'posts_published_creator_idx' })
  pgm.dropIndex('post_metrics', [], { name: 'post_metrics_ingested_at_idx' })
}
