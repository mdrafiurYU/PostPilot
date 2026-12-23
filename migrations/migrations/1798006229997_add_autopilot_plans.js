/**
 * Autopilot plans and their proposed items. Plans are approval-gated before
 * any post is created.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('autopilot_plans', {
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
    thread_id: { type: 'uuid', notNull: true },
    goal: { type: 'text', notNull: true },
    cadence_per_week: { type: 'integer', notNull: true, default: 3 },
    start_date: { type: 'date', notNull: true },
    end_date: { type: 'date', notNull: true },
    status: { type: 'text', notNull: true, default: 'draft' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('autopilot_plans', ['creator_id', 'created_at'])

  pgm.createTable('autopilot_items', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    plan_id: {
      type: 'uuid',
      notNull: true,
      references: '"autopilot_plans"',
      onDelete: 'CASCADE',
    },
    scheduled_at: { type: 'timestamptz', notNull: true },
    channel_id: { type: 'uuid', references: '"channels"', onDelete: 'SET NULL' },
    asset_id: { type: 'uuid', references: '"assets"', onDelete: 'SET NULL' },
    caption: { type: 'text', notNull: true },
    status: { type: 'text', notNull: true, default: 'proposed' },
    post_id: { type: 'uuid', references: '"posts"', onDelete: 'SET NULL' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('autopilot_items', 'plan_id')
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('autopilot_items')
  pgm.dropTable('autopilot_plans')
}
