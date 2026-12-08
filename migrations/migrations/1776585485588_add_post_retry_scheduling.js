/**
 * Durable retry scheduling for publishing-service.
 *
 * posts.next_retry_at is set when a publish attempt fails retryably; the
 * scheduler only claims posts whose retry time has passed. This survives
 * process restarts (previously retries were in-process setTimeout calls).
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.addColumn('posts', {
    next_retry_at: { type: 'timestamptz' },
  })
  pgm.createIndex('posts', ['status', 'scheduled_at', 'next_retry_at'], {
    name: 'posts_claim_idx',
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropIndex('posts', ['status', 'scheduled_at', 'next_retry_at'], {
    name: 'posts_claim_idx',
  })
  pgm.dropColumn('posts', 'next_retry_at')
}
