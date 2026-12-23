/**
 * Cached performance profile per creator, used to personalize generation.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('creator_performance_profiles', {
    creator_id: {
      type: 'uuid',
      primaryKey: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    total_posts: { type: 'integer', notNull: true, default: 0 },
    avg_engagement_rate: { type: 'numeric' },
    best_platform: { type: 'text' },
    best_hour: { type: 'integer' },
    best_day: { type: 'integer' },
    top_hashtags: { type: 'text[]', notNull: true, default: pgm.func('ARRAY[]::text[]') },
    top_captions: { type: 'text[]', notNull: true, default: pgm.func('ARRAY[]::text[]') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('creator_performance_profiles')
}
