/**
 * Audit log for copilot write actions, including declined approvals.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('copilot_actions', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    thread_id: { type: 'uuid', notNull: true },
    creator_id: {
      type: 'uuid',
      notNull: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    tool_name: { type: 'text', notNull: true },
    tool_arguments: { type: 'jsonb', notNull: true, default: '{}' },
    approved: { type: 'boolean', notNull: true },
    result: { type: 'jsonb' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })

  pgm.createIndex('copilot_actions', ['creator_id', 'created_at'])
  pgm.createIndex('copilot_actions', 'thread_id')
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('copilot_actions')
}
