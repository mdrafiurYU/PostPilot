/**
 * A/B tests group post variants so their performance can be compared.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('ab_tests', {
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
    name: { type: 'text', notNull: true },
    status: { type: 'text', notNull: true, default: 'running' },
    winner_variant: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
  pgm.createIndex('ab_tests', 'creator_id')

  pgm.addColumns('posts', {
    ab_test_id: {
      type: 'uuid',
      references: '"ab_tests"',
      onDelete: 'SET NULL',
    },
    variant_label: { type: 'text' },
  })
  pgm.createIndex('posts', 'ab_test_id')
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropIndex('posts', 'ab_test_id')
  pgm.dropColumns('posts', ['ab_test_id', 'variant_label'])
  pgm.dropTable('ab_tests')
}
