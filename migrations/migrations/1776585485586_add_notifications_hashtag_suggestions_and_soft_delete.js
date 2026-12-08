/**
 * Add tables/columns required by notification-service (notifications),
 * targeting-engine (hashtag_suggestions) and asset soft-delete (assets.deleted_at).
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  // ─── assets.deleted_at (soft delete) ───────────────────────────────────────
  pgm.addColumn('assets', {
    deleted_at: { type: 'timestamptz' },
  })
  pgm.createIndex('assets', 'deleted_at', { name: 'assets_deleted_at_idx' })

  // ─── notifications ────────────────────────────────────────────────────────
  pgm.createTable('notifications', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    creator_id: {
      type: 'uuid',
      notNull: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    type: { type: 'text', notNull: true },
    channel: { type: 'text', notNull: true }, // 'in_app' | 'push' | 'email'
    title: { type: 'text', notNull: true },
    body: { type: 'text', notNull: true },
    metadata: { type: 'jsonb', notNull: true, default: '{}' },
    read: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('notifications', 'creator_id')
  pgm.createIndex('notifications', ['creator_id', 'read'])

  // ─── hashtag_suggestions ──────────────────────────────────────────────────
  // post_id may hold a clip id during pre-generation, so no FK to posts.
  pgm.createTable('hashtag_suggestions', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    post_id: { type: 'uuid', notNull: true },
    hashtag: { type: 'text', notNull: true },
    platform: { type: 'text', notNull: true },
    volume_tier: { type: 'text', notNull: true }, // 'high' | 'mid' | 'niche'
    predicted_reach_score: { type: 'numeric', notNull: true },
    rank: { type: 'integer', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('hashtag_suggestions', ['post_id', 'platform'])
  pgm.addConstraint(
    'hashtag_suggestions',
    'hashtag_suggestions_post_platform_hashtag_unique',
    'UNIQUE (post_id, platform, hashtag)',
  )
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('hashtag_suggestions')
  pgm.dropTable('notifications')
  pgm.dropIndex('assets', 'deleted_at', { name: 'assets_deleted_at_idx' })
  pgm.dropColumn('assets', 'deleted_at')
}
