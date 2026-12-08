/**
 * Account management: email verification + password reset.
 *
 * - users.email_verified / email_verified_at
 * - email_verification_tokens and password_reset_tokens (hashed, single-use)
 *
 * Existing users are marked verified (they predate verification) while new
 * rows default to unverified.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = (pgm) => {
  // Existing accounts are treated as verified; flip the default afterwards
  // so new signups start unverified.
  pgm.addColumn('users', {
    email_verified: { type: 'boolean', notNull: true, default: true },
    email_verified_at: { type: 'timestamptz' },
  })
  pgm.alterColumn('users', 'email_verified', { default: false })

  for (const table of ['email_verification_tokens', 'password_reset_tokens']) {
    pgm.createTable(table, {
      token_hash: { type: 'text', primaryKey: true },
      user_id: {
        type: 'uuid',
        notNull: true,
        references: '"users"',
        onDelete: 'CASCADE',
      },
      expires_at: { type: 'timestamptz', notNull: true },
      used_at: { type: 'timestamptz' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    })
    pgm.createIndex(table, 'user_id')
  }
}

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.dropTable('password_reset_tokens')
  pgm.dropTable('email_verification_tokens')
  pgm.dropColumn('users', ['email_verified', 'email_verified_at'])
}
