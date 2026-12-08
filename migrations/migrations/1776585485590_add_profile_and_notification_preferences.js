/**
 * Profile extensions + notification preferences.
 *
 * - users.avatar_url
 * - notification_preferences (per creator delivery toggles)
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.addColumn('users', {
    avatar_url: { type: 'text' },
  })

  pgm.createTable('notification_preferences', {
    creator_id: {
      type: 'uuid',
      primaryKey: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    in_app: { type: 'boolean', notNull: true, default: true },
    push: { type: 'boolean', notNull: true, default: true },
    email: { type: 'boolean', notNull: true, default: true },
    muted_types: { type: 'text[]', notNull: true, default: '{}' },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('notification_preferences')
  pgm.dropColumn('users', 'avatar_url')
}
