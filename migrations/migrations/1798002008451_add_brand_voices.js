/**
 * Per-creator brand voice, used by caption generation and the copilot.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  pgm.createTable('brand_voices', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    creator_id: {
      type: 'uuid',
      notNull: true,
      unique: true,
      references: '"users"',
      onDelete: 'CASCADE',
    },
    tone: { type: 'text', notNull: true, default: pgm.func("'professional'::text") },
    description: { type: 'text' },
    banned_words: { type: 'text[]', notNull: true, default: pgm.func('ARRAY[]::text[]') },
    emoji_policy: { type: 'text', notNull: true, default: pgm.func("'sparingly'::text") },
    example_captions: { type: 'text[]', notNull: true, default: pgm.func('ARRAY[]::text[]') },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('brand_voices')
}
