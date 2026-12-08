/**
 * Add channel_tokens table for durable OAuth token storage in publishing-service.
 * Also adds foreign keys from creator_id columns to users.id for referential integrity.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  // ─── channel_tokens ───────────────────────────────────────────────────────
  // Durable storage for OAuth tokens used by publishing-service vault.
  // Keyed by vault_key (e.g. 'postpilot/channels/{channelId}/tokens').
  pgm.createTable('channel_tokens', {
    vault_key: {
      type: 'text',
      primaryKey: true,
    },
    tokens: {
      type: 'jsonb',
      notNull: true,
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  })

  // ─── Foreign keys for creator_id columns ──────────────────────────────────
  // assets.creator_id -> users.id
  pgm.addConstraint('assets', 'assets_creator_id_fkey', {
    foreignKeys: {
      columns: 'creator_id',
      references: 'users(id)',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })

  // channels.creator_id -> users.id
  pgm.addConstraint('channels', 'channels_creator_id_fkey', {
    foreignKeys: {
      columns: 'creator_id',
      references: 'users(id)',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })

  // posts.creator_id -> users.id
  pgm.addConstraint('posts', 'posts_creator_id_fkey', {
    foreignKeys: {
      columns: 'creator_id',
      references: 'users(id)',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('channel_tokens')

  pgm.dropConstraint('assets', 'assets_creator_id_fkey')
  pgm.dropConstraint('channels', 'channels_creator_id_fkey')
  pgm.dropConstraint('posts', 'posts_creator_id_fkey')
}